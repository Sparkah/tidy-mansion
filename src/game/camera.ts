import * as THREE from 'three'
import { CONFIG } from './config'

/**
 * Smooth isometric/orbit camera tailored for cozy 3D room tidying.
 * Supports pointer drag rotation, scroll zoom, keyboard orbit, and live Tweak FOV/distance.
 */
export class RoomCamera {
  readonly camera: THREE.PerspectiveCamera
  readonly target = new THREE.Vector3(0, 0.8, 0)
  private readonly desiredTarget = new THREE.Vector3(0, 0.8, 0)
  yaw = 0.48
  pitch = 0.64
  distance = 9.2
  private desiredYaw = 0.48
  private desiredPitch = 0.64
  private desiredDistance = 9.2
  private minDistance = 5.5
  private maxDistance = 22.0
  private shake = 0

  constructor() {
    const aspect = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerWidth / window.innerHeight : 16 / 9
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, aspect, 0.15, 140)
  }

  frameRoom(
    center: readonly [number, number, number],
    distance: number,
    yaw: number,
    pitch: number,
    instant = false,
  ): void {
    this.desiredTarget.set(center[0], center[1], center[2])
    this.desiredDistance = distance
    this.desiredYaw = yaw
    this.desiredPitch = pitch
    this.minDistance = Math.max(4.5, distance * 0.55)
    this.maxDistance = distance * 1.65
    if (instant) {
      this.target.copy(this.desiredTarget)
      this.distance = this.desiredDistance
      this.yaw = this.desiredYaw
      this.pitch = this.desiredPitch
      this.applyTransform(0)
    }
  }

  orbit(deltaYaw: number, deltaPitch: number): void {
    this.desiredYaw += deltaYaw
    this.desiredPitch = Math.max(0.28, Math.min(1.18, this.desiredPitch + deltaPitch))
  }

  zoom(delta: number): void {
    this.desiredDistance = Math.max(this.minDistance, Math.min(this.maxDistance, this.desiredDistance + delta))
  }

  addShake(amount: number): void {
    this.shake = Math.min(0.4, this.shake + amount)
  }

  updateAttract(time: number): void {
    if (this.camera.fov !== CONFIG.camera.fov) {
      this.camera.fov = CONFIG.camera.fov
      this.camera.updateProjectionMatrix()
    }
    const dist = this.desiredDistance * CONFIG.camera.distanceScale * 1.04
    const yaw = this.desiredYaw + Math.sin(time * 0.22) * 0.36
    const pitch = this.desiredPitch - 0.04 + Math.sin(time * 0.17) * 0.04
    const horiz = Math.cos(pitch) * dist
    this.camera.position.set(
      this.desiredTarget.x + Math.sin(yaw) * horiz,
      this.desiredTarget.y + Math.sin(pitch) * dist,
      this.desiredTarget.z + Math.cos(yaw) * horiz,
    )
    this.camera.lookAt(this.desiredTarget.x - 0.4, this.desiredTarget.y, this.desiredTarget.z)
  }

  update(dt: number, reducedMotion = false): void {
    if (this.camera.fov !== CONFIG.camera.fov) {
      this.camera.fov = CONFIG.camera.fov
      this.camera.updateProjectionMatrix()
    }
    const alpha = 1 - Math.exp(-CONFIG.camera.follow * dt)
    this.target.lerp(this.desiredTarget, alpha)
    this.yaw += (this.desiredYaw - this.yaw) * alpha
    this.pitch += (this.desiredPitch - this.pitch) * alpha
    this.distance += (this.desiredDistance - this.distance) * alpha
    this.shake = Math.max(0, this.shake - dt * 2.2)
    this.applyTransform(reducedMotion ? 0 : this.shake)
  }

  private applyTransform(shakeMag: number): void {
    const dist = this.distance * CONFIG.camera.distanceScale
    const horiz = Math.cos(this.pitch) * dist
    const sx = shakeMag > 0.001 ? (Math.random() - 0.5) * shakeMag * 0.35 : 0
    const sy = shakeMag > 0.001 ? (Math.random() - 0.5) * shakeMag * 0.35 : 0
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * horiz + sx,
      this.target.y + Math.sin(this.pitch) * dist + sy,
      this.target.z + Math.cos(this.yaw) * horiz,
    )
    this.camera.lookAt(this.target)
  }
}
