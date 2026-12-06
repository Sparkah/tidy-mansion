import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { CONFIG } from './config'
import type { ItemCategory } from './rooms'

export type RobotState =
  | 'idle'
  | 'celebrate_learn'
  | 'walk_to_item'
  | 'scan_item'
  | 'carry_to_zone'
  | 'celebrate_room'

export type RobotStatusInfo = {
  state: RobotState
  bubbleText: string
  targetItemId: string | null
  carryingItemId: string | null
  activeCategory: ItemCategory | null
}

/**
 * Strip horizontal root/hip translation from in-place animation clips so the animated
 * visual stays strictly pinned to its logical gameplay root (no rubber-banding or drift).
 */
function sanitizeLoopClip(source: THREE.AnimationClip): THREE.AnimationClip {
  const clip = source.clone()
  for (const track of clip.tracks) {
    if (!track.name.endsWith('.position')) continue
    const lower = track.name.toLowerCase()
    const isRootOrHip =
      lower.includes('root') ||
      lower.includes('hips') ||
      lower.includes('pelvis') ||
      lower.includes('armature')
    if (!isRootOrHip || track.values.length < 3) continue
    const x0 = track.values[0]
    const z0 = track.values[2]
    for (let i = 0; i < track.values.length; i += 3) {
      track.values[i] = x0
      track.values[i + 2] = z0
    }
  }
  return clip
}

/**
 * Pip — our friendly rigged & animated 3D virtual helper robot!
 * Watches player placements, learns category rules, scans matching objects,
 * walks to them with travel-facing yaw alignment, carries them to furniture, and tidies them!
 */
export class HelperRobot {
  readonly root = new THREE.Group()
  readonly visualPivot = new THREE.Group()
  readonly carryAnchor = new THREE.Group()
  readonly hitMesh: THREE.Mesh

  state: RobotState = 'idle'
  bubbleText = 'Hi! Show me where items belong!'
  targetItemId: string | null = null
  carryingItemId: string | null = null
  activeCategory: ItemCategory | null = null

  private mixer?: THREE.AnimationMixer
  private idleAction?: THREE.AnimationAction
  private walkAction?: THREE.AnimationAction
  private activeClip: 'idle' | 'walk' = 'idle'

  private scanCone: THREE.Mesh
  private scanConeMat: THREE.MeshBasicMaterial
  private haloRing: THREE.Mesh
  private haloMat: THREE.MeshBasicMaterial
  private fallbackBody?: THREE.Group

  private targetPos = new THREE.Vector3()
  private lookAtPos = new THREE.Vector3()
  private stateTimer = 0
  private thinkTimer = 0.6
  private bobTime = 0
  private hopOffset = 0
  private facingYaw = 0

  constructor() {
    this.root.add(this.visualPivot)
    this.carryAnchor.position.set(0, 0.92, 0.54)
    this.visualPivot.add(this.carryAnchor)

    // Friendly cyan floor halo under Pip
    this.haloMat = new THREE.MeshBasicMaterial({
      color: '#5ce8e2',
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.haloRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 28), this.haloMat)
    this.haloRing.rotation.x = -Math.PI / 2
    this.haloRing.position.y = 0.03
    this.root.add(this.haloRing)

    // Holographic scanning cone emitted when Pip learns or scans an item
    this.scanConeMat = new THREE.MeshBasicMaterial({
      color: '#6bf6ff',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    this.scanCone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.35, 18, 1, true), this.scanConeMat)
    this.scanCone.rotation.x = -Math.PI / 2
    this.scanCone.position.set(0, 1.02, 0.92)
    this.visualPivot.add(this.scanCone)

    // Click hitbox so player can click Pip to wave / check status
    this.hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.52, 0.52, 1.55, 12),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    this.hitMesh.position.y = 0.78
    this.hitMesh.userData = { kind: 'robot' }
    this.root.add(this.hitMesh)

    // Clean placeholder body until GLB loads
    this.buildFallbackVisual()
  }

  private buildFallbackVisual(): void {
    const g = new THREE.Group()
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.32, 0.42, 6, 12),
      new THREE.MeshStandardMaterial({ color: '#eef5f2', roughness: 0.55, metalness: 0.12 }),
    )
    body.position.y = 0.72
    body.castShadow = true
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.27, 14, 12),
      new THREE.MeshStandardMaterial({ color: '#58b8b0', roughness: 0.5, metalness: 0.15 }),
    )
    head.position.y = 1.24
    head.castShadow = true
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.15, 0.12),
      new THREE.MeshStandardMaterial({ color: '#1b2d38', emissive: '#4ce8f5', emissiveIntensity: 0.45, roughness: 0.3 }),
    )
    visor.position.set(0, 1.25, 0.22)
    g.add(body, head, visor)
    this.fallbackBody = g
    this.visualPivot.add(g)
  }

  /** Attach the rigged + animated GLB model with SkeletonUtils.clone and grounded pivot. */
  attachModel(gltf: GLTF): void {
    if (this.fallbackBody) {
      this.visualPivot.remove(this.fallbackBody)
      this.fallbackBody = undefined
    }
    const model = SkeletonUtils.clone(gltf.scene)
    model.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(model)
    const size = box.getSize(new THREE.Vector3())
    const targetHeight = 1.48
    const scale = size.y > 0.01 ? targetHeight / size.y : 1
    model.scale.setScalar(scale)
    model.updateMatrixWorld(true)

    const scaledBox = new THREE.Box3().setFromObject(model)
    const center = scaledBox.getCenter(new THREE.Vector3())
    model.position.set(-center.x, -scaledBox.min.y, -center.z)

    // Keep surfaces cozy and glare-safe (respecting 3D rendering safety roughness floor)
    model.traverse(obj => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = true
      mesh.receiveShadow = true
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const m of mats) {
        if (m && 'roughness' in m) {
          const sm = m as THREE.MeshStandardMaterial
          sm.roughness = Math.max(0.58, sm.roughness)
          sm.metalness = Math.min(0.25, sm.metalness)
        }
      }
    })

    // Wrapper node preserves glTF +Z facing aligned to visualPivot +Z
    const modelWrap = new THREE.Group()
    modelWrap.add(model)
    this.visualPivot.add(modelWrap)

    // Setup AnimationMixer with sanitized in-place clips
    if (gltf.animations && gltf.animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(model)
      const clips = gltf.animations.map(sanitizeLoopClip)
      const findClip = (hint: string) =>
        clips.find(c => c.name.toLowerCase().includes(hint))
      const walkClip = findClip('walk') ?? clips[clips.length - 1]
      const idleClip = findClip('idle') ?? clips[0]

      if (idleClip) {
        this.idleAction = this.mixer.clipAction(idleClip)
        this.idleAction.setLoop(THREE.LoopRepeat, Infinity)
        this.idleAction.play()
      }
      if (walkClip && walkClip !== idleClip) {
        this.walkAction = this.mixer.clipAction(walkClip)
        this.walkAction.setLoop(THREE.LoopRepeat, Infinity)
      }
      this.activeClip = 'idle'
    }
  }

  resetForRoom(startPos: readonly [number, number, number], knownCount: number): void {
    this.root.position.set(startPos[0], startPos[1], startPos[2])
    this.facingYaw = 0
    this.visualPivot.rotation.y = 0
    this.state = 'idle'
    this.targetItemId = null
    this.carryingItemId = null
    this.activeCategory = null
    this.stateTimer = 0
    this.thinkTimer = 0.85
    this.hopOffset = 0
    this.scanConeMat.opacity = 0
    this.bubbleText =
      knownCount > 0
        ? `Ready! I remember ${knownCount} tidy rules from earlier!`
        : 'Hi! Place an item so I can learn where it belongs!'
    this.setAnim('idle')
  }

  /** Celebrate & scan when the player teaches Pip a brand-new category rule! */
  celebrateLearned(zoneWorldPos: THREE.Vector3, ruleText: string): void {
    if (this.carryingItemId) return
    this.state = 'celebrate_learn'
    this.stateTimer = 1.5
    this.lookAtPos.copy(zoneWorldPos)
    this.bubbleText = `Learned! ${ruleText}`
    this.targetItemId = null
    this.setAnim('idle')
  }

  celebrateRoomCleared(doorPos: THREE.Vector3): void {
    this.state = 'celebrate_room'
    this.lookAtPos.copy(doorPos)
    this.targetItemId = null
    this.carryingItemId = null
    this.activeCategory = null
    this.bubbleText = 'Room spotless! Mansion doors unlocked!'
    this.setAnim('idle')
  }

  reactWrongPlacement(hintText: string): void {
    if (this.state === 'idle') {
      this.bubbleText = hintText
      this.hopOffset = 0.14
    }
  }

  waveHello(knownCount: number): void {
    this.hopOffset = 0.24
    if (this.state === 'idle') {
      this.bubbleText =
        knownCount > 0
          ? `Beep boop! I know ${knownCount} rules and I'm ready to help!`
          : 'Beep boop! Show me where an object belongs!'
    }
  }

  /** Begin walking toward a messy item whose category Pip already learned. */
  assignTask(itemId: string, category: ItemCategory, itemPos: THREE.Vector3, itemLabel: string, zoneLabel: string): void {
    this.state = 'walk_to_item'
    this.targetItemId = itemId
    this.carryingItemId = null
    this.activeCategory = category
    this.targetPos.set(itemPos.x, 0, itemPos.z)
    this.bubbleText = `I know ${itemLabel}s → ${zoneLabel}!`
    this.setAnim('walk')
  }

  cancelTask(reason?: string): void {
    this.state = 'idle'
    this.targetItemId = null
    this.carryingItemId = null
    this.activeCategory = null
    this.thinkTimer = 0.5
    if (reason) this.bubbleText = reason
    this.setAnim('idle')
  }

  get status(): RobotStatusInfo {
    return {
      state: this.state,
      bubbleText: this.bubbleText,
      targetItemId: this.targetItemId,
      carryingItemId: this.carryingItemId,
      activeCategory: this.activeCategory,
    }
  }

  private setAnim(clip: 'idle' | 'walk'): void {
    if (this.activeClip === clip) return
    this.activeClip = clip
    if (!this.idleAction || !this.walkAction) return
    const next = clip === 'walk' ? this.walkAction : this.idleAction
    const prev = clip === 'walk' ? this.idleAction : this.walkAction
    next.reset().fadeIn(0.2).play()
    prev.fadeOut(0.2)
  }

  private turnToward(targetX: number, targetZ: number, dt: number): void {
    const dx = targetX - this.root.position.x
    const dz = targetZ - this.root.position.z
    if (dx * dx + dz * dz < 1e-5) return
    const desired = Math.atan2(dx, dz)
    let diff = desired - this.facingYaw
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    const maxStep = CONFIG.robot.turnSpeed * dt
    this.facingYaw += Math.abs(diff) <= maxStep ? diff : Math.sign(diff) * maxStep
    this.visualPivot.rotation.y = this.facingYaw
  }

  /**
   * Fixed-step robot behavior & locomotion update.
   * Returns events so `Game` coordinates picking up & placing items cleanly.
   */
  step(
    dt: number,
    callbacks: {
      canRequestTask: boolean
      requestTask(): boolean
      getItemPos(itemId: string): THREE.Vector3 | null
      onPickUpItem(itemId: string): { zoneStandPos: THREE.Vector3; zoneLabel: string } | null
      onDeliverItem(itemId: string): void
    },
  ): void {
    this.bobTime += dt
    this.hopOffset = Math.max(0, this.hopOffset - dt * 1.1)

    let showScan = false

    switch (this.state) {
      case 'idle': {
        this.setAnim('idle')
        if (callbacks.canRequestTask) {
          this.thinkTimer -= dt
          if (this.thinkTimer <= 0) {
            const started = callbacks.requestTask()
            this.thinkTimer = started ? CONFIG.robot.thinkCooldown : 0.65
          }
        }
        break
      }

      case 'celebrate_learn': {
        showScan = true
        this.turnToward(this.lookAtPos.x, this.lookAtPos.z, dt)
        this.stateTimer -= dt
        this.hopOffset = Math.abs(Math.sin(this.bobTime * 10)) * 0.16
        if (this.stateTimer <= 0) {
          this.state = 'idle'
          this.thinkTimer = 0.35
        }
        break
      }

      case 'walk_to_item': {
        if (!this.targetItemId) {
          this.cancelTask()
          break
        }
        const livePos = callbacks.getItemPos(this.targetItemId)
        if (!livePos) {
          // Player picked it up or tidied it first!
          this.cancelTask('Nice teamwork! Looking for another item...')
          break
        }
        this.targetPos.set(livePos.x, 0, livePos.z)
        const dist = this.moveToward(this.targetPos, dt, 0.72)
        if (dist <= 0.74) {
          this.state = 'scan_item'
          this.stateTimer = CONFIG.robot.scanSeconds
          this.setAnim('idle')
        }
        break
      }

      case 'scan_item': {
        showScan = true
        if (!this.targetItemId) {
          this.cancelTask()
          break
        }
        const livePos = callbacks.getItemPos(this.targetItemId)
        if (!livePos) {
          this.cancelTask('You got that one!')
          break
        }
        this.turnToward(livePos.x, livePos.z, dt)
        this.stateTimer -= dt
        if (this.stateTimer <= 0) {
          const delivery = callbacks.onPickUpItem(this.targetItemId)
          if (!delivery) {
            this.cancelTask()
            break
          }
          this.carryingItemId = this.targetItemId
          this.targetPos.set(delivery.zoneStandPos.x, 0, delivery.zoneStandPos.z)
          this.state = 'carry_to_zone'
          this.bubbleText = `Tidying → ${delivery.zoneLabel}`
          this.setAnim('walk')
        }
        break
      }

      case 'carry_to_zone': {
        if (!this.carryingItemId) {
          this.cancelTask()
          break
        }
        const dist = this.moveToward(this.targetPos, dt, 0.25)
        if (dist <= 0.28) {
          const deliveredId = this.carryingItemId
          this.carryingItemId = null
          this.targetItemId = null
          this.activeCategory = null
          this.state = 'idle'
          this.thinkTimer = CONFIG.robot.thinkCooldown
          this.setAnim('idle')
          this.hopOffset = 0.2
          this.bubbleText = 'All neat and tidy!'
          callbacks.onDeliverItem(deliveredId)
        }
        break
      }

      case 'celebrate_room': {
        this.turnToward(this.lookAtPos.x, this.lookAtPos.z, dt)
        this.hopOffset = Math.abs(Math.sin(this.bobTime * 6.5)) * 0.14
        break
      }
    }

    // Smooth visual updates
    const walking = this.state === 'walk_to_item' || this.state === 'carry_to_zone'
    const walkBob = walking && !this.walkAction ? Math.abs(Math.sin(this.bobTime * 9)) * 0.06 : 0
    this.visualPivot.position.y = this.hopOffset + walkBob

    const targetScanOpacity = showScan ? 0.26 + Math.sin(this.bobTime * 14) * 0.08 : 0
    this.scanConeMat.opacity += (targetScanOpacity - this.scanConeMat.opacity) * Math.min(1, dt * 12)
    this.haloRing.rotation.z = this.bobTime * (walking ? 1.8 : 0.6)
    this.haloMat.color.set(showScan ? '#ffd35c' : '#5ce8e2')
  }

  private moveToward(dest: THREE.Vector3, dt: number, stopRadius: number): number {
    const dx = dest.x - this.root.position.x
    const dz = dest.z - this.root.position.z
    const dist = Math.hypot(dx, dz)
    if (dist <= stopRadius) return dist
    this.turnToward(dest.x, dest.z, dt)
    const stepLen = Math.min(dist - stopRadius, CONFIG.robot.walkSpeed * dt)
    if (stepLen > 0) {
      this.root.position.x += (dx / dist) * stepLen
      this.root.position.z += (dz / dist) * stepLen
    }
    return Math.hypot(dest.x - this.root.position.x, dest.z - this.root.position.z)
  }

  updateAnimation(frameSeconds: number): void {
    this.mixer?.update(frameSeconds)
  }
}
