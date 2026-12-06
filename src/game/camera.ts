import * as THREE from 'three'
import { CONFIG } from './config'
import type { ColliderBox } from './rooms'

/**
 * First-person mansion exploration camera:
 * - WASD / Arrow walking + Shift sprint + C crouch
 * - Wall + furniture AABB circle-vs-box collision resolution
 * - Mouse look via Pointer Lock OR effortless click-drag fallback
 * - Subtle walk head-bob (automatically suppressed when reducedMotion is enabled)
 * - Gentle interior attract pan while on the title screen
 */
export class FirstPersonCamera {
  readonly camera: THREE.PerspectiveCamera
  readonly position = new THREE.Vector3(0, 0, 0)
  yaw = 0
  pitch = -0.08
  eyeHeight: number = CONFIG.player.eyeHeight
  moveSpeed01 = 0
  isCrouching = false

  private boundsHalfW = 4.0
  private boundsHalfD = 3.4
  private colliders: ColliderBox[] = []
  private bobPhase = 0
  private shake = 0

  private readonly forwardVec = new THREE.Vector3()
  private readonly rightVec = new THREE.Vector3()
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ')

  constructor() {
    const aspect =
      typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerWidth / window.innerHeight : 16 / 9
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, aspect, 0.08, 95)
  }

  configureRoom(
    width: number,
    depth: number,
    spawn: readonly [number, number, number],
    spawnYaw: number,
    colliders: ColliderBox[],
  ): void {
    this.boundsHalfW = width * 0.5 - CONFIG.player.radius - 0.14
    this.boundsHalfD = depth * 0.5 - CONFIG.player.radius - 0.14
    this.colliders = colliders
    this.position.set(spawn[0], 0, spawn[2])
    this.yaw = spawnYaw
    this.pitch = -0.14
    this.eyeHeight = CONFIG.player.eyeHeight
    this.moveSpeed01 = 0
    this.shake = 0
    this.syncCamera(true)
  }

  addLookDelta(dx: number, dy: number): void {
    const sens = CONFIG.camera.rotateSpeed
    this.yaw -= dx * sens
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens, -1.28, 1.18)
  }

  addShake(amount: number): void {
    this.shake = Math.min(0.25, this.shake + amount)
  }

  lookAtWorld(target: THREE.Vector3): void {
    const eyeY = this.position.y + this.eyeHeight
    const dx = target.x - this.position.x
    const dy = target.y - eyeY
    const dz = target.z - this.position.z
    const horiz = Math.max(0.001, Math.hypot(dx, dz))
    this.yaw = Math.atan2(-dx, -dz)
    this.pitch = THREE.MathUtils.clamp(Math.atan2(dy, horiz), -1.28, 1.18)
    this.syncCamera(true)
  }

  setPose(x: number, z: number, yaw: number, pitch = -0.12): void {
    this.position.set(x, 0, z)
    this.resolveCollisions()
    this.yaw = yaw
    this.pitch = THREE.MathUtils.clamp(pitch, -1.28, 1.18)
    this.syncCamera(true)
  }

  /** Cozy interior tour camera while on the title screen before clicking Play. */
  updateAttract(time: number): void {
    if (Math.abs(this.camera.fov - CONFIG.camera.fov) > 0.05) {
      this.camera.fov = CONFIG.camera.fov
      this.camera.updateProjectionMatrix()
    }
    const radius = Math.min(this.boundsHalfW, this.boundsHalfD) * 0.65
    const a = time * 0.22
    this.camera.position.set(Math.sin(a) * radius, 1.95 + Math.sin(time * 0.4) * 0.12, Math.cos(a) * radius * 0.85)
    this.camera.lookAt(0, 1.0, -0.7)
  }

  update(
    dt: number,
    moveX: number,
    moveY: number,
    sprint: boolean,
    crouch: boolean,
    reducedMotion: boolean,
  ): void {
    this.isCrouching = crouch
    const targetEye = crouch ? CONFIG.player.crouchHeight : CONFIG.player.eyeHeight
    this.eyeHeight += (targetEye - this.eyeHeight) * Math.min(1, dt * 12)
    this.shake = Math.max(0, this.shake - dt * 2.2)

    const sinY = Math.sin(this.yaw)
    const cosY = Math.cos(this.yaw)
    this.forwardVec.set(-sinY, 0, -cosY)
    this.rightVec.set(cosY, 0, -sinY)

    const speed = crouch
      ? CONFIG.player.walkSpeed * 0.62
      : sprint
        ? CONFIG.player.sprintSpeed
        : CONFIG.player.walkSpeed

    const mag = Math.hypot(moveX, moveY)
    const nx = mag > 1 ? moveX / mag : moveX
    const ny = mag > 1 ? moveY / mag : moveY

    if (mag > 0.01) {
      this.position.x += (this.rightVec.x * nx + this.forwardVec.x * ny) * speed * dt
      this.position.z += (this.rightVec.z * nx + this.forwardVec.z * ny) * speed * dt
      this.resolveCollisions()
      this.bobPhase += dt * (sprint ? 11.5 : 8.2)
    }

    const targetMove01 = mag > 0.05 ? Math.min(1, mag * (sprint ? 1.2 : 0.85)) : 0
    this.moveSpeed01 += (targetMove01 - this.moveSpeed01) * Math.min(1, dt * 10)

    this.syncCamera(reducedMotion)
  }

  private resolveCollisions(): void {
    this.position.x = THREE.MathUtils.clamp(this.position.x, -this.boundsHalfW, this.boundsHalfW)
    this.position.z = THREE.MathUtils.clamp(this.position.z, -this.boundsHalfD, this.boundsHalfD)

    const r = CONFIG.player.radius
    for (const box of this.colliders) {
      const closestX = THREE.MathUtils.clamp(this.position.x, box.minX, box.maxX)
      const closestZ = THREE.MathUtils.clamp(this.position.z, box.minZ, box.maxZ)
      const dx = this.position.x - closestX
      const dz = this.position.z - closestZ
      const distSq = dx * dx + dz * dz
      if (distSq < r * r) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq)
          const push = r - dist
          this.position.x += (dx / dist) * push
          this.position.z += (dz / dist) * push
        } else {
          const dLeft = Math.abs(this.position.x - box.minX)
          const dRight = Math.abs(box.maxX - this.position.x)
          const dTop = Math.abs(this.position.z - box.minZ)
          const dBot = Math.abs(box.maxZ - this.position.z)
          const m = Math.min(dLeft, dRight, dTop, dBot)
          if (m === dLeft) this.position.x = box.minX - r
          else if (m === dRight) this.position.x = box.maxX + r
          else if (m === dTop) this.position.z = box.minZ - r
          else this.position.z = box.maxZ + r
        }
      }
    }
    this.position.x = THREE.MathUtils.clamp(this.position.x, -this.boundsHalfW, this.boundsHalfW)
    this.position.z = THREE.MathUtils.clamp(this.position.z, -this.boundsHalfD, this.boundsHalfD)
  }

  private syncCamera(reducedMotion: boolean): void {
    if (Math.abs(this.camera.fov - CONFIG.camera.fov) > 0.05) {
      this.camera.fov = CONFIG.camera.fov
      this.camera.updateProjectionMatrix()
    }
    const bobY = reducedMotion ? 0 : Math.sin(this.bobPhase * 2) * 0.032 * this.moveSpeed01
    const jx = !reducedMotion && this.shake > 0.001 ? (Math.random() - 0.5) * this.shake * 0.08 : 0
    const jy = !reducedMotion && this.shake > 0.001 ? (Math.random() - 0.5) * this.shake * 0.08 : 0
    this.camera.position.set(this.position.x + jx, this.position.y + this.eyeHeight + bobY + jy, this.position.z)
    this.euler.set(this.pitch, this.yaw, 0, 'YXZ')
    this.camera.quaternion.setFromEuler(this.euler)
    this.camera.updateMatrixWorld(true)
  }
}
