import * as THREE from 'three'
import type { PoppableDef } from './rooms'

type BubbleCell = {
  index: number
  col: number
  row: number
  dome: THREE.Mesh
  domeMat: THREE.MeshStandardMaterial
  hitMesh: THREE.Mesh
  popped: boolean
  animY: number
  velY: number
  targetY: number
  baseY: number
  popFlash: number
}

const POPIT_ROW_COLORS = ['#ff6b8b', '#ffd35c', '#5ee8de'] as const

/**
 * Interactive 3D tactile poppable item:
 *  - 'bubble_wrap': translucent plastic parcel wrap with 3x3 air-filled blisters you pop by hand before binning!
 *  - 'popit': colourful rainbow silicone fidget toy with 3x3 push-in domes you pop by hand before placing on the shelf!
 */
export class BuiltPoppable {
  readonly def: PoppableDef
  readonly group = new THREE.Group()
  readonly visual = new THREE.Group()
  readonly cells: BubbleCell[] = []
  readonly hitMeshes: THREE.Mesh[] = []
  readonly bodyHitMesh: THREE.Mesh
  readonly readyRing: THREE.Mesh
  readonly readyRingMat: THREE.MeshBasicMaterial
  readonly beacon: THREE.Mesh

  state: 'unpopped' | 'ready' | 'player_held' | 'remote_held' | 'arcing' | 'settling' | 'dropping' | 'binning' | 'done' =
    'unpopped'
  arcStart = new THREE.Vector3()
  arcEnd = new THREE.Vector3()
  arcT = 0
  arcStartRotY = 0
  arcTargetRotY = 0
  arcHeight = 0.45
  settleT = 0
  pickupT = 1
  pickupStartPos = new THREE.Vector3()
  floorPos = new THREE.Vector3()
  private recoilX = 0
  private recoilZ = 0
  private recoilVelX = 0
  private recoilVelZ = 0
  private celebratePulse = 0

  constructor(def: PoppableDef, floorY?: number) {
    this.def = def
    this.floorPos.set(def.pos[0], floorY ?? def.pos[1], def.pos[2])
    this.group.position.copy(this.floorPos)
    this.visual.rotation.y = def.rotY
    this.group.add(this.visual)

    const isWrap = def.kind === 'bubble_wrap'
    const cols = 3
    const rows = 3

    if (isWrap) {
      // Clear glossy plastic packaging sheet with crinkly white sealed edge border
      const sheetW = 0.56
      const sheetD = 0.48
      const baseMat = new THREE.MeshStandardMaterial({
        color: '#d8f1fa',
        roughness: 0.22,
        metalness: 0.08,
        transparent: true,
        opacity: 0.62,
      })
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(sheetW, 0.012, sheetD), baseMat)
      sheet.position.y = 0.008
      sheet.receiveShadow = true
      this.visual.add(sheet)

      // Subtle tape / fold border stripes
      const rimMat = new THREE.MeshStandardMaterial({
        color: '#eef8fc',
        roughness: 0.3,
        transparent: true,
        opacity: 0.72,
      })
      const rimFront = new THREE.Mesh(new THREE.BoxGeometry(sheetW + 0.02, 0.015, 0.022), rimMat)
      rimFront.position.set(0, 0.009, sheetD / 2)
      const rimBack = rimFront.clone()
      rimBack.position.z = -sheetD / 2
      this.visual.add(rimFront, rimBack)

      const domeGeo = new THREE.SphereGeometry(0.058, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          const index = r * cols + c
          const x = (c - 1) * 0.155
          const z = (r - 1) * 0.135
          const domeMat = new THREE.MeshStandardMaterial({
            color: '#f2fbff',
            emissive: '#4ea7c7',
            emissiveIntensity: 0.12,
            roughness: 0.12,
            metalness: 0.1,
            transparent: true,
            opacity: 0.84,
          })
          const dome = new THREE.Mesh(domeGeo, domeMat)
          dome.position.set(x, 0.013, z)
          dome.castShadow = true
          this.visual.add(dome)

          const hit = new THREE.Mesh(
            new THREE.CylinderGeometry(0.072, 0.072, 0.1, 8),
            new THREE.MeshBasicMaterial({ visible: false }),
          )
          hit.position.set(x, 0.045, z)
          hit.userData = { kind: 'bubble', popId: def.id, bubbleIndex: index }
          this.visual.add(hit)
          this.hitMeshes.push(hit)

          this.cells.push({
            index,
            col: c,
            row: r,
            dome,
            domeMat,
            hitMesh: hit,
            popped: false,
            animY: 1,
            velY: 0,
            targetY: 1,
            baseY: 0.013,
            popFlash: 0,
          })
        }
      }
    } else {
      // Colourful rainbow silicone Pop-It fidget toy!
      const traySize = 0.46
      const frameMat = new THREE.MeshStandardMaterial({ color: '#7e69d9', roughness: 0.55 })
      const frame = new THREE.Mesh(new THREE.BoxGeometry(traySize, 0.032, traySize), frameMat)
      frame.position.y = 0.018
      frame.castShadow = true
      frame.receiveShadow = true
      this.visual.add(frame)

      // 3 vibrant horizontal rainbow silicone strips
      for (let r = 0; r < rows; r += 1) {
        const strip = new THREE.Mesh(
          new THREE.BoxGeometry(traySize - 0.04, 0.036, 0.128),
          new THREE.MeshStandardMaterial({ color: POPIT_ROW_COLORS[r], roughness: 0.5 }),
        )
        strip.position.set(0, 0.02, (r - 1) * 0.134)
        strip.receiveShadow = true
        this.visual.add(strip)
      }

      const domeGeo = new THREE.SphereGeometry(0.052, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)
      for (let r = 0; r < rows; r += 1) {
        const colHex = POPIT_ROW_COLORS[r]
        for (let c = 0; c < cols; c += 1) {
          const index = r * cols + c
          const x = (c - 1) * 0.134
          const z = (r - 1) * 0.134
          const domeMat = new THREE.MeshStandardMaterial({
            color: colHex,
            emissive: colHex,
            emissiveIntensity: 0.08,
            roughness: 0.42,
            side: THREE.DoubleSide,
          })
          const dome = new THREE.Mesh(domeGeo, domeMat)
          dome.position.set(x, 0.036, z)
          dome.castShadow = true
          this.visual.add(dome)

          const hit = new THREE.Mesh(
            new THREE.CylinderGeometry(0.068, 0.068, 0.11, 8),
            new THREE.MeshBasicMaterial({ visible: false }),
          )
          hit.position.set(x, 0.055, z)
          hit.userData = { kind: 'bubble', popId: def.id, bubbleIndex: index }
          this.visual.add(hit)
          this.hitMeshes.push(hit)

          this.cells.push({
            index,
            col: c,
            row: r,
            dome,
            domeMat,
            hitMesh: hit,
            popped: false,
            animY: 1,
            velY: 0,
            targetY: 1,
            baseY: 0.036,
            popFlash: 0,
          })
        }
      }
    }

    // Whole-item interaction hitbox (for binning / picking up once all bubbles are popped, or prompting if unpopped)
    this.bodyHitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.22, 0.56),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    this.bodyHitMesh.position.y = 0.09
    this.bodyHitMesh.userData = { kind: 'poppable', popId: def.id }
    this.visual.add(this.bodyHitMesh)

    // Subtle status halo on the floor underneath
    this.readyRingMat = new THREE.MeshBasicMaterial({
      color: isWrap ? '#78e8ff' : '#ff85b3',
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.readyRing = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.39, 28), this.readyRingMat)
    this.readyRing.rotation.x = -Math.PI / 2
    this.readyRing.position.y = 0.015
    this.group.add(this.readyRing)

    // Dirt Sense beacon
    this.beacon = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.5, 24),
      new THREE.MeshBasicMaterial({
        color: '#ff90d1',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    )
    this.beacon.rotation.x = -Math.PI / 2
    this.beacon.position.y = 0.06
    this.group.add(this.beacon)
  }

  get totalBubbles(): number {
    return this.cells.length
  }

  get poppedCount(): number {
    let n = 0
    for (const c of this.cells) if (c.popped) n += 1
    return n
  }

  get remainingBubbles(): number {
    return this.totalBubbles - this.poppedCount
  }

  get allPopped(): boolean {
    return this.remainingBubbles === 0
  }

  getPoppedMask(): number {
    let mask = 0
    for (const c of this.cells) {
      if (c.popped) mask |= 1 << c.index
    }
    return mask
  }

  /** Pop ONLY the exact targeted bubble index — never falls back to a random or different bubble. */
  popBubble(index: number): { popped: boolean; index: number; worldPos: THREE.Vector3; allPoppedNow: boolean } {
    const outPos = new THREE.Vector3()
    if (this.state !== 'unpopped') {
      return { popped: false, index: -1, worldPos: outPos, allPoppedNow: false }
    }
    const cell = this.cells[index]
    if (!cell || cell.popped) {
      return { popped: false, index: -1, worldPos: outPos, allPoppedNow: false }
    }

    cell.popped = true
    cell.popFlash = 1
    if (this.def.kind === 'bubble_wrap') {
      cell.targetY = 0.14
      cell.velY = -14
      cell.domeMat.opacity = 0.36
      cell.domeMat.roughness = 0.72
      cell.domeMat.emissiveIntensity = 0
    } else {
      // Silicone dimple snaps concave inward with rubbery overshoot!
      cell.targetY = -0.72
      cell.velY = -22
      cell.domeMat.emissiveIntensity = 0.02
    }
    // Tactile whole-toy recoil rock centered around the exact bubble just pressed!
    this.recoilVelX += (cell.row - 1) * 0.55 + 0.14
    this.recoilVelZ -= (cell.col - 1) * 0.55
    cell.dome.getWorldPosition(outPos)

    const allNow = this.allPopped
    if (allNow && this.state === 'unpopped') {
      this.state = 'ready'
      this.celebratePulse = 1
      this.readyRingMat.color.set('#5ee8de')
      this.readyRingMat.opacity = 0.65
    }
    return { popped: true, index: cell.index, worldPos: outPos, allPoppedNow: allNow }
  }

  /** Apply an authoritative bitmask of popped bubbles from co-op sync. */
  applyMask(mask: number): void {
    for (const cell of this.cells) {
      const want = Boolean(mask & (1 << cell.index))
      if (want && !cell.popped) {
        this.popBubble(cell.index)
      }
    }
  }

  update(dt: number, time: number, aimedBubbleIndex: number | null): void {
    const clampedDt = Math.min(0.05, dt)
    for (const cell of this.cells) {
      // Underdamped spring physics so Silicone Pop-Its snap-rebound and Bubble Wrap crinkles crisply!
      const stiffness = this.def.kind === 'popit' ? 320 : 280
      const damping = this.def.kind === 'popit' ? 17 : 22
      const accel = (cell.targetY - cell.animY) * stiffness - cell.velY * damping
      cell.velY += accel * clampedDt
      cell.animY += cell.velY * clampedDt
      cell.popFlash = Math.max(0, cell.popFlash - clampedDt * 6.5)

      const aimed = !cell.popped && aimedBubbleIndex === cell.index
      const hoverPulse = aimed ? 1 + Math.sin(time * 9) * 0.045 : 1
      const flashFlare = cell.popFlash * (this.def.kind === 'bubble_wrap' ? 0.24 : 0.16)
      const xzScale = (cell.popped && this.def.kind === 'bubble_wrap' ? 1.09 : aimed ? 1.1 : 1) * hoverPulse + flashFlare
      const yScale = Math.abs(cell.animY) < 0.03 ? (cell.animY >= 0 ? 0.03 : -0.03) : cell.animY
      cell.dome.scale.set(xzScale, yScale * (aimed ? 1.08 * hoverPulse : 1), xzScale)
      cell.dome.position.y = cell.baseY + (cell.animY < 0 ? 0.008 : 0)

      if (!cell.popped) {
        cell.domeMat.emissiveIntensity = aimed
          ? 0.58 + Math.sin(time * 9) * 0.14
          : this.def.kind === 'bubble_wrap'
            ? 0.12
            : 0.08
      }
    }

    // Spring-damped whole-toy recoil rock & celebratory pop-hop when all 9 bubbles finish!
    this.recoilVelX += (-this.recoilX * 220 - this.recoilVelX * 20) * clampedDt
    this.recoilVelZ += (-this.recoilZ * 220 - this.recoilVelZ * 20) * clampedDt
    this.recoilX += this.recoilVelX * clampedDt
    this.recoilZ += this.recoilVelZ * clampedDt
    this.recoilX = THREE.MathUtils.clamp(this.recoilX, -0.075, 0.075)
    this.recoilZ = THREE.MathUtils.clamp(this.recoilZ, -0.075, 0.075)
    if (this.state === 'unpopped' || this.state === 'ready') {
      this.visual.rotation.x = this.recoilX
      this.visual.rotation.z = this.recoilZ
    }
    if (this.celebratePulse > 0) {
      this.celebratePulse = Math.max(0, this.celebratePulse - clampedDt * 2.8)
      const hop = Math.sin((1 - this.celebratePulse) * Math.PI) * 0.11
      const squash = 1 + Math.sin((1 - this.celebratePulse) * Math.PI * 2) * 0.09
      if (this.state === 'ready') {
        this.visual.position.y = hop
        this.visual.scale.set(squash, 1 / squash, squash)
      }
      if (this.celebratePulse === 0 && this.state === 'ready') {
        this.visual.position.y = 0
        this.visual.scale.set(1, 1, 1)
      }
    }

    if (this.state === 'ready') {
      this.readyRingMat.opacity = 0.48 + Math.sin(time * 5.2) * 0.24
    } else if (this.state === 'unpopped') {
      this.readyRingMat.opacity = 0.26 + Math.sin(time * 3.5) * 0.1
    }
  }

  setSenseGlow(strength: number, time: number): void {
    const mat = this.beacon.material as THREE.MeshBasicMaterial
    if ((this.state !== 'unpopped' && this.state !== 'ready') || strength <= 0.01) {
      mat.opacity = 0
      return
    }
    mat.opacity = strength * (0.55 + Math.sin(time * 7.5) * 0.25)
    this.beacon.scale.setScalar(1 + Math.sin(time * 5.5) * 0.14)
  }
}
