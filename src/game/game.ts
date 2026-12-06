import * as THREE from 'three'
import type { Audio } from '../engine/audio'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { Quality } from '../engine/save'
import type { ModelKey, StagedAssetPool } from './assetManifest'
import { RoomCamera } from './camera'
import { CONFIG } from './config'
import { Effects } from './fx'
import { HelperRobot } from './robot'
import { buildRoom, type BuiltRoom, type BuiltZone } from './roomBuilder'
import { CATEGORIES, ROOMS, type ClutterItemDef, type ItemCategory } from './rooms'
import {
  advanceToNextRoom,
  createRun,
  recordMistake,
  recordPlacement,
  tick,
  type RunState,
} from './rules'
import { tuning } from './tuning'

export type Mode = 'attract' | 'playing' | 'paused' | 'ended'

export type HudSnapshot = {
  run: RunState
  roomName: string
  roomSizeLabel: string
  roomSubtitle: string
  nextRoomName: string | null
  heldLabel: string | null
  heldCategory: ItemCategory | null
  hoverHint: string | null
  tutorialMessage: string | null
  robotAssistEnabled: boolean
  robotBubble: string
  robotScreenPos: { x: number; y: number } | null
  doorUnlocked: boolean
}

export type GameHooks = {
  popup(text: string, screen: { x: number; y: number }, kind: 'score' | 'teach' | 'robot' | 'wrong'): void
  banner(text: string): void
  roomCleared(run: RunState, currentRoomName: string, nextRoomName: string): void
  tutorialDone(): void
  end(run: RunState): void
}

type ItemVisualState = 'floor' | 'player_held' | 'robot_carried' | 'arcing' | 'tidied'

type SceneItem = {
  def: ClutterItemDef
  root: THREE.Group
  visual: THREE.Object3D
  ringMesh: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  hitMesh: THREE.Mesh
  state: ItemVisualState
  floorPos: THREE.Vector3
  arcStart: THREE.Vector3
  arcEnd: THREE.Vector3
  arcT: number
  arcTargetRotY: number
  assignedZoneId: string | null
}

/**
 * Tidy Mansion 3D scene controller.
 * Manages cozy sunlit mansion rooms, raycast pick-up & place interactions, Pip the animated
 * virtual helper robot, learning demonstrations, and seamless small-to-big room progression.
 */
export class Game {
  mode: Mode = 'attract'
  run: RunState = createRun(0)
  reducedMotion = false
  robotAssistEnabled = true

  readonly scene = new THREE.Scene()
  readonly cam = new RoomCamera()
  readonly robot = new HelperRobot()

  private readonly fx = new Effects()
  private readonly sun: THREE.DirectionalLight
  private readonly hemi: THREE.HemisphereLight
  private readonly fill: THREE.DirectionalLight
  private readonly raycaster = new THREE.Raycaster()
  private readonly ndc = new THREE.Vector2()

  private builtRoom?: BuiltRoom
  private items: SceneItem[] = []
  private itemsGroup = new THREE.Group()
  private heldItemId: string | null = null
  private hoveredItemId: string | null = null
  private hoveredZoneId: string | null = null
  private hoveredDoor = false

  private time = 0
  private doorOpenProgress = 0
  private isDraggingOrbit = false
  private pointerDownPos = { x: 0, y: 0 }
  private lastPointerPos = { x: 0, y: 0 }
  private pointerDragged = false
  private pointerButton = 0
  private sensitivity = 1
  private invertY = false
  private loadingNextRoom = false

  constructor(
    private readonly renderer: Renderer,
    private readonly input: Input,
    private readonly audio: Audio,
    private readonly pool: StagedAssetPool,
    private readonly hooks: GameHooks,
  ) {
    this.scene.background = new THREE.Color('#282032')

    this.hemi = new THREE.HemisphereLight('#fff4e0', '#4a3748', 0.95)
    this.sun = new THREE.DirectionalLight('#ffebc8', 1.85)
    this.sun.position.set(8.5, 13.5, 7.0)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(renderer.shadowMapSize, renderer.shadowMapSize)
    this.sun.shadow.camera.near = 1
    this.sun.shadow.camera.far = 40
    const d = 11
    this.sun.shadow.camera.left = -d
    this.sun.shadow.camera.right = d
    this.sun.shadow.camera.top = d
    this.sun.shadow.camera.bottom = -d
    this.sun.shadow.bias = -0.0008

    this.fill = new THREE.DirectionalLight('#a8c8e8', 0.45)
    this.fill.position.set(-9, 6, -6)

    this.scene.add(this.hemi, this.sun, this.fill, this.itemsGroup, this.robot.root, this.fx.mesh)

    const robotGltf = this.pool.models.get('helper_robot')
    if (robotGltf) this.robot.attachModel(robotGltf)

    this.loadRoomScene(0, true)
    this.bindCanvasPointer()
  }

  get camera(): THREE.PerspectiveCamera {
    return this.cam.camera
  }

  applyPointerSettings(sensitivity: number, invertY: boolean): void {
    this.sensitivity = sensitivity
    this.invertY = invertY
  }

  setQuality(quality: Quality): void {
    this.renderer.applyQuality(quality)
    const size = this.renderer.shadowMapSize
    this.sun.shadow.map?.dispose()
    this.sun.shadow.map = null
    this.sun.shadow.mapSize.set(size, size)
    this.scene.traverse(obj => {
      const material = (obj as THREE.Mesh).material
      for (const m of Array.isArray(material) ? material : material ? [material] : []) m.needsUpdate = true
    })
  }

  start(): void {
    tuning.activate('run')
    this.run = { ...createRun(0), unranked: tuning.unranked }
    this.mode = 'playing'
    this.robotAssistEnabled = true
    this.heldItemId = null
    this.hoveredItemId = null
    this.hoveredZoneId = null
    this.fx.clear()
    this.loadRoomScene(0, true)
    this.input.endFrame()
    this.pool.prefetchLaterRooms()
  }

  pause(): void {
    if (this.mode === 'playing') this.mode = 'paused'
  }

  resume(): void {
    if (this.mode !== 'paused') return
    this.mode = 'playing'
    this.input.endFrame()
  }

  toTitle(): void {
    this.mode = 'attract'
    this.heldItemId = null
    this.hoveredItemId = null
    this.hoveredZoneId = null
    this.loadRoomScene(0, false)
  }

  toggleRobotAssist(): boolean {
    this.robotAssistEnabled = !this.robotAssistEnabled
    if (!this.robotAssistEnabled && this.robot.state === 'walk_to_item') {
      this.robot.cancelTask('Pausing assist! Just toggle me back on anytime.')
    }
    this.audio.play('ui')
    return this.robotAssistEnabled
  }

  /** Advance from a completed room into the next bigger mansion room. */
  async continueToNextRoom(): Promise<boolean> {
    if (this.loadingNextRoom) return false
    if (this.run.phase !== 'room_complete') return false
    const nextIdx = this.run.roomIndex + 1
    if (nextIdx >= ROOMS.length) return false

    this.loadingNextRoom = true
    try {
      await this.pool.loadStage(nextIdx)
      this.run = advanceToNextRoom(this.run)
      this.heldItemId = null
      this.hoveredItemId = null
      this.hoveredZoneId = null
      this.hoveredDoor = false
      this.fx.clear()
      this.loadRoomScene(nextIdx, true)
      this.audio.play('door')
      const room = ROOMS[nextIdx]
      this.hooks.banner(`Welcome to the ${room.name}!`)
      if (nextIdx === 1) this.hooks.tutorialDone()
      return true
    } finally {
      this.loadingNextRoom = false
    }
  }

  private loadRoomScene(roomIndex: number, snapCam: boolean): void {
    if (this.builtRoom) {
      this.scene.remove(this.builtRoom.group)
      this.builtRoom.dispose()
      this.builtRoom = undefined
    }
    this.clearItems()

    const roomDef = ROOMS[roomIndex]
    const built = buildRoom(roomDef)
    this.builtRoom = built
    this.scene.add(built.group)
    this.doorOpenProgress = 0

    // Match room lighting & backdrop mood
    this.scene.background = new THREE.Color(roomDef.palette.fog)
    this.hemi.color.set(roomDef.palette.ambient)
    this.sun.color.set(roomDef.palette.sun)
    const shadowExtent = Math.max(roomDef.width, roomDef.depth) * 0.72 + 2
    this.sun.shadow.camera.left = -shadowExtent
    this.sun.shadow.camera.right = shadowExtent
    this.sun.shadow.camera.top = shadowExtent
    this.sun.shadow.camera.bottom = -shadowExtent
    this.sun.shadow.camera.updateProjectionMatrix()

    this.cam.frameRoom(
      roomDef.cameraTarget,
      roomDef.cameraDistance,
      roomDef.cameraYaw,
      roomDef.cameraPitch,
      snapCam,
    )

    this.robot.resetForRoom(roomDef.robotStart, this.run.learnedRules.length)

    // Spawn all messy 3D items for this room
    for (const itemDef of roomDef.items) {
      this.spawnItem(itemDef)
    }
  }

  private clearItems(): void {
    while (this.itemsGroup.children.length > 0) {
      this.itemsGroup.remove(this.itemsGroup.children[0])
    }
    this.items = []
  }

  private spawnItem(def: ClutterItemDef): void {
    const meta = CATEGORIES[def.category]
    const root = new THREE.Group()
    root.position.set(def.pos[0], def.pos[1], def.pos[2])

    let visual: THREE.Object3D
    const gltf = this.pool.models.get(meta.modelKey as ModelKey)
    if (gltf) {
      visual = gltf.scene.clone(true)
      visual.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(visual)
      const size = box.getSize(new THREE.Vector3())
      const maxDim = Math.max(size.x, size.y, size.z, 0.01)
      const scale = meta.targetSize / maxDim
      visual.scale.setScalar(scale)
      visual.updateMatrixWorld(true)
      const scaledBox = new THREE.Box3().setFromObject(visual)
      const center = scaledBox.getCenter(new THREE.Vector3())
      visual.position.set(-center.x, -scaledBox.min.y, -center.z)
      visual.rotation.y = def.rotY

      visual.traverse(obj => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.castShadow = true
        mesh.receiveShadow = true
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        const clonedMats = mats.map(m => {
          const copy = m.clone()
          if ('roughness' in copy) {
            const sm = copy as THREE.MeshStandardMaterial
            sm.roughness = Math.max(0.62, sm.roughness)
            sm.metalness = Math.min(0.22, sm.metalness)
            if (def.tintHex && sm.color) sm.color.multiply(new THREE.Color(def.tintHex))
          }
          return copy
        })
        mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0]
      })
    } else {
      // Fallback geometry if model isn't loaded yet
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(meta.targetSize * 0.8, meta.targetSize * 0.6, meta.targetSize * 0.8),
        new THREE.MeshStandardMaterial({ color: meta.accentHex, roughness: 0.72 }),
      )
      box.position.y = meta.targetSize * 0.3
      box.castShadow = true
      visual = box
    }

    const holder = new THREE.Group()
    holder.add(visual)
    root.add(holder)

    // Floor selection/highlight ring beneath messy item
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffd666',
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const ringRadius = Math.max(0.26, meta.targetSize * 0.72)
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(ringRadius * 0.76, ringRadius, 24), ringMat)
    ringMesh.rotation.x = -Math.PI / 2
    ringMesh.position.y = 0.032
    root.add(ringMesh)

    // Generous click hit sphere for crisp, joyful picking
    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(0.42, meta.targetSize * 0.95), 10, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    hitMesh.position.y = Math.max(0.25, meta.targetSize * 0.45)
    hitMesh.userData = { kind: 'item', itemId: def.id }
    root.add(hitMesh)

    this.itemsGroup.add(root)
    this.items.push({
      def,
      root,
      visual: holder,
      ringMesh,
      ringMat,
      hitMesh,
      state: 'floor',
      floorPos: new THREE.Vector3(def.pos[0], def.pos[1], def.pos[2]),
      arcStart: new THREE.Vector3(),
      arcEnd: new THREE.Vector3(),
      arcT: 0,
      arcTargetRotY: 0,
      assignedZoneId: null,
    })
  }

  // ─── Pointer / Raycast Interaction ─────────────────────────────────────────

  private bindCanvasPointer(): void {
    const canvas = this.renderer.canvas
    canvas.addEventListener('contextmenu', e => e.preventDefault())

    canvas.addEventListener('pointerdown', e => {
      if (this.mode !== 'playing') return
      this.audio.unlock()
      this.pointerDownPos = { x: e.clientX, y: e.clientY }
      this.lastPointerPos = { x: e.clientX, y: e.clientY }
      this.pointerDragged = false
      this.pointerButton = e.button
      this.isDraggingOrbit = true
      canvas.setPointerCapture(e.pointerId)
    })

    canvas.addEventListener('pointermove', e => {
      if (this.mode !== 'playing') return
      this.updateHover(e.clientX, e.clientY)
      if (!this.isDraggingOrbit) return
      const dx = e.clientX - this.lastPointerPos.x
      const dy = e.clientY - this.lastPointerPos.y
      this.lastPointerPos = { x: e.clientX, y: e.clientY }
      const totalDrag = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y)
      if (totalDrag > 6 || this.pointerButton === 2) {
        this.pointerDragged = true
        const scale = 0.006 * this.sensitivity * CONFIG.camera.rotateSpeed
        const pitchSign = this.invertY ? -1 : 1
        this.cam.orbit(-dx * scale, dy * scale * pitchSign)
      }
    })

    canvas.addEventListener('pointerup', e => {
      if (this.isDraggingOrbit) {
        this.isDraggingOrbit = false
        try {
          canvas.releasePointerCapture(e.pointerId)
        } catch {
          // ignore if capture was already lost
        }
      }
      if (this.mode !== 'playing') return

      // Right-click drops held item cleanly
      if (this.pointerButton === 2 && !this.pointerDragged) {
        if (this.heldItemId) this.dropHeldItem()
        return
      }
      if (!this.pointerDragged && this.pointerButton === 0) {
        this.handleClickAt(e.clientX, e.clientY)
      }
    })

    canvas.addEventListener(
      'wheel',
      e => {
        if (this.mode !== 'playing') return
        e.preventDefault()
        this.cam.zoom(Math.sign(e.deltaY) * 0.9)
      },
      { passive: false },
    )
  }

  private raycastTargets(clientX: number, clientY: number): THREE.Intersection[] {
    const rect = this.renderer.canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return []
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    )
    this.raycaster.setFromCamera(this.ndc, this.cam.camera)

    const targets: THREE.Object3D[] = []
    for (const item of this.items) {
      if (item.state === 'floor') targets.push(item.hitMesh)
    }
    if (this.builtRoom) {
      for (const z of this.builtRoom.zones) targets.push(z.hitMesh)
      if (this.run.phase === 'room_complete') targets.push(this.builtRoom.doorHitMesh)
    }
    targets.push(this.robot.hitMesh)
    return this.raycaster.intersectObjects(targets, false)
  }

  private updateHover(clientX: number, clientY: number): void {
    const hits = this.raycastTargets(clientX, clientY)
    this.hoveredItemId = null
    this.hoveredZoneId = null
    this.hoveredDoor = false

    // Prioritize zones when holding an item, otherwise prioritize floor items
    if (this.heldItemId) {
      const zoneHit = hits.find(h => h.object.userData?.kind === 'zone')
      if (zoneHit) {
        this.hoveredZoneId = zoneHit.object.userData.zoneId
        this.renderer.canvas.style.cursor = 'pointer'
        return
      }
    }

    for (const h of hits) {
      const kind = h.object.userData?.kind
      if (kind === 'door' && this.run.phase === 'room_complete') {
        this.hoveredDoor = true
        this.renderer.canvas.style.cursor = 'pointer'
        return
      }
      if (kind === 'item') {
        this.hoveredItemId = h.object.userData.itemId
        this.renderer.canvas.style.cursor = 'pointer'
        return
      }
      if (kind === 'zone') {
        this.hoveredZoneId = h.object.userData.zoneId
        this.renderer.canvas.style.cursor = this.heldItemId ? 'pointer' : 'default'
        return
      }
      if (kind === 'robot') {
        this.renderer.canvas.style.cursor = 'pointer'
        return
      }
    }
    this.renderer.canvas.style.cursor = this.isDraggingOrbit ? 'grabbing' : 'grab'
  }

  private handleClickAt(clientX: number, clientY: number): void {
    const hits = this.raycastTargets(clientX, clientY)
    if (hits.length === 0) return

    // Clicking the unlocked Mansion Door advances into the next bigger room!
    if (this.run.phase === 'room_complete' && hits.some(h => h.object.userData?.kind === 'door')) {
      void this.continueToNextRoom()
      return
    }

    // If holding an item, clicking a furniture drop zone attempts placement!
    if (this.heldItemId) {
      const zoneHit = hits.find(h => h.object.userData?.kind === 'zone')
      if (zoneHit) {
        this.tryPlaceHeldInZone(zoneHit.object.userData.zoneId)
        return
      }
    }

    // Clicking a floor item picks it up (replacing any currently held item cleanly)
    const itemHit = hits.find(h => h.object.userData?.kind === 'item')
    if (itemHit) {
      this.pickUpItem(itemHit.object.userData.itemId)
      return
    }

    // Clicking Pip makes Pip wave hello
    const robotHit = hits.find(h => h.object.userData?.kind === 'robot')
    if (robotHit) {
      this.robot.waveHello(this.run.learnedRules.length)
      this.audio.play('robot')
      this.fx.burst(this.robot.root.position.clone().setY(1.2), '#5ee8de', 12, 3.5)
    }
  }

  /** Programmatic & interactive pickup of a floor item by ID. */
  pickUpItem(itemId: string): boolean {
    if (this.run.phase !== 'playing') return false
    const item = this.items.find(i => i.def.id === itemId && i.state === 'floor')
    if (!item) return false
    if (this.heldItemId && this.heldItemId !== itemId) {
      this.dropHeldItem()
    }
    this.heldItemId = item.def.id
    item.state = 'player_held'
    this.audio.play('pickup')
    this.fx.burst(item.root.position.clone().setY(0.35), '#ffd35c', 10, 3)

    // If Pip was heading for this exact item, Pip cheerily yields it to the player
    if (this.robot.targetItemId === item.def.id && !this.robot.carryingItemId) {
      this.robot.cancelTask('Go ahead—show me where that goes!')
    }
    return true
  }

  dropHeldItem(): void {
    if (!this.heldItemId) return
    const item = this.items.find(i => i.def.id === this.heldItemId)
    if (item && item.state === 'player_held') {
      item.state = 'floor'
      item.root.position.copy(item.floorPos)
      item.visual.position.y = 0
      item.visual.scale.setScalar(1)
    }
    this.heldItemId = null
    this.audio.play('ui')
  }

  /** Attempt placing the player's currently held item onto the chosen furniture zone. */
  tryPlaceHeldInZone(zoneId: string): boolean {
    if (this.run.phase !== 'playing' || !this.heldItemId || !this.builtRoom) return false
    const item = this.items.find(i => i.def.id === this.heldItemId)
    const zone = this.builtRoom.zoneById.get(zoneId)
    if (!item || !zone) return false

    if (zone.def.category !== item.def.category) {
      this.run = recordMistake(this.run)
      this.audio.play('wrong')
      this.cam.addShake(0.18)
      const meta = CATEGORIES[item.def.category]
      const screen = this.project(zone.group.position.clone().setY(1.2))
      this.hooks.popup(`Try the ${meta.zoneLabel}!`, screen, 'wrong')
      this.robot.reactWrongPlacement(`Hmm, ${meta.label}s belong on the ${meta.zoneLabel}!`)
      return false
    }

    this.heldItemId = null
    this.completeItemPlacement(item, zone, 'player')
    return true
  }

  private completeItemPlacement(item: SceneItem, zone: BuiltZone, actor: 'player' | 'robot'): void {
    const slotIdx = Math.min(zone.worldSlots.length - 1, zone.occupiedCount)
    zone.occupiedCount += 1
    const dest = zone.worldSlots[slotIdx].clone()

    item.state = 'arcing'
    item.arcStart.copy(item.root.position)
    item.arcEnd.copy(dest)
    item.arcT = 0
    item.arcTargetRotY = zone.def.rotY
    item.assignedZoneId = zone.def.id
    item.ringMesh.visible = false

    const outcome = recordPlacement(this.run, item.def.id, item.def.category, actor)
    this.run = outcome.state

    const meta = CATEGORIES[item.def.category]
    const popPos = this.project(dest.clone().add(new THREE.Vector3(0, 0.45, 0)))

    if (outcome.taughtNewRule) {
      this.audio.play('teach')
      this.fx.burst(dest, '#5ee8de', 34, 6.2)
      this.hooks.popup(`+${outcome.points} TAUGHT PIP!`, popPos, 'teach')
      this.hooks.banner(`Pip Learned: ${meta.ruleText}`)
      this.robot.celebrateLearned(dest, meta.ruleText)
    } else if (actor === 'robot') {
      this.audio.play('robot')
      this.fx.burst(dest, '#7ef9ff', 22, 4.8)
      this.hooks.popup(`+${outcome.points} PIP ASSIST!`, popPos, 'robot')
    } else {
      this.audio.play('place')
      this.fx.burst(dest, '#ffd35c', 22, 5.0)
      const streak = this.run.combo > 1 ? ` ×${this.run.combo}` : ''
      this.hooks.popup(`+${outcome.points}${streak}`, popPos, 'score')
    }

    if (outcome.mansionWon) {
      this.mode = 'ended'
      this.audio.play('win')
      this.fx.burst(new THREE.Vector3(0, 1.8, 0), '#ffd35c', 65, 9)
      if (this.builtRoom) this.robot.celebrateRoomCleared(this.builtRoom.doorGroup.position)
      this.hooks.end(this.run)
    } else if (outcome.roomCleared) {
      this.audio.play('door')
      if (this.builtRoom) {
        this.robot.celebrateRoomCleared(this.builtRoom.doorGroup.position)
        this.fx.burst(this.builtRoom.doorGroup.position.clone().setY(1.4), '#ffd35c', 50, 7.5)
      }
      const curRoom = ROOMS[this.run.roomIndex]
      const nextRoom = ROOMS[this.run.roomIndex + 1]
      if (nextRoom) {
        this.hooks.roomCleared(this.run, curRoom.name, nextRoom.name)
      }
    }
  }

  // ─── Fixed-step Simulation ─────────────────────────────────────────────────

  step(dt: number): void {
    const playing = this.mode === 'playing'
    if (!playing) return

    this.run.unranked ||= tuning.unranked

    // Keyboard camera orbit (WASD / Arrow keys / Q & E)
    const moveX = this.input.move.x
    const moveY = this.input.move.y
    if (Math.abs(moveX) > 0.05 || Math.abs(moveY) > 0.05) {
      this.cam.orbit(moveX * 1.45 * dt, moveY * 0.9 * dt)
    }

    if (this.run.phase === 'playing') {
      this.run = tick(this.run, dt)
    }

    // Step Pip the Helper Robot!
    this.robot.step(dt, {
      canRequestTask:
        this.run.phase === 'playing' &&
        this.robotAssistEnabled &&
        this.run.learnedRules.length > 0,
      requestTask: () => {
        tuning.activate('task')
        return this.assignRobotNextTask()
      },
      getItemPos: itemId => {
        const it = this.items.find(i => i.def.id === itemId && i.state === 'floor')
        return it ? it.root.position : null
      },
      onPickUpItem: itemId => {
        if (!this.builtRoom) return null
        const it = this.items.find(i => i.def.id === itemId && i.state === 'floor')
        if (!it) return null
        const zone = this.builtRoom.zoneByCategory.get(it.def.category)
        if (!zone) return null
        it.state = 'robot_carried'
        it.ringMesh.visible = false
        this.audio.play('pickup')
        return {
          zoneStandPos: zone.robotStandWorld,
          zoneLabel: zone.def.label,
        }
      },
      onDeliverItem: itemId => {
        if (!this.builtRoom) return
        const it = this.items.find(i => i.def.id === itemId && i.state === 'robot_carried')
        if (!it) return
        const zone = this.builtRoom.zoneByCategory.get(it.def.category)
        if (!zone) return
        this.completeItemPlacement(it, zone, 'robot')
      },
    })

    // Sync carried item to Pip's front carry anchor
    if (this.robot.carryingItemId) {
      const carried = this.items.find(i => i.def.id === this.robot.carryingItemId)
      if (carried && carried.state === 'robot_carried') {
        const carryWorld = new THREE.Vector3()
        this.robot.carryAnchor.getWorldPosition(carryWorld)
        carried.root.position.copy(carryWorld)
        carried.visual.position.y = 0
        carried.visual.rotation.y = this.robot.visualPivot.rotation.y
      }
    }

    // Animate arcing items smoothly into furniture slots
    for (const item of this.items) {
      if (item.state === 'arcing') {
        item.arcT = Math.min(1, item.arcT + dt * 3.1)
        const ease = 1 - (1 - item.arcT) ** 3
        item.root.position.lerpVectors(item.arcStart, item.arcEnd, ease)
        item.root.position.y += Math.sin(item.arcT * Math.PI) * 0.65
        item.visual.position.y = 0
        item.visual.scale.setScalar(1 + Math.sin(item.arcT * Math.PI) * 0.14)
        if (item.arcT >= 1) {
          item.state = 'tidied'
          item.root.position.copy(item.arcEnd)
          item.visual.scale.setScalar(1)
          item.visual.rotation.y = item.arcTargetRotY
        }
      }
    }

    // Smoothly swing open the Grand Mansion Door once the room is 100% tidy!
    if (this.builtRoom) {
      const wantOpen = this.run.phase === 'room_complete' || this.run.phase === 'won' ? 1 : 0
      this.doorOpenProgress += (wantOpen - this.doorOpenProgress) * Math.min(1, dt * 3.2)
      const angle = this.doorOpenProgress * 1.15
      this.builtRoom.doorLeafLeft.rotation.y = -angle
      this.builtRoom.doorLeafRight.rotation.y = angle
      this.builtRoom.doorGlowMat.opacity = 0.12 + this.doorOpenProgress * (0.72 + Math.sin(this.time * 4) * 0.12)
    }
  }

  private assignRobotNextTask(): boolean {
    if (!this.builtRoom) return false
    const learned = new Set(this.run.learnedRules)
    let best: SceneItem | null = null
    let bestDistSq = Infinity

    for (const item of this.items) {
      if (item.state !== 'floor') continue
      if (!learned.has(item.def.category)) continue
      const dSq = item.root.position.distanceToSquared(this.robot.root.position)
      if (dSq < bestDistSq) {
        bestDistSq = dSq
        best = item
      }
    }
    if (!best) return false
    const zone = this.builtRoom.zoneByCategory.get(best.def.category)
    if (!zone) return false
    const meta = CATEGORIES[best.def.category]
    this.robot.assignTask(best.def.id, best.def.category, best.root.position, meta.label, zone.def.label)
    return true
  }

  // ─── Per-frame Visual Render ───────────────────────────────────────────────

  render(_alpha: number, frameSeconds: number): void {
    this.time += frameSeconds
    if (this.mode === 'attract') {
      this.cam.updateAttract(this.time)
    } else {
      this.cam.update(frameSeconds, this.reducedMotion)
    }

    this.robot.updateAnimation(frameSeconds)
    this.fx.update(frameSeconds)
    this.updateHighlights()
    this.renderer.render(this.scene, this.cam.camera)
  }

  private updateHighlights(): void {
    const heldItem = this.heldItemId ? this.items.find(i => i.def.id === this.heldItemId) : null
    const isTutorial = ROOMS[this.run.roomIndex]?.isTutorial ?? false
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5.2)

    // Highlight floor & held items
    for (const item of this.items) {
      if (item.state === 'player_held') {
        item.visual.position.y = 0.85 + Math.sin(this.time * 4.5) * 0.08
        item.visual.rotation.y += 0.018
        item.visual.scale.setScalar(1.16)
        item.ringMesh.visible = true
        item.ringMat.color.set('#5ee8de')
        item.ringMat.opacity = 0.75
      } else if (item.state === 'floor') {
        const hovered = item.def.id === this.hoveredItemId
        const known = this.run.learnedRules.includes(item.def.category)
        item.visual.position.y = hovered ? 0.14 + pulse * 0.06 : 0
        item.visual.scale.setScalar(hovered ? 1.12 : 1)
        item.ringMesh.visible = true
        item.ringMat.color.set(hovered ? '#ffffff' : known ? '#5ee8de' : '#ffd35c')
        item.ringMat.opacity = hovered ? 0.85 : 0.28 + pulse * 0.22
      }
    }

    // Highlight furniture drop zones
    if (this.builtRoom) {
      for (const z of this.builtRoom.zones) {
        const isHovered = z.def.id === this.hoveredZoneId
        const isHeldMatch = heldItem ? z.def.category === heldItem.def.category : false
        if (heldItem && (isTutorial ? isHeldMatch : isHovered)) {
          z.ringMat.color.set(isHeldMatch || !isTutorial ? '#7ef9ff' : '#ffd35c')
          z.ringMat.opacity = isHovered ? 0.9 : 0.52 + pulse * 0.35
          const s = 1 + pulse * 0.08
          z.ringMesh.scale.setScalar(s)
        } else if (heldItem) {
          z.ringMat.color.set('#ffd35c')
          z.ringMat.opacity = 0.24
          z.ringMesh.scale.setScalar(1)
        } else {
          z.ringMat.color.set('#ffd35c')
          z.ringMat.opacity = isHovered ? 0.42 : 0.12
          z.ringMesh.scale.setScalar(1)
        }
      }
    }
  }

  // ─── HUD Snapshot & Helpers ────────────────────────────────────────────────

  hudSnapshot(): HudSnapshot {
    const room = ROOMS[this.run.roomIndex]
    const nextRoom = ROOMS[this.run.roomIndex + 1] ?? null
    const held = this.heldItemId ? this.items.find(i => i.def.id === this.heldItemId) : null
    const heldMeta = held ? CATEGORIES[held.def.category] : null

    let hoverHint: string | null = null
    if (this.hoveredDoor && this.run.phase === 'room_complete' && nextRoom) {
      hoverHint = `Click Mansion Door → Enter ${nextRoom.name}`
    } else if (held && this.hoveredZoneId && this.builtRoom) {
      const z = this.builtRoom.zoneById.get(this.hoveredZoneId)
      if (z) hoverHint = `Click to place ${heldMeta!.label} on ${z.def.label}`
    } else if (!held && this.hoveredItemId) {
      const it = this.items.find(i => i.def.id === this.hoveredItemId)
      if (it) {
        const m = CATEGORIES[it.def.category]
        const known = this.run.learnedRules.includes(it.def.category)
        hoverHint = known
          ? `${m.label} (Pip knows: ${m.ruleText}) — Click to pick up`
          : `${m.label} (New for Pip!) — Click to pick up & teach`
      }
    }

    // Step-by-step tutorial prompt exclusively in Room 1 (Cozy Study Nook)
    let tutorialMessage: string | null = null
    if (room.isTutorial && this.run.phase === 'playing') {
      if (this.run.roomTidied === 0 && !held) {
        tutorialMessage = 'Step 1: Click any scattered item on the floor (try the red Storybook!) to pick it up.'
      } else if (held && this.run.learnedRules.length === 0) {
        const m = CATEGORIES[held.def.category]
        tutorialMessage = `Step 2: Click the glowing ${m.zoneLabel} to place the ${m.label} and teach Pip where it belongs!`
      } else if (this.run.learnedRules.length === 1 && this.run.roomTidied < this.run.roomTotal) {
        const firstRule = CATEGORIES[this.run.learnedRules[0]].ruleText
        tutorialMessage = `Pip learned ${firstRule}! Watch Pip tidy matching items automatically while you teach the remaining items.`
      } else {
        tutorialMessage = 'Finish tidying this small study room to unlock the Mansion Door into the bigger Living Parlor!'
      }
    }

    const robotHeadWorld = this.robot.root.position.clone().add(new THREE.Vector3(0, 1.82, 0))
    const robotScreenPos = this.project(robotHeadWorld)

    return {
      run: this.run,
      roomName: room.name,
      roomSizeLabel: room.sizeLabel,
      roomSubtitle: room.subtitle,
      nextRoomName: nextRoom?.name ?? null,
      heldLabel: heldMeta?.label ?? null,
      heldCategory: held?.def.category ?? null,
      hoverHint,
      tutorialMessage,
      robotAssistEnabled: this.robotAssistEnabled,
      robotBubble: this.robot.bubbleText,
      robotScreenPos,
      doorUnlocked: this.run.phase === 'room_complete' || this.run.phase === 'won',
    }
  }

  /** Helper used by smoke tests to inspect remaining items in the active room. */
  remainingItems(): Array<{ id: string; category: ItemCategory; zoneId: string }> {
    if (!this.builtRoom) return []
    const out: Array<{ id: string; category: ItemCategory; zoneId: string }> = []
    for (const item of this.items) {
      if (item.state === 'floor' || item.state === 'player_held') {
        const z = this.builtRoom.zoneByCategory.get(item.def.category)
        if (z) out.push({ id: item.def.id, category: item.def.category, zoneId: z.def.id })
      }
    }
    return out
  }

  project(world: THREE.Vector3): { x: number; y: number } {
    const v = world.clone().project(this.cam.camera)
    const canvas = this.renderer.canvas
    return {
      x: ((v.x + 1) / 2) * canvas.clientWidth,
      y: ((1 - v.y) / 2) * canvas.clientHeight,
    }
  }
}
