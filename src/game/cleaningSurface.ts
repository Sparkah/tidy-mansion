import * as THREE from 'three'
import { CONFIG } from './config'
import type { StainDef, StainStyle } from './rooms'

const TEX_SIZE = 128

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const STYLE_COLORS: Record<StainStyle, { main: string; edge: string; speck: string }> = {
  mud: { main: '#5b3c24', edge: '#7a5233', speck: '#3b2415' },
  coffee: { main: '#4f2c17', edge: '#8c5a34', speck: '#381e0e' },
  grime: { main: '#5a5547', edge: '#7f7866', speck: '#3c382f' },
  window: { main: '#5b4b38', edge: '#7d6c56', speck: '#2d2318' },
  wine: { main: '#6f1d32', edge: '#9a364e', speck: '#480f1f' },
  soot: { main: '#2c2927', edge: '#544e4a', speck: '#171514' },
}

/**
 * Interactive washable stain / grime decal backed by a real CanvasTexture alpha mask.
 * Holding Wipes/Sponge scrubs away UV brush strokes in real time so players literally watch
 * mud, coffee rings, grease, and window smudges dissolve under their sponge!
 */
export class WashableStain {
  readonly def: StainDef
  readonly mesh: THREE.Mesh
  readonly canvas: HTMLCanvasElement
  readonly ctx: CanvasRenderingContext2D
  readonly texture: THREE.CanvasTexture
  readonly beacon: THREE.Mesh

  private initialDirtyPixels = 1
  private _progress = 0
  private _cleaned = false

  constructor(def: StainDef) {
    this.def = def
    this.canvas = document.createElement('canvas')
    this.canvas.width = TEX_SIZE
    this.canvas.height = TEX_SIZE
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('2D canvas unavailable for WashableStain')
    this.ctx = ctx

    this.paintInitialDirt()
    this.initialDirtyPixels = Math.max(1, this.countDirtyPixels())

    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.needsUpdate = true

    const mat = new THREE.MeshStandardMaterial({
      map: this.texture,
      transparent: true,
      roughness: def.style === 'coffee' || def.style === 'wine' ? 0.58 : 0.88,
      metalness: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: def.style === 'window' ? -4 : -2,
    })

    const geo = new THREE.PlaneGeometry(def.size[0], def.size[1])
    this.mesh = new THREE.Mesh(geo, mat)
    this.mesh.position.set(def.pos[0], def.pos[1], def.pos[2])
    this.mesh.renderOrder = def.style === 'window' ? 2 : 1

    switch (def.orientation) {
      case 'floor':
        this.mesh.rotation.x = -Math.PI / 2
        break
      case 'north':
        this.mesh.rotation.y = 0
        break
      case 'south':
        this.mesh.rotation.y = Math.PI
        break
      case 'west':
        this.mesh.rotation.y = Math.PI / 2
        break
      case 'east':
        this.mesh.rotation.y = -Math.PI / 2
        break
    }

    this.mesh.userData = {
      kind: 'stain',
      stainId: def.id,
    }

    // Subtle Dirt Sense beacon ring (hidden until player triggers Dirt Sense)
    const beaconGeo = new THREE.RingGeometry(0.28, 0.38, 24)
    const beaconMat = new THREE.MeshBasicMaterial({
      color: '#ffd24c',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.beacon = new THREE.Mesh(beaconGeo, beaconMat)
    this.beacon.position.z = 0.03
    this.mesh.add(this.beacon)
  }

  get progress(): number {
    return this._progress
  }

  get cleaned(): boolean {
    return this._cleaned
  }

  private paintInitialDirt(): void {
    const ctx = this.ctx
    const rng = mulberry32(this.def.seed)
    const pal = STYLE_COLORS[this.def.style]

    ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE)

    if (this.def.style === 'mud') {
      // Distinct muddy bootprints + scattered mud splashes
      const prints = 4
      for (let i = 0; i < prints; i++) {
        const cx = 28 + (i % 2) * 52 + (rng() - 0.5) * 14
        const cy = 32 + Math.floor(i / 2) * 52 + (rng() - 0.5) * 14
        const ang = (rng() - 0.5) * 0.8
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(ang)
        ctx.fillStyle = pal.main
        ctx.globalAlpha = 0.88
        // Sole + heel
        ctx.beginPath()
        ctx.ellipse(0, -6, 13, 19, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.ellipse(0, 17, 10, 8, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }
      for (let i = 0; i < 38; i++) {
        ctx.fillStyle = i % 2 === 0 ? pal.edge : pal.speck
        ctx.globalAlpha = 0.55 + rng() * 0.35
        ctx.beginPath()
        ctx.arc(16 + rng() * 96, 16 + rng() * 96, 2 + rng() * 7, 0, Math.PI * 2)
        ctx.fill()
      }
    } else if (this.def.style === 'coffee' || this.def.style === 'wine') {
      // Organic puddle + darker dried ring + splatter droplets
      const cx = TEX_SIZE * 0.5
      const cy = TEX_SIZE * 0.5
      const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 48)
      grad.addColorStop(0, pal.edge)
      grad.addColorStop(0.72, pal.main)
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = grad
      ctx.globalAlpha = 0.86
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const r = 10 + rng() * 14
        ctx.beginPath()
        ctx.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 24 + rng() * 14, 18 + rng() * 12, a, 0, Math.PI * 2)
        ctx.fill()
      }
      // Classic cup ring
      ctx.strokeStyle = pal.speck
      ctx.lineWidth = 4
      ctx.globalAlpha = 0.72
      ctx.beginPath()
      ctx.arc(cx + (rng() - 0.5) * 18, cy + (rng() - 0.5) * 18, 22, 0, Math.PI * 2)
      ctx.stroke()
      // Droplets
      for (let i = 0; i < 22; i++) {
        ctx.fillStyle = pal.main
        ctx.globalAlpha = 0.7
        ctx.beginPath()
        ctx.arc(12 + rng() * 104, 12 + rng() * 104, 1.5 + rng() * 4.5, 0, Math.PI * 2)
        ctx.fill()
      }
    } else if (this.def.style === 'window') {
      // Heavy unmistakable dusty grime film + muddy rain streaks + greasy handprints & water spots on sunlit glass
      ctx.fillStyle = pal.edge
      ctx.globalAlpha = 0.72
      ctx.fillRect(4, 4, TEX_SIZE - 8, TEX_SIZE - 8)

      // Thick dusty grime clouds clustered around corners and center
      for (let i = 0; i < 28; i++) {
        const gx = 12 + rng() * 104
        const gy = 12 + rng() * 104
        const gr = 16 + rng() * 22
        const grad = ctx.createRadialGradient(gx, gy, 3, gx, gy, gr)
        grad.addColorStop(0, pal.main)
        grad.addColorStop(0.65, pal.edge)
        grad.addColorStop(1, 'rgba(85,72,54,0)')
        ctx.fillStyle = grad
        ctx.globalAlpha = 0.82
        ctx.beginPath()
        ctx.arc(gx, gy, gr, 0, Math.PI * 2)
        ctx.fill()
      }

      // Prominent muddy rain-drip streaks from the upper sill
      ctx.lineCap = 'round'
      for (let i = 0; i < 16; i++) {
        const x = 10 + rng() * 108
        const topY = 6 + rng() * 24
        const botY = 58 + rng() * 62
        ctx.strokeStyle = i % 2 === 0 ? pal.speck : pal.main
        ctx.lineWidth = 2.5 + rng() * 3.5
        ctx.globalAlpha = 0.78
        ctx.beginPath()
        ctx.moveTo(x, topY)
        ctx.lineTo(x + (rng() - 0.5) * 7, botY)
        ctx.stroke()
      }

      // Greasy smudged handprint / fingerprint splotches + dried water-spot rings
      for (let i = 0; i < 6; i++) {
        const sx = 24 + rng() * 80
        const sy = 26 + rng() * 76
        ctx.fillStyle = pal.speck
        ctx.globalAlpha = 0.62
        ctx.beginPath()
        ctx.ellipse(sx, sy, 9 + rng() * 7, 6 + rng() * 5, rng() * Math.PI, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = pal.speck
        ctx.lineWidth = 2
        ctx.globalAlpha = 0.72
        ctx.beginPath()
        ctx.arc(16 + rng() * 96, 16 + rng() * 96, 5 + rng() * 6, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Dark grimy border build-up right along the window frame edges
      ctx.strokeStyle = pal.speck
      ctx.lineWidth = 10
      ctx.globalAlpha = 0.55
      ctx.strokeRect(5, 5, TEX_SIZE - 10, TEX_SIZE - 10)
    } else {
      // Grime / soot cloud blobs
      for (let i = 0; i < 18; i++) {
        const x = 22 + rng() * 84
        const y = 22 + rng() * 84
        const r = 12 + rng() * 24
        const g = ctx.createRadialGradient(x, y, 2, x, y, r)
        g.addColorStop(0, pal.main)
        g.addColorStop(0.65, pal.edge)
        g.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = g
        ctx.globalAlpha = 0.78
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
      for (let i = 0; i < 26; i++) {
        ctx.fillStyle = pal.speck
        ctx.globalAlpha = 0.55
        ctx.beginPath()
        ctx.arc(14 + rng() * 100, 14 + rng() * 100, 1.5 + rng() * 4, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }

  private countDirtyPixels(): number {
    const data = this.ctx.getImageData(0, 0, TEX_SIZE, TEX_SIZE).data
    let count = 0
    // Sample every 2nd pixel in X & Y for ultra-fast real-time scrub measurement
    for (let y = 0; y < TEX_SIZE; y += 2) {
      for (let x = 0; x < TEX_SIZE; x += 2) {
        const alpha = data[(y * TEX_SIZE + x) * 4 + 3]
        if (alpha > 26) count += 1
      }
    }
    return count
  }

  /**
   * Scrub at UV coordinate (u, v in [0, 1]) using a soft radial eraser brush.
   * Returns `{ delta, justFinished, progress }`.
   */
  scrubAt(
    u: number,
    v: number,
    dt: number,
    power = CONFIG.tools.scrubPower,
    areaScale = 1,
    autoFinishThreshold = CONFIG.tools.stainAutoFinish,
  ): {
    delta: number
    justFinished: boolean
    progress: number
  } {
    if (this._cleaned) return { delta: 0, justFinished: false, progress: 1 }

    const cx = THREE.MathUtils.clamp(u, 0, 1) * TEX_SIZE
    const cy = (1 - THREE.MathUtils.clamp(v, 0, 1)) * TEX_SIZE
    const brushRadius = (34 + Math.min(18, dt * 180)) * Math.sqrt(Math.max(0.4, power)) * Math.max(0.8, areaScale)
    const strength = Math.min(0.98, dt * 5.6 * power)

    const ctx = this.ctx
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    const grad = ctx.createRadialGradient(cx, cy, brushRadius * 0.36, cx, cy, brushRadius)
    grad.addColorStop(0, `rgba(0,0,0,${strength})`)
    grad.addColorStop(0.74, `rgba(0,0,0,${strength * 0.78})`)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(cx, cy, brushRadius, 0, Math.PI * 2)
    ctx.fill()
    // Gentle detergent soak so stubborn edge specks dissolve cleanly while wiping
    ctx.fillStyle = `rgba(0,0,0,${Math.min(0.32, dt * 0.34 * power * areaScale)})`
    ctx.fillRect(0, 0, TEX_SIZE, TEX_SIZE)
    ctx.restore()

    this.texture.needsUpdate = true

    const prev = this._progress
    const remaining = this.countDirtyPixels()
    const rawClean = 1 - remaining / this.initialDirtyPixels
    const finishAt = THREE.MathUtils.clamp(autoFinishThreshold, 0.55, 0.96)
    this._progress = THREE.MathUtils.clamp(rawClean / finishAt, 0, 1)

    if (rawClean >= finishAt) {
      this.finishClean()
      return { delta: 1 - prev, justFinished: true, progress: 1 }
    }

    return { delta: Math.max(0, this._progress - prev), justFinished: false, progress: this._progress }
  }

  /** Apply remote co-op scrub stroke or authoritative clean progress. */
  applyRemoteScrub(u: number, v: number, targetProgress: number): boolean {
    if (this._cleaned) return false
    if (targetProgress >= 0.999) {
      this.finishClean()
      return true
    }
    this.scrubAt(u, v, 0.08, 1.3)
    this._progress = Math.max(this._progress, targetProgress)
    if (this._progress >= 0.999) {
      this.finishClean()
      return true
    }
    return false
  }

  finishClean(): void {
    if (this._cleaned) return
    this._cleaned = true
    this._progress = 1
    this.ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE)
    this.texture.needsUpdate = true
    this.mesh.visible = false
  }

  setSenseGlow(strength: number, time: number): void {
    const mat = this.beacon.material as THREE.MeshBasicMaterial
    if (this._cleaned || strength <= 0.01) {
      mat.opacity = 0
      return
    }
    mat.opacity = strength * (0.55 + Math.sin(time * 7) * 0.25)
    const s = 1 + Math.sin(time * 5) * 0.14
    this.beacon.scale.setScalar(s)
  }

  dispose(): void {
    this.texture.dispose()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
    this.beacon.geometry.dispose()
    ;(this.beacon.material as THREE.Material).dispose()
  }
}
