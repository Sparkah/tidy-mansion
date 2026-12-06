import * as THREE from 'three'

type Particle = {
  life: number
  max: number
  pos: THREE.Vector3
  vel: THREE.Vector3
  target?: THREE.Vector3
  size: number
  color: THREE.Color
  gravity: number
}

const MAX = 520

/**
 * Pooled particle system on one InstancedMesh (a single draw call for foam, suction, sparkles & bursts).
 */
export class Effects {
  readonly mesh: THREE.InstancedMesh
  private particles: Particle[] = []
  private readonly dummy = new THREE.Object3D()

  constructor() {
    const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false })
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.09, 0), mat, MAX)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.setColorAt(0, new THREE.Color())
  }

  burst(at: THREE.Vector3, color: THREE.ColorRepresentation, count = 22, speed = 5.2): void {
    const c = new THREE.Color(color)
    for (let i = 0; i < count; i += 1) {
      const dir = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.15, Math.random() - 0.5).normalize()
      this.spawn({
        life: 0,
        max: 0.45 + Math.random() * 0.35,
        pos: at.clone(),
        vel: dir.multiplyScalar(speed * (0.4 + Math.random() * 0.6)),
        size: 0.7 + Math.random() * 0.7,
        color: c,
        gravity: -10,
      })
    }
  }

  /** Bubbly white/aqua soap suds emitted while scrubbing dirt with Spray & Wipes. */
  foam(at: THREE.Vector3, count = 5): void {
    const colors = ['#ffffff', '#d4fbff', '#eefcf9']
    for (let i = 0; i < count; i += 1) {
      const c = new THREE.Color(colors[i % colors.length])
      const offset = new THREE.Vector3((Math.random() - 0.5) * 0.24, Math.random() * 0.08, (Math.random() - 0.5) * 0.24)
      const vel = new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.7 + Math.random() * 1.1, (Math.random() - 0.5) * 1.4)
      this.spawn({
        life: 0,
        max: 0.38 + Math.random() * 0.24,
        pos: at.clone().add(offset),
        vel,
        size: 0.55 + Math.random() * 0.55,
        color: c,
        gravity: -1.6,
      })
    }
  }

  /** Dust/crumb motes physically pulled from a debris pile into the Hoover nozzle. */
  suction(from: THREE.Vector3, nozzle: THREE.Vector3, color: THREE.ColorRepresentation = '#cbb799', count = 5): void {
    const c = new THREE.Color(color)
    for (let i = 0; i < count; i += 1) {
      const start = from.clone().add(
        new THREE.Vector3((Math.random() - 0.5) * 0.55, Math.random() * 0.2, (Math.random() - 0.5) * 0.55),
      )
      const vel = nozzle.clone().sub(start).normalize().multiplyScalar(3.5 + Math.random() * 2.5)
      this.spawn({
        life: 0,
        max: 0.26 + Math.random() * 0.16,
        pos: start,
        vel,
        target: nozzle.clone(),
        size: 0.55 + Math.random() * 0.45,
        color: c,
        gravity: 0,
      })
    }
  }

  /** Bright clean sparkle pop when a stain, dust pile, trash piece, or crooked painting finishes. */
  sparkle(at: THREE.Vector3): void {
    const cols = ['#ffe478', '#78f5ee', '#ffffff']
    for (let i = 0; i < 18; i += 1) {
      const a = (i / 18) * Math.PI * 2
      const vel = new THREE.Vector3(Math.cos(a) * (1.2 + Math.random() * 1.5), 1.4 + Math.random() * 2.0, Math.sin(a) * (1.2 + Math.random() * 1.5))
      this.spawn({
        life: 0,
        max: 0.48 + Math.random() * 0.3,
        pos: at.clone().add(new THREE.Vector3(0, 0.08, 0)),
        vel,
        size: 0.65 + Math.random() * 0.6,
        color: new THREE.Color(cols[i % cols.length]),
        gravity: -4.2,
      })
    }
  }

  puff(at: THREE.Vector3, strength = 1): void {
    const c = new THREE.Color('#f3e6cf')
    const n = Math.round(8 + strength * 8)
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2
      const vel = new THREE.Vector3(Math.cos(a), 0.25 + Math.random() * 0.3, Math.sin(a)).multiplyScalar(1.6 + strength * 2.4)
      this.spawn({
        life: 0,
        max: 0.35 + Math.random() * 0.2,
        pos: at.clone(),
        vel,
        size: 0.9 + Math.random() * 0.7,
        color: c,
        gravity: -1.8,
      })
    }
  }

  private spawn(p: Particle): void {
    if (this.particles.length >= MAX) this.particles.shift()
    this.particles.push(p)
  }

  update(dt: number): void {
    this.particles = this.particles.filter(p => (p.life += dt) < p.max)
    this.particles.forEach((p, i) => {
      if (p.target) {
        p.pos.lerp(p.target, Math.min(1, dt * 11))
      } else {
        p.vel.y += p.gravity * dt
        p.vel.multiplyScalar(Math.max(0, 1 - 2.2 * dt))
        p.pos.addScaledVector(p.vel, dt)
      }
      const k = Math.max(0.01, 1 - p.life / p.max)
      this.dummy.position.copy(p.pos)
      this.dummy.scale.setScalar(p.size * k)
      this.dummy.rotation.set(p.life * 6, p.life * 4, 0)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
      this.mesh.setColorAt(i, p.color)
    })
    this.mesh.count = this.particles.length
    this.mesh.instanceMatrix.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }

  clear(): void {
    this.particles = []
    this.mesh.count = 0
  }
}
