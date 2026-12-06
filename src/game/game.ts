import * as THREE from 'three'
import type { Audio } from '../engine/audio'
import {
  HandController,
  TOOL_FRIENDLY_NAME,
  type HandControlMode,
  type HandFrameState,
} from '../engine/handControls'
import type { Input } from '../engine/input'
import type { Renderer } from '../engine/renderer'
import type { Quality } from '../engine/save'
import type { ModelKey, StagedAssetPool } from './assetManifest'
import { FirstPersonCamera } from './camera'
import { CONFIG } from './config'
import { Effects } from './fx'
import type { BuiltPoppable } from './poppable'
import { buildRoom, type BuiltDust, type BuiltRoom, type BuiltZone } from './roomBuilder'
import {
  CATEGORY_META,
  getFloorSurfaceY,
  getRoomColliders,
  ROOMS,
  type CleaningTool,
  type ClutterSpawn,
  type ItemCategory,
  type ZoneId,
} from './rooms'
import { MansionRules, type ScoreSummary, type TaskCounts } from './rules'
import { tuning } from './tuning'
import { ToolViewmodel } from './viewmodel'

export type Mode = 'attract' | 'playing' | 'paused' | 'ended'

export type TargetPrompt = {
  title: string
  action: string
  progress: number | null
  progressLabel?: string
  wrongTool: boolean
  suggestedTool?: CleaningTool
}

export type HudSnapshot = {
  mode: Mode
  roomIndex: number
  totalRooms: number
  roomName: string
  roomSizeLabel: string
  roomBadge: string
  nextRoomName: string | null
  roomPercent: number
  counts: TaskCounts
  score: number
  combo: number
  comboTimer: number
  elapsed: number
  activeTool: CleaningTool
  heldLabel: string | null
  heldCategory: ItemCategory | null
  targetPrompt: TargetPrompt | null
  tipText: string | null
  senseCooldown: number
  senseActive: boolean
  pointerLocked: boolean
  organizedCategories: ItemCategory[]
  doorUnlocked: boolean
  hand: HandFrameState
}

export type GameHooks = {
  popup(text: string, screen: { x: number; y: number }, kind: 'score' | 'teach' | 'robot' | 'wrong'): void
  banner(text: string): void
  roomCleared(summary: ScoreSummary, currentRoomName: string, nextRoomName: string): void
  tutorialDone(): void
  end(summary: ScoreSummary, rules: MansionRules): void
}

type ItemVisualState = 'floor' | 'player_held' | 'arcing' | 'settling' | 'dropping' | 'tidied'

type SceneItem = {
  def: ClutterSpawn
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
  arcStartRotY: number
  arcTargetRotY: number
  arcHeight: number
  settleT: number
  pickupT: number
  pickupStartPos: THREE.Vector3
  assignedZoneId: ZoneId | null
}

type LookTarget =
  | { kind: 'stain'; id: string; point: THREE.Vector3; uv: THREE.Vector2; dist: number }
  | { kind: 'dust'; id: string; point: THREE.Vector3; dist: number }
  | { kind: 'trash'; id: string; point: THREE.Vector3; dist: number }
  | { kind: 'fix'; id: string; point: THREE.Vector3; dist: number }
  | { kind: 'bubble'; popId: string; bubbleIndex: number; point: THREE.Vector3; dist: number }
  | { kind: 'poppable'; popId: string; point: THREE.Vector3; dist: number }
  | { kind: 'item'; id: string; point: THREE.Vector3; dist: number }
  | { kind: 'zone'; id: ZoneId; point: THREE.Vector3; dist: number }
  | { kind: 'door'; point: THREE.Vector3; dist: number }

const TOOLS_ORDER: readonly CleaningTool[] = ['wipes', 'hoover', 'trash', 'hands']

/**
 * Tidy Mansion — First-Person Tactile Cleaning, Desk Gamification, Mirelo Foley & Optional Webcam Hand Controls.
 */
export class Game {
  mode: Mode = 'attract'
  readonly rules = new MansionRules()
  reducedMotion = false
  activeTool: CleaningTool = 'wipes'

  readonly scene = new THREE.Scene()
  readonly cam = new FirstPersonCamera()
  readonly viewmodel = new ToolViewmodel()
  readonly hands = new HandController()

  private readonly fx = new Effects()
  private readonly hemi: THREE.HemisphereLight
  private readonly sun: THREE.DirectionalLight
  private readonly raycaster = new THREE.Raycaster()
  private readonly aimNdc = new THREE.Vector2(0, 0)

  private builtRoom?: BuiltRoom
  private items: SceneItem[] = []
  private itemsGroup = new THREE.Group()
  private heldItemId: string | null = null
  private heldPoppableId: string | null = null
  private lookTarget: LookTarget | null = null

  private time = 0
  private doorOpenProgress = 0
  private senseTimer = 0
  private senseCooldown = 0
  private lmbHeld = false
  private draggingLook = false
  private lastDragPos = { x: 0, y: 0 }
  private crouchHeld = false
  private spraySoundCooldown = 0
  private popSweepCooldown = 0
  private loadingNextRoom = false
  private sensitivity = 1
  private invertY = false
  private roomCompleteNotified = -1

  constructor(
    private readonly renderer: Renderer,
    private readonly input: Input,
    private readonly audio: Audio,
    private readonly pool: StagedAssetPool,
    private readonly hooks: GameHooks,
  ) {
    this.scene.background = new THREE.Color('#2d2433')
    this.hemi = new THREE.HemisphereLight('#fff5e6', '#5c463c', 1.05)
    this.sun = new THREE.DirectionalLight('#ffedd1', 1.45)
    this.sun.position.set(5, 11, 5)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(renderer.shadowMapSize, renderer.shadowMapSize)
    this.sun.shadow.camera.near = 0.5
    this.sun.shadow.camera.far = 36
    const d = 10
    this.sun.shadow.camera.left = -d
    this.sun.shadow.camera.right = d
    this.sun.shadow.camera.top = d
    this.sun.shadow.camera.bottom = -d
    this.sun.shadow.bias = -0.0008

    // Mount first-person handheld tool rig directly onto the camera!
    this.cam.camera.add(this.viewmodel.root)
    this.scene.add(this.cam.camera, this.hemi, this.sun, this.itemsGroup, this.fx.mesh)

    this.loadRoomScene(0)
    this.bindControls()
  }

  get camera(): THREE.PerspectiveCamera {
    return this.cam.camera
  }

  get isPointerLocked(): boolean {
    return document.pointerLockElement === this.renderer.canvas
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
  }

  // ─── Optional On-Device Webcam Hand Controls ───────────────────────────────

  attachHandPreview(canvas: HTMLCanvasElement | null): void {
    this.hands.attachPreviewCanvas(canvas)
  }

  async toggleHandControls(): Promise<boolean> {
    if (this.hands.state.enabled) {
      this.hands.disable()
      this.audio.setHooverActive(false)
      this.hooks.banner('Cam Controls off — WASD & Mouse active')
      return false
    }
    this.input.unlockPointer()
    const res = await this.hands.enable()
    if (res.ok) {
      this.audio.play('ui')
      this.hooks.banner(this.handModeBanner(this.hands.mode))
      return true
    }
    this.hooks.banner(res.error ?? 'Webcam unavailable — WASD & Mouse remain active!')
    return false
  }

  setHandMode(mode: HandControlMode): void {
    this.hands.setMode(mode)
    this.audio.play('ui')
    if (this.hands.state.enabled) {
      if (mode === 'finger' || mode === 'hybrid') this.input.unlockPointer()
      this.hooks.banner(this.handModeBanner(mode))
    }
  }

  toggleHeadLook(): void {
    const next = !this.hands.state.headLookEnabled
    this.hands.setHeadLookEnabled(next)
    this.audio.play('ui')
    this.hooks.banner(next ? 'Head-Turn Camera Look ON (press [R] to center)' : 'Head-Turn Camera Look OFF (Mouse / Drag look active)')
  }

  recenterHead(): void {
    this.hands.recenterHead()
    this.audio.play('ui')
    this.hooks.banner('Head look centered to your current pose!')
  }

  private handModeBanner(mode: HandControlMode): string {
    switch (mode) {
      case 'air':
        return 'Face Aim: Left/Right Eye Wink = Switch Tool · Open Mouth = Use Tool · Head L/R/U/D = Look!'
      case 'finger':
        return 'Finger Pop: Point Finger to Aim · Open Mouth or Pinch = Pop Exact Bubble · Wink L/R = Tools!'
      case 'hybrid':
        return 'Hybrid Cam: Left/Right Eye Wink = Switch Tool · Open Mouth = Use Tool · Head L/R/U/D = Look!'
    }
  }

  /** Start a fresh Solo Mansion run from Room 1 (Small Tutorial Study). */
  startSolo(): void {
    tuning.activate('run')
    this.rules.resetRun()
    this.rules.unranked = tuning.unranked
    this.roomCompleteNotified = -1
    this.mode = 'playing'
    this.heldItemId = null
    this.heldPoppableId = null
    this.selectTool('wipes', false)
    this.viewmodel.setHolding(false)
    this.viewmodel.resetBag()
    this.fx.clear()
    this.loadRoomScene(0)
    this.input.endFrame()
    this.pool.prefetchLaterRooms()
  }

  pause(): void {
    if (this.mode !== 'playing') return
    this.mode = 'paused'
    this.lmbHeld = false
    this.draggingLook = false
    this.audio.setHooverActive(false)
    this.input.unlockPointer()
  }

  resume(): void {
    if (this.mode !== 'paused') return
    this.mode = 'playing'
    this.input.endFrame()
  }

  toTitle(): void {
    this.mode = 'attract'
    this.lmbHeld = false
    this.draggingLook = false
    this.heldItemId = null
    this.heldPoppableId = null
    this.audio.setHooverActive(false)
    this.viewmodel.setHolding(false)
    this.input.unlockPointer()
    this.viewmodel.root.visible = false
    this.loadRoomScene(0)
  }

  selectTool(tool: CleaningTool, playSound = true): void {
    if (this.heldItemId && tool !== 'hands') {
      this.dropHeldItem()
    }
    if (this.heldPoppableId && tool !== 'hands') {
      this.dropHeldPoppable()
    }
    this.activeTool = tool
    this.viewmodel.setTool(tool)
    if (tool !== 'hoover') this.audio.setHooverActive(false)
    if (playSound) this.audio.play('ui')
  }

  triggerSense(): void {
    if (this.mode !== 'playing' || this.senseCooldown > 0) return
    tuning.activate('sense')
    this.senseTimer = CONFIG.tools.senseDuration
    this.senseCooldown = CONFIG.tools.senseDuration + 1.5
    this.audio.play('scan')
    this.hooks.banner('Dirt Sense Active — Remaining tasks highlighted!')
  }

  async continueToNextRoom(): Promise<boolean> {
    if (this.loadingNextRoom || !this.rules.isRoomClean || !this.rules.hasNextRoom) return false
    return this.transitionToRoom(this.rules.roomIndex + 1)
  }

  private async transitionToRoom(nextIdx: number): Promise<boolean> {
    if (this.loadingNextRoom || nextIdx < 0 || nextIdx >= ROOMS.length) return false
    this.loadingNextRoom = true
    try {
      await this.pool.loadStage(nextIdx)
      this.rules.startRoom(nextIdx)
      this.roomCompleteNotified = -1
      this.heldItemId = null
      this.heldPoppableId = null
      this.lmbHeld = false
      this.audio.setHooverActive(false)
      this.viewmodel.setHolding(false)
      this.viewmodel.resetBag()
      this.fx.clear()
      this.loadRoomScene(nextIdx)
      this.audio.play('door')
      const room = ROOMS[nextIdx]
      this.hooks.banner(`Welcome to the ${room.name}!`)
      if (nextIdx === 1) this.hooks.tutorialDone()
      return true
    } finally {
      this.loadingNextRoom = false
    }
  }

  private loadRoomScene(roomIndex: number): void {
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
    this.viewmodel.root.visible = this.mode === 'playing'

    const colliders = getRoomColliders(roomDef)
    this.cam.configureRoom(roomDef.width, roomDef.depth, roomDef.playerSpawn, roomDef.playerYaw, colliders)

    for (const itemDef of roomDef.clutter) {
      this.spawnItem(itemDef, roomDef)
    }
  }

  private clearItems(): void {
    while (this.itemsGroup.children.length > 0) {
      this.itemsGroup.remove(this.itemsGroup.children[0])
    }
    while (this.viewmodel.heldPropAnchor.children.length > 0) {
      this.viewmodel.heldPropAnchor.remove(this.viewmodel.heldPropAnchor.children[0])
    }
    this.items = []
  }

  private spawnItem(def: ClutterSpawn, roomDef: (typeof ROOMS)[number]): void {
    const meta = CATEGORY_META[def.category]
    const floorY = getFloorSurfaceY(roomDef, def.pos[0], def.pos[2])
    const root = new THREE.Group()
    root.position.set(def.pos[0], floorY, def.pos[2])

    let visual: THREE.Object3D
    const gltf = this.pool.models.get(meta.modelKey as ModelKey)
    if (gltf) {
      visual = gltf.scene.clone(true)
      visual.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(visual)
      const size = box.getSize(new THREE.Vector3())
      const maxDim = Math.max(size.x, size.y, size.z, 0.01)
      visual.scale.setScalar(meta.targetScale / maxDim)
      visual.updateMatrixWorld(true)
      const sb = new THREE.Box3().setFromObject(visual)
      const center = sb.getCenter(new THREE.Vector3())
      visual.position.set(-center.x, -sb.min.y, -center.z)

      visual.traverse(obj => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.castShadow = true
        mesh.receiveShadow = true
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
        for (const m of mats) {
          if ('roughness' in m) {
            const sm = m as THREE.MeshStandardMaterial
            sm.roughness = Math.max(0.6, sm.roughness)
            sm.metalness = Math.min(0.22, sm.metalness)
          }
        }
      })
    } else {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(meta.targetScale * 0.8, meta.targetScale * 0.6, meta.targetScale * 0.8),
        new THREE.MeshStandardMaterial({ color: meta.color, roughness: 0.72 }),
      )
      box.position.y = meta.targetScale * 0.3
      box.castShadow = true
      visual = box
    }

    const holder = new THREE.Group()
    holder.add(visual)
    holder.rotation.y = def.rotY
    root.add(holder)

    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ffd666',
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
    const ringRadius = Math.max(0.24, meta.targetScale * 0.68)
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(ringRadius * 0.76, ringRadius, 24), ringMat)
    ringMesh.rotation.x = -Math.PI / 2
    ringMesh.position.y = 0.03
    root.add(ringMesh)

    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(Math.max(0.36, meta.targetScale * 0.85), 10, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    )
    hitMesh.position.y = Math.max(0.22, meta.targetScale * 0.45)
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
      floorPos: new THREE.Vector3(def.pos[0], floorY, def.pos[2]),
      arcStart: new THREE.Vector3(),
      arcEnd: new THREE.Vector3(),
      arcT: 0,
      arcStartRotY: def.rotY,
      arcTargetRotY: 0,
      arcHeight: 0.45,
      settleT: 0,
      pickupT: 1,
      pickupStartPos: new THREE.Vector3(),
      assignedZoneId: null,
    })
  }

  // ─── First-Person Input Binding (WASD + Mouse untouched!) ─────────────────

  private bindControls(): void {
    const canvas = this.renderer.canvas
    canvas.addEventListener('contextmenu', e => e.preventDefault())

    window.addEventListener('keydown', e => {
      if (this.mode !== 'playing') return
      const typing = (e.target as HTMLElement | null)?.matches?.('input, textarea')
      if (typing) return
      if (e.code === 'Digit1') this.selectTool('wipes')
      else if (e.code === 'Digit2') this.selectTool('hoover')
      else if (e.code === 'Digit3') this.selectTool('trash')
      else if (e.code === 'Digit4') this.selectTool('hands')
      else if (e.code === 'KeyQ' || e.code === 'Tab') {
        e.preventDefault()
        this.triggerSense()
      } else if (e.code === 'KeyE') {
        this.handleQuickInteract()
      } else if (e.code === 'KeyR' && this.hands.state.enabled) {
        this.recenterHead()
      } else if (e.code === 'KeyC' || e.code === 'ControlLeft') {
        this.crouchHeld = true
      }
    })

    window.addEventListener('keyup', e => {
      if (e.code === 'KeyC' || e.code === 'ControlLeft') this.crouchHeld = false
    })

    canvas.addEventListener('pointerdown', e => {
      if (this.mode !== 'playing') return
      this.audio.unlock()
      if (e.button === 0) {
        if (!this.isPointerLocked && this.input.method !== 'touch' && !this.hands.usesFingertipCursor) {
          this.input.lockPointer()
        }
        this.lmbHeld = true
        this.handlePrimaryPress()
      } else if (e.button === 2) {
        if (this.isPointerLocked) {
          if (this.heldItemId) this.dropHeldItem()
          else if (this.heldPoppableId) this.dropHeldPoppable()
          else this.triggerSense()
        } else {
          this.draggingLook = true
          this.lastDragPos = { x: e.clientX, y: e.clientY }
          try {
            canvas.setPointerCapture(e.pointerId)
          } catch {
            // ignore
          }
        }
      }
    })

    window.addEventListener('pointermove', e => {
      if (this.mode !== 'playing' || !this.draggingLook) return
      const dx = e.clientX - this.lastDragPos.x
      const dy = e.clientY - this.lastDragPos.y
      this.lastDragPos = { x: e.clientX, y: e.clientY }
      const pitchSign = this.invertY ? -1 : 1
      const ldx = dx * 0.0045 * this.sensitivity
      const ldy = dy * 0.0045 * this.sensitivity * pitchSign
      this.cam.addLookDelta(ldx, ldy)
      this.viewmodel.addLookSway(ldx, ldy)
    })

    window.addEventListener('pointerup', e => {
      if (e.button === 0) {
        this.lmbHeld = false
        if (!this.hands.state.hoovering) this.audio.setHooverActive(false)
      }
      if (e.button === 2 && this.draggingLook) {
        this.draggingLook = false
        try {
          canvas.releasePointerCapture(e.pointerId)
        } catch {
          // ignore
        }
      }
    })

    window.addEventListener('blur', () => {
      this.lmbHeld = false
      this.draggingLook = false
      this.crouchHeld = false
      this.audio.setHooverActive(false)
    })

    canvas.addEventListener(
      'wheel',
      e => {
        if (this.mode !== 'playing') return
        e.preventDefault()
        const idx = TOOLS_ORDER.indexOf(this.activeTool)
        const next = (idx + (e.deltaY > 0 ? 1 : -1) + TOOLS_ORDER.length) % TOOLS_ORDER.length
        this.selectTool(TOOLS_ORDER[next])
      },
      { passive: false },
    )
  }

  // ─── Center-Screen OR Fingertip-Cursor Raycasting & Tool Actions ──────────

  private updateLookTarget(): void {
    this.lookTarget = null
    if (!this.builtRoom) return

    const camOn = this.hands.state.enabled
    const fingerAim = this.hands.usesFingertipCursor
    if (this.hands.usesFingertipCursor) {
      this.aimNdc.set(this.hands.state.ndcX, this.hands.state.ndcY)
    } else {
      this.aimNdc.set(0, 0)
    }

    const baseReach = CONFIG.player.reach + (camOn ? 1.15 : 0)
    this.raycaster.setFromCamera(this.aimNdc, this.cam.camera)
    this.raycaster.far = baseReach + 1.25

    const targets: THREE.Object3D[] = []
    for (const s of this.builtRoom.stains) if (!s.cleaned) targets.push(s.mesh)
    for (const d of this.builtRoom.dusts) if (!d.cleaned) targets.push(d.hitMesh)
    for (const t of this.builtRoom.trash) if (!t.collected) targets.push(t.hitMesh)
    for (const f of this.builtRoom.fixes) if (!f.fixed) targets.push(f.hitMesh)
    for (const p of this.builtRoom.poppables) {
      if (p.state === 'unpopped') {
        for (const c of p.cells) if (!c.popped) targets.push(c.hitMesh)
        targets.push(p.bodyHitMesh)
      } else if (p.state === 'ready') {
        targets.push(p.bodyHitMesh)
      }
    }
    for (const it of this.items) if (it.state === 'floor') targets.push(it.hitMesh)
    for (const z of this.builtRoom.zones) targets.push(z.hitMesh)
    if (this.rules.isRoomClean) targets.push(this.builtRoom.doorHitMesh)

    const hits = this.raycaster.intersectObjects(targets, false)
    if (hits.length > 0) {
      const pickBest = (): THREE.Intersection => {
        if (this.heldItemId || this.heldPoppableId) {
          const zHit = hits.find(h => h.object.userData?.kind === 'zone' && h.distance <= baseReach + 0.65)
          if (zHit) return zHit
        }
        if (this.activeTool === 'hands' || fingerAim) {
          const bHit = hits.find(h => h.object.userData?.kind === 'bubble' && h.distance <= baseReach)
          if (bHit) return bHit
        }
        if (this.activeTool === 'wipes') {
          const sHit = hits.find(h => h.object.userData?.kind === 'stain' && h.distance <= baseReach)
          if (sHit) return sHit
        }
        if (this.activeTool === 'hoover') {
          const dHit = hits.find(h => h.object.userData?.kind === 'dust' && h.distance <= baseReach + 0.85)
          if (dHit) return dHit
        }
        if (this.activeTool === 'trash') {
          const tHit = hits.find(
            h => (h.object.userData?.kind === 'trash' || h.object.userData?.kind === 'poppable') && h.distance <= baseReach,
          )
          if (tHit) return tHit
        }
        const closeBubble = hits.find(h => h.object.userData?.kind === 'bubble' && h.distance <= baseReach)
        if (closeBubble) return closeBubble
        return hits[0]
      }

      const best = pickBest()
      if (best.distance <= baseReach + 0.9) {
        const ud = best.object.userData
        if (ud?.kind) {
          switch (ud.kind) {
            case 'stain':
              this.lookTarget = {
                kind: 'stain',
                id: ud.stainId,
                point: best.point.clone(),
                uv: best.uv ? best.uv.clone() : new THREE.Vector2(0.5, 0.5),
                dist: best.distance,
              }
              break
            case 'dust':
              this.lookTarget = { kind: 'dust', id: ud.dustId, point: best.point.clone(), dist: best.distance }
              break
            case 'trash':
              this.lookTarget = { kind: 'trash', id: ud.trashId, point: best.point.clone(), dist: best.distance }
              break
            case 'fix':
              this.lookTarget = { kind: 'fix', id: ud.fixId, point: best.point.clone(), dist: best.distance }
              break
            case 'bubble':
              this.lookTarget = {
                kind: 'bubble',
                popId: ud.popId,
                bubbleIndex: ud.bubbleIndex,
                point: best.point.clone(),
                dist: best.distance,
              }
              break
            case 'poppable':
              this.lookTarget = { kind: 'poppable', popId: ud.popId, point: best.point.clone(), dist: best.distance }
              break
            case 'item':
              this.lookTarget = { kind: 'item', id: ud.itemId, point: best.point.clone(), dist: best.distance }
              break
            case 'zone':
              this.lookTarget = { kind: 'zone', id: ud.zoneId, point: best.point.clone(), dist: best.distance }
              break
            case 'door':
              this.lookTarget = { kind: 'door', point: best.point.clone(), dist: best.distance }
              break
          }
        }
      }
    }

    // Wide magnetic Head-Aim Assist zone (enlarged applied area in Cam Mode so small objects are effortless to target!)
    if (!fingerAim && (camOn || !this.lookTarget)) {
      const matchesActive = (t: LookTarget | null): boolean => {
        if (!t) return false
        if (this.heldItemId || this.heldPoppableId) return t.kind === 'zone'
        if (this.activeTool === 'wipes') return t.kind === 'stain'
        if (this.activeTool === 'hoover') return t.kind === 'dust'
        if (this.activeTool === 'trash') return t.kind === 'trash' || t.kind === 'poppable'
        return t.kind === 'bubble' || t.kind === 'item' || t.kind === 'fix' || t.kind === 'door'
      }
      if (!this.lookTarget || (camOn && !matchesActive(this.lookTarget))) {
        const assist = this.findAimAssistTarget(baseReach, camOn ? 0.24 : 0.055, camOn)
        if (assist && (!this.lookTarget || matchesActive(assist))) {
          this.lookTarget = assist
        }
      }
    }
  }

  /**
   * Screen-space magnetic cone search around the reticle.
   * Makes head-aiming in Face Cam mode super comfortable on small trash, mugs, fixes, dust piles, stains, and bubble domes.
   */
  private findAimAssistTarget(maxReach: number, ndcRadius: number, camOn: boolean): LookTarget | null {
    if (!this.builtRoom) return null
    const camPos = this.cam.camera.position
    const proj = new THREE.Vector3()
    const worldPt = new THREE.Vector3()
    const best: { score: number; target: LookTarget } = { score: Infinity, target: null as unknown as LookTarget }

    const consider = (
      pos: THREE.Vector3,
      reachLimit: number,
      radiusBoost: number,
      priorityBonus: number,
      build: (dist: number) => LookTarget,
    ) => {
      const dist = camPos.distanceTo(pos)
      if (dist > reachLimit) return
      proj.copy(pos).project(this.cam.camera)
      if (proj.z < -1 || proj.z > 1) return
      const screenDist = Math.hypot(proj.x - this.aimNdc.x, proj.y - this.aimNdc.y)
      const limit = ndcRadius + radiusBoost
      if (screenDist > limit) return
      const score = screenDist - priorityBonus + dist * 0.015
      if (score < best.score) {
        best.score = score
        best.target = build(dist)
      }
    }

    const carrying = Boolean(this.heldItemId || this.heldPoppableId)

    // 1. Drop Zones (top priority when carrying a prop or Pop-It)
    if (carrying) {
      for (const z of this.builtRoom.zones) {
        z.hitMesh.getWorldPosition(worldPt)
        consider(worldPt, maxReach + 0.85, 0.08, 0.14, dist => ({
          kind: 'zone',
          id: z.def.id,
          point: worldPt.clone(),
          dist,
        }))
      }
    }

    // 2. Washable Stains (sample center + corners so wide stains/windows lock easily!)
    for (const s of this.builtRoom.stains) {
      if (s.cleaned) continue
      const bonus = this.activeTool === 'wipes' ? 0.12 : 0
      const hw = s.def.size[0] * 0.34
      const hh = s.def.size[1] * 0.34
      const samples: readonly [number, number, number, number][] = [
        [0, 0, 0.5, 0.5],
        [-hw, -hh, 0.18, 0.18],
        [hw, -hh, 0.82, 0.18],
        [-hw, hh, 0.18, 0.82],
        [hw, hh, 0.82, 0.82],
      ]
      for (const [lx, ly, u, v] of samples) {
        worldPt.set(lx, ly, 0).applyMatrix4(s.mesh.matrixWorld)
        consider(worldPt, maxReach + 0.35, 0.06, bonus, dist => ({
          kind: 'stain',
          id: s.def.id,
          point: worldPt.clone(),
          uv: new THREE.Vector2(u, v),
          dist,
        }))
      }
    }

    // 3. Dust Piles / Cobwebs (wide nozzle cone!)
    for (const d of this.builtRoom.dusts) {
      if (d.cleaned) continue
      d.hitMesh.getWorldPosition(worldPt)
      const bonus = this.activeTool === 'hoover' ? 0.12 : 0
      consider(worldPt, maxReach + 0.95, 0.05, bonus, dist => ({
        kind: 'dust',
        id: d.def.id,
        point: worldPt.clone(),
        dist,
      }))
    }

    // 4. Trash Pieces
    for (const t of this.builtRoom.trash) {
      if (t.collected) continue
      t.hitMesh.getWorldPosition(worldPt)
      const bonus = this.activeTool === 'trash' ? 0.11 : 0
      consider(worldPt, maxReach + 0.35, 0.04, bonus, dist => ({
        kind: 'trash',
        id: t.def.id,
        point: worldPt.clone(),
        dist,
      }))
    }

    // 5. Little Room Fixes (paintings, lamps, curtains, stools)
    for (const f of this.builtRoom.fixes) {
      if (f.fixed) continue
      f.hitMesh.getWorldPosition(worldPt)
      const bonus = this.activeTool === 'hands' ? 0.09 : 0.03
      consider(worldPt, maxReach + 0.4, 0.05, bonus, dist => ({
        kind: 'fix',
        id: f.def.id,
        point: worldPt.clone(),
        dist,
      }))
    }

    // 6. Floor Props to Tidy
    if (!carrying) {
      for (const it of this.items) {
        if (it.state !== 'floor') continue
        it.hitMesh.getWorldPosition(worldPt)
        const bonus = this.activeTool === 'hands' ? 0.1 : 0
        consider(worldPt, maxReach + 0.35, 0.04, bonus, dist => ({
          kind: 'item',
          id: it.def.id,
          point: worldPt.clone(),
          dist,
        }))
      }
    }

    // 7. Poppables: ready-to-bin/shelve pads AND local-reticle bubble dome assist in Head-Aim Cam Mode
    for (const p of this.builtRoom.poppables) {
      if (p.state === 'ready') {
        p.bodyHitMesh.getWorldPosition(worldPt)
        const bonus =
          (p.def.target === 'trash' && this.activeTool === 'trash') ||
          (p.def.target !== 'trash' && this.activeTool === 'hands')
            ? 0.11
            : 0.02
        consider(worldPt, maxReach + 0.35, 0.04, bonus, dist => ({
          kind: 'poppable',
          popId: p.def.id,
          point: worldPt.clone(),
          dist,
        }))
      } else if (p.state === 'unpopped' && camOn) {
        // Only snap onto a bubble dome directly under the tight inner reticle ring (0.10 NDC) — keeps exact-bubble rule!
        const bonus = this.activeTool === 'hands' ? 0.11 : 0
        for (const c of p.cells) {
          if (c.popped) continue
          c.hitMesh.getWorldPosition(worldPt)
          const dist = camPos.distanceTo(worldPt)
          if (dist > maxReach) continue
          proj.copy(worldPt).project(this.cam.camera)
          if (proj.z < -1 || proj.z > 1) continue
          const screenDist = Math.hypot(proj.x - this.aimNdc.x, proj.y - this.aimNdc.y)
          if (screenDist > 0.105) continue
          const score = screenDist - bonus + dist * 0.015
          if (score < best.score) {
            best.score = score
            best.target = {
              kind: 'bubble',
              popId: p.def.id,
              bubbleIndex: c.index,
              point: worldPt.clone(),
              dist,
            }
          }
        }
      }
    }

    // 8. Unlocked Mansion Door
    if (this.rules.isRoomClean) {
      this.builtRoom.doorHitMesh.getWorldPosition(worldPt)
      consider(worldPt, maxReach + 1.0, 0.08, 0.05, dist => ({
        kind: 'door',
        point: worldPt.clone(),
        dist,
      }))
    }

    return best.score < Infinity ? best.target : null
  }

  private handlePrimaryPress(): void {
    this.updateLookTarget()
    const target = this.lookTarget
    if (!target) {
      if (this.activeTool === 'wipes') {
        this.viewmodel.triggerSpray()
        this.audio.play('spray')
      }
      return
    }

    if (target.kind === 'door' && this.rules.isRoomClean) {
      void this.continueToNextRoom()
      return
    }
    if (target.kind === 'fix') {
      this.performFix(target.id)
      return
    }
    if (target.kind === 'bubble') {
      if (this.activeTool === 'hands') {
        this.popBubbleById(target.popId, target.bubbleIndex)
        this.popSweepCooldown = 0.09
      } else if (this.activeTool === 'trash') {
        this.warnMustPopFirst(target.popId)
      } else {
        this.audio.play('ui')
        this.hooks.popup('Press [4] Hands (or [E]) to pop!', this.project(target.point), 'wrong')
      }
      return
    }
    if (target.kind === 'poppable') {
      const pop = this.builtRoom?.poppableById.get(target.popId)
      if (!pop) return
      if (pop.state === 'unpopped') {
        if (this.activeTool === 'hands') {
          // Strictly only pop the exact bubble dome pressed — never pop a random bubble.
          this.audio.play('ui')
          this.hooks.popup('Aim right at an unpopped bubble dome!', this.project(target.point), 'wrong')
        } else {
          this.warnMustPopFirst(pop.def.id)
        }
        return
      }
      if (pop.state === 'ready') {
        if (pop.def.target === 'trash') {
          if (this.activeTool === 'trash') {
            this.binBubbleWrap(pop.def.id)
          } else {
            this.audio.play('ui')
            this.hooks.popup('All popped! Use [3] Trash Bag (or [E]) to bin!', this.project(target.point), 'score')
          }
        } else if (this.activeTool === 'hands') {
          this.pickUpPoppable(pop.def.id)
        } else {
          this.audio.play('ui')
          this.hooks.popup(`All popped! Use [4] Hands (or [E]) for ${pop.def.targetLabel}`, this.project(target.point), 'score')
        }
        return
      }
    }
    if (this.activeTool === 'wipes') {
      this.viewmodel.triggerSpray()
      this.audio.play('spray')
      if (target.kind === 'stain') this.spraySoundCooldown = 0.55
      return
    }
    if (this.activeTool === 'trash') {
      if (target.kind === 'trash') this.bagTrashItem(target.id)
      return
    }
    if (this.activeTool === 'hands') {
      if (this.heldItemId && target.kind === 'zone') {
        this.tryPlaceHeldInZone(target.id)
      } else if (this.heldPoppableId && target.kind === 'zone') {
        this.tryPlaceHeldPoppableInZone(target.id)
      } else if (target.kind === 'item') {
        this.pickUpItem(target.id)
      }
    }
  }

  /** Smart Pinch / Forward-Poke action when Hand Cam is active (auto-equips matching tool and strictly pops ONLY the exact aimed bubble!). */
  private handleHandPinchPress(): void {
    const target = this.lookTarget
    if (!target) return
    this.audio.unlock()

    if (target.kind === 'door' && this.rules.isRoomClean) {
      void this.continueToNextRoom()
      return
    }
    if (target.kind === 'fix') {
      this.performFix(target.id)
      return
    }
    if (target.kind === 'bubble') {
      if (this.activeTool !== 'hands') this.selectTool('hands', false)
      this.popBubbleById(target.popId, target.bubbleIndex)
      this.popSweepCooldown = 0.11
      return
    }
    if (target.kind === 'poppable') {
      const pop = this.builtRoom?.poppableById.get(target.popId)
      if (!pop) return
      if (pop.state === 'unpopped') {
        // Strictly never pop a fallback bubble when pinching the border or an already-popped spot!
        this.audio.play('ui')
        this.hooks.popup('Aim fingertip right at an unpopped bubble!', this.project(target.point), 'wrong')
        return
      }
      if (pop.state === 'ready') {
        if (pop.def.target === 'trash') {
          this.selectTool('trash', false)
          this.binBubbleWrap(pop.def.id)
        } else {
          this.selectTool('hands', false)
          this.pickUpPoppable(pop.def.id)
        }
        return
      }
    }
    if (target.kind === 'trash') {
      this.selectTool('trash', false)
      this.bagTrashItem(target.id)
      return
    }
    if (this.heldItemId && target.kind === 'zone') {
      this.tryPlaceHeldInZone(target.id)
      return
    }
    if (this.heldPoppableId && target.kind === 'zone') {
      this.tryPlaceHeldPoppableInZone(target.id)
      return
    }
    if (target.kind === 'item') {
      this.selectTool('hands', false)
      this.pickUpItem(target.id)
      return
    }
    if (target.kind === 'stain') {
      if (this.activeTool !== 'wipes') this.selectTool('wipes', false)
      this.viewmodel.triggerSpray()
      this.audio.play('spray')
      return
    }
    if (target.kind === 'dust') {
      if (this.activeTool !== 'hoover') this.selectTool('hoover', false)
    }
  }

  /** Press E: quick-fix paintings/stools/lamps, pop aimed bubble, pick up/place props, or enter unlocked Mansion Door! */
  handleQuickInteract(): void {
    if (this.mode !== 'playing') return
    this.updateLookTarget()
    const target = this.lookTarget
    if (!target) return
    if (target.kind === 'door' && this.rules.isRoomClean) {
      void this.continueToNextRoom()
      return
    }
    if (target.kind === 'fix') {
      this.performFix(target.id)
      return
    }
    if (target.kind === 'bubble') {
      this.selectTool('hands', false)
      this.popBubbleById(target.popId, target.bubbleIndex)
      return
    }
    if (target.kind === 'poppable') {
      const pop = this.builtRoom?.poppableById.get(target.popId)
      if (!pop) return
      if (pop.state === 'unpopped') {
        this.selectTool('hands', false)
        this.hooks.popup('Aim right at an unpopped bubble to pop it!', this.project(target.point), 'wrong')
      } else if (pop.state === 'ready') {
        if (pop.def.target === 'trash') {
          this.selectTool('trash', false)
          this.binBubbleWrap(pop.def.id)
        } else {
          this.selectTool('hands', false)
          this.pickUpPoppable(pop.def.id)
        }
      }
      return
    }
    if (target.kind === 'trash') {
      this.selectTool('trash', false)
      this.bagTrashItem(target.id)
      return
    }
    if (target.kind === 'item') {
      this.selectTool('hands', false)
      this.pickUpItem(target.id)
      return
    }
    if (this.heldItemId && target.kind === 'zone') {
      this.tryPlaceHeldInZone(target.id)
      return
    }
    if (this.heldPoppableId && target.kind === 'zone') {
      this.tryPlaceHeldPoppableInZone(target.id)
      return
    }
    if (target.kind === 'stain') {
      this.selectTool('wipes')
      return
    }
    if (target.kind === 'dust') {
      this.selectTool('hoover')
    }
  }

  private performContinuousTools(dt: number, hand: HandFrameState): boolean {
    if (!this.builtRoom) {
      this.audio.setHooverActive(false)
      return false
    }

    const target = this.lookTarget

    // 1. Webcam Open-Palm Wave Scrubbing (Air-Clean & Hybrid modes)
    if (hand.enabled && hand.handVisible && hand.scrubbing) {
      if (target?.kind === 'stain') {
        if (this.activeTool !== 'wipes') this.selectTool('wipes', false)
        const boost = 0.75 + hand.waveIntensity * 1.1
        this.scrubStainById(target.id, target.uv.x, target.uv.y, dt * boost, target.point)
      }
      this.audio.setHooverActive(false)
      return true
    }

    // 2. Webcam Closed-Fist Cordless Hoover (Air-Clean & Hybrid modes)
    if (hand.enabled && hand.handVisible && hand.hoovering) {
      if (target?.kind === 'dust' && this.activeTool !== 'hoover') {
        this.selectTool('hoover', false)
      }
      if (this.activeTool === 'hoover') {
        this.audio.setHooverActive(true)
        if (target?.kind === 'dust') this.vacuumDustById(target.id, dt)
        return true
      }
    }

    // 3. Webcam Mouth-Open Hold OR Pinch Hold (works across Air-Clean, Finger Pop & Hybrid!)
    const mouthHold = hand.enabled && hand.faceVisible && hand.mouthOpen
    const handPinchHold = hand.enabled && hand.handVisible && hand.pinching
    const triggerActive = this.lmbHeld || mouthHold || handPinchHold
    if (!triggerActive) {
      this.audio.setHooverActive(false)
      return false
    }

    if (this.activeTool === 'wipes') {
      this.audio.setHooverActive(false)
      if (target?.kind === 'stain') {
        // When wiping hands-free with Open Mouth, sweep in a smooth circular sponge motion around the crosshair
        const wideCam = hand.enabled && (mouthHold || !this.lmbHeld)
        const u = wideCam
          ? THREE.MathUtils.clamp(target.uv.x + Math.cos(this.time * 9.2) * 0.21, 0.04, 0.96)
          : target.uv.x
        const v = wideCam
          ? THREE.MathUtils.clamp(target.uv.y + Math.sin(this.time * 9.2) * 0.19, 0.04, 0.96)
          : target.uv.y
        this.scrubStainById(target.id, u, v, dt * (wideCam ? 1.48 : 1), target.point, wideCam ? 1.75 : 1.15)
        // Enlarged applied area in Cam Mode: also splash soapy water onto any immediately adjacent stain within 1.25m
        if (wideCam) {
          for (const other of this.builtRoom.stains) {
            if (other.cleaned || other.def.id === target.id) continue
            if (other.mesh.position.distanceTo(target.point) <= 1.25) {
              this.scrubStainById(other.def.id, 0.5, 0.5, dt * 0.7, other.mesh.position, 1.65)
            }
          }
        }
        return true
      }
      return true
    }

    if (this.activeTool === 'hoover') {
      this.audio.setHooverActive(true)
      const wideCam = hand.enabled && (mouthHold || !this.lmbHeld)
      if (target?.kind === 'dust') {
        this.vacuumDustById(target.id, dt * (wideCam ? 1.45 : 1.0))
        // Enlarged vacuum cone in Cam Mode: suck up nearby dust bunnies within 1.45m of the nozzle focus!
        if (wideCam) {
          for (const d of this.builtRoom.dusts) {
            if (d.cleaned || d.def.id === target.id) continue
            if (d.group.position.distanceTo(target.point) <= 1.45) {
              this.vacuumDustById(d.def.id, dt * 1.15)
            }
          }
        }
      } else if (wideCam) {
        // Even without direct crosshair center hit, pull any dust pile inside the wide head-aim cone within reach!
        const camPos = this.cam.camera.position
        const proj = new THREE.Vector3()
        const maxR = CONFIG.player.reach + 1.5
        for (const d of this.builtRoom.dusts) {
          if (d.cleaned) continue
          if (camPos.distanceTo(d.group.position) > maxR) continue
          proj.copy(d.group.position).project(this.cam.camera)
          if (proj.z >= -1 && proj.z <= 1 && Math.hypot(proj.x, proj.y) <= 0.28) {
            this.vacuumDustById(d.def.id, dt * 1.25)
          }
        }
      }
      return true
    }

    if (this.activeTool === 'trash' && target?.kind === 'trash') {
      this.bagTrashItem(target.id)
      return true
    }

    if (this.activeTool === 'hands' && this.popSweepCooldown <= 0) {
      if (target?.kind === 'bubble') {
        this.popBubbleById(target.popId, target.bubbleIndex)
        this.popSweepCooldown = 0.1
        return true
      }
    }

    this.audio.setHooverActive(false)
    return false
  }

  scrubStainById(
    stainId: string,
    u: number,
    v: number,
    dt: number,
    hitWorld?: THREE.Vector3,
    areaScale?: number,
  ): boolean {
    const stain = this.builtRoom?.stainById.get(stainId)
    if (!stain || stain.cleaned) return false

    const camWide = this.hands.state.enabled
    const effectiveArea = areaScale ?? (camWide ? 1.75 : 1.15)
    const finishThresh = camWide ? Math.min(CONFIG.tools.stainAutoFinish, 0.78) : CONFIG.tools.stainAutoFinish
    const res = stain.scrubAt(u, v, dt, CONFIG.tools.scrubPower, effectiveArea, finishThresh)
    const worldPt = hitWorld ?? stain.mesh.position.clone()

    if (Math.random() < 0.65) this.fx.foam(worldPt, 3)
    this.audio.play('scrub')
    if (this.spraySoundCooldown <= 0) {
      this.viewmodel.triggerSpray()
      this.audio.play('spray')
      this.spraySoundCooldown = 0.9
    }

    if (res.justFinished) {
      this.onStainFinished(worldPt)
      return true
    }
    return false
  }

  private onStainFinished(at: THREE.Vector3): void {
    this.audio.play('cleanPop')
    this.fx.sparkle(at)
    const rew = this.rules.recordStainCleaned()
    const streak = rew.combo > 1 ? ` ×${rew.combo}` : ''
    this.hooks.popup(`+${rew.points} SPOTLESS!${streak}`, this.project(at), 'score')
    this.checkRoomCompletedEffects(rew.roomComplete)
  }

  vacuumDustById(dustId: string, dt: number): boolean {
    const dust = this.builtRoom?.dustById.get(dustId)
    if (!dust || dust.cleaned) return false

    const nozzle = this.viewmodel.getTipWorldPos()
    const delta = dt * 0.95 * CONFIG.tools.hooverPower
    const finished = dust.applyVacuum(delta, nozzle)

    if (Math.random() < 0.72) {
      this.fx.suction(dust.group.position, nozzle, dust.color, 3)
    }
    if (Math.random() < 0.2) this.audio.play('suck')

    if (finished) {
      this.onDustFinished(dust)
      return true
    }
    return false
  }

  private onDustFinished(dust: BuiltDust): void {
    this.audio.play('cleanPop')
    this.fx.sparkle(dust.group.position)
    const rew = this.rules.recordDustVacuumed()
    const streak = rew.combo > 1 ? ` ×${rew.combo}` : ''
    this.hooks.popup(`+${rew.points} HOOVERED!${streak}`, this.project(dust.group.position), 'score')
    this.checkRoomCompletedEffects(rew.roomComplete)
  }

  bagTrashItem(trashId: string): boolean {
    const tr = this.builtRoom?.trashById.get(trashId)
    if (!tr || tr.collected) return false
    const startWorld = tr.group.position.clone()
    const bagTip = this.viewmodel.getTipWorldPos()
    tr.collect(bagTip)
    this.viewmodel.triggerPulse(true)
    this.audio.play('trash')
    this.fx.burst(startWorld.clone().setY(0.18), '#ffd35c', 12, 3.8)

    const rew = this.rules.recordTrashBagged()
    const streak = rew.combo > 1 ? ` ×${rew.combo}` : ''
    this.hooks.popup(`+${rew.points} BAGGED!${streak}`, this.project(startWorld), 'score')
    this.checkRoomCompletedEffects(rew.roomComplete)

    // Enlarged pickup area in Cam Mode: also sweep up immediately adjacent trash within 1.0m!
    if (this.hands.state.enabled && this.builtRoom) {
      for (const extra of this.builtRoom.trash) {
        if (extra.collected || extra.def.id === trashId) continue
        if (extra.group.position.distanceTo(startWorld) <= 1.0) {
          extra.collect(bagTip)
          this.fx.burst(extra.group.position.clone().setY(0.18), '#ffd35c', 8, 3.2)
          const extraRew = this.rules.recordTrashBagged()
          this.hooks.popup(`+${extraRew.points} BAGGED!`, this.project(extra.group.position), 'score')
          this.checkRoomCompletedEffects(extraRew.roomComplete)
        }
      }
    }
    return true
  }

  performFix(fixId: string): boolean {
    const fxObj = this.builtRoom?.fixById.get(fixId)
    if (!fxObj || fxObj.fixed) return false
    fxObj.fixNow()
    this.viewmodel.triggerFixSwipe()
    this.audio.play('fix')
    this.fx.sparkle(fxObj.group.position)

    const rew = this.rules.recordFixCompleted()
    this.hooks.popup(`+${rew.points} ${fxObj.def.actionLabel.toUpperCase()}!`, this.project(fxObj.group.position), 'score')
    this.checkRoomCompletedEffects(rew.roomComplete)
    return true
  }

  private warnMustPopFirst(popId: string): void {
    const pop = this.builtRoom?.poppableById.get(popId)
    if (!pop) return
    this.audio.play('wrong')
    this.cam.addShake(0.11)
    const verb = pop.def.target === 'trash' ? 'binning' : 'shelving'
    this.hooks.popup(
      `Pop all bubbles by hand before ${verb}! (${pop.remainingBubbles} left)`,
      this.project(pop.group.position.clone().setY(0.25)),
      'wrong',
    )
  }

  /** Pop ONLY the exact targeted bubble index on a Bubble Wrap sheet or Silicone Pop-It toy. */
  popBubbleById(popId: string, bubbleIndex: number): boolean {
    const pop = this.builtRoom?.poppableById.get(popId)
    if (!pop || pop.state !== 'unpopped') return false
    const res = pop.popBubble(bubbleIndex)
    if (!res.popped) return false

    this.viewmodel.triggerPoke()
    const isWrap = pop.def.kind === 'bubble_wrap'
    this.audio.play(isWrap ? 'popWrap' : 'popSilicone')
    this.fx.burst(res.worldPos.clone().add(new THREE.Vector3(0, 0.04, 0)), isWrap ? '#b8f3ff' : '#ff90d1', 8, 2.4)

    const rew = this.rules.recordBubblePopped()
    if (res.allPoppedNow) {
      this.audio.play('popAllDone')
      this.fx.sparkle(pop.group.position.clone().setY(0.18))
      const nextHint =
        pop.def.target === 'trash'
          ? `ALL POPPED! Bag with [3] Trash Bag`
          : `ALL POPPED! Shelve on ${pop.def.targetLabel}`
      this.hooks.popup(nextHint, this.project(res.worldPos), 'teach')
      this.hooks.banner(
        pop.def.target === 'trash'
          ? `${pop.def.label} 9/9 popped! Now bin it with [3] Trash Bag (or [E])!`
          : `${pop.def.label} 9/9 popped! Pick up & put it on the ${pop.def.targetLabel}!`,
      )
    } else {
      this.hooks.popup(`POP! +${rew.points} (${pop.poppedCount}/${pop.totalBubbles})`, this.project(res.worldPos), 'score')
    }
    return true
  }

  /** Bin a fully popped Bubble Wrap sheet (rejected if any unpopped bubbles remain!). */
  binBubbleWrap(popId: string): boolean {
    const pop = this.builtRoom?.poppableById.get(popId)
    if (!pop || pop.def.target !== 'trash' || pop.state === 'done' || pop.state === 'binning') return false
    if (!pop.allPopped) {
      this.warnMustPopFirst(popId)
      return false
    }
    const startPos = pop.group.position.clone()
    pop.state = 'binning'
    pop.readyRing.visible = false
    pop.beacon.visible = false
    pop.arcStart.copy(startPos)
    pop.arcEnd.copy(this.viewmodel.getTipWorldPos())
    pop.arcT = 0
    this.viewmodel.triggerPulse(true)
    this.audio.play('trash')
    this.fx.burst(startPos.clone().setY(0.2), '#78e8ff', 16, 4.2)

    const rew = this.rules.recordPoppableFinished()
    const streak = rew.combo > 1 ? ` ×${rew.combo}` : ''
    this.hooks.popup(`+${rew.points} WRAP BINNED!${streak}`, this.project(startPos), 'score')
    this.checkRoomCompletedEffects(rew.roomComplete)
    return true
  }

  /** Pick up a fully popped Silicone Pop-It toy into first-person hands to place on the shelf! */
  pickUpPoppable(popId: string): boolean {
    const pop = this.builtRoom?.poppableById.get(popId)
    if (!pop || pop.def.target === 'trash') return false
    if (!pop.allPopped) {
      this.warnMustPopFirst(popId)
      return false
    }
    if (pop.state !== 'ready') return false
    if (this.heldItemId) this.dropHeldItem()
    if (this.heldPoppableId && this.heldPoppableId !== popId) this.dropHeldPoppable()

    this.selectTool('hands', false)
    this.heldPoppableId = pop.def.id
    pop.state = 'player_held'
    pop.readyRing.visible = false
    const worldStart = new THREE.Vector3()
    pop.group.getWorldPosition(worldStart)
    this.builtRoom!.group.remove(pop.group)
    this.viewmodel.heldPropAnchor.add(pop.group)
    this.viewmodel.heldPropAnchor.updateMatrixWorld(true)
    const localStart = this.viewmodel.heldPropAnchor.worldToLocal(worldStart)
    if (localStart.length() > 1.35) localStart.setLength(1.35)
    pop.pickupStartPos.copy(localStart)
    pop.pickupT = 0
    pop.group.position.copy(localStart)
    pop.group.rotation.set(0.32, 0, 0)
    pop.visual.position.set(0, 0, 0)
    pop.visual.scale.set(1, 1, 1)

    this.viewmodel.setHolding(true)
    this.viewmodel.triggerPulse(false)
    this.audio.play('pickup')
    return true
  }

  dropHeldPoppable(): void {
    if (!this.heldPoppableId || !this.builtRoom) return
    const pop = this.builtRoom.poppableById.get(this.heldPoppableId)
    if (pop && pop.state === 'player_held') {
      const startWorld = new THREE.Vector3()
      pop.group.getWorldPosition(startWorld)
      this.viewmodel.heldPropAnchor.remove(pop.group)
      this.builtRoom.group.add(pop.group)
      const room = this.builtRoom.def
      const dropX = THREE.MathUtils.clamp(this.cam.position.x - Math.sin(this.cam.yaw) * 0.9, -room.width * 0.44, room.width * 0.44)
      const dropZ = THREE.MathUtils.clamp(this.cam.position.z - Math.cos(this.cam.yaw) * 0.9, -room.depth * 0.44, room.depth * 0.44)
      const dropPos = new THREE.Vector3(dropX, getFloorSurfaceY(room, dropX, dropZ), dropZ)
      pop.floorPos.copy(dropPos)
      pop.group.position.copy(startWorld)
      pop.group.rotation.set(0, 0, 0)
      pop.arcStart.copy(startWorld)
      pop.arcEnd.copy(dropPos)
      pop.arcT = 0
      pop.arcStartRotY = pop.visual.rotation.y
      pop.arcTargetRotY = this.cam.yaw
      pop.arcHeight = 0.24
      pop.state = 'dropping'
    }
    this.heldPoppableId = null
    this.viewmodel.setHolding(Boolean(this.heldItemId))
  }

  tryPlaceHeldPoppableInZone(zoneId: ZoneId): boolean {
    if (!this.heldPoppableId || !this.builtRoom) return false
    const pop = this.builtRoom.poppableById.get(this.heldPoppableId)
    const zone = this.builtRoom.zoneById.get(zoneId)
    if (!pop || !zone || pop.def.target === 'trash') return false

    if (pop.def.target !== zoneId) {
      this.audio.play('wrong')
      this.cam.addShake(0.14)
      this.hooks.popup(
        `Place ${pop.def.label} on the ${pop.def.targetLabel}!`,
        { x: window.innerWidth * 0.5, y: window.innerHeight * 0.42 },
        'wrong',
      )
      return false
    }

    const startWorld = new THREE.Vector3()
    pop.group.getWorldPosition(startWorld)
    this.viewmodel.heldPropAnchor.remove(pop.group)
    this.builtRoom.group.add(pop.group)
    pop.group.position.copy(startWorld)
    pop.group.rotation.set(0, 0, 0)
    this.heldPoppableId = null
    this.viewmodel.setHolding(false)
    this.viewmodel.triggerPulse(false)

    const dest = this.animatePoppableToZone(pop, zone)
    this.audio.play('place')
    this.fx.sparkle(dest)

    const rew = this.rules.recordPoppableFinished()
    const streak = rew.combo > 1 ? ` ×${rew.combo}` : ''
    this.hooks.popup(`+${rew.points} POP-IT SHELVED!${streak}`, this.project(dest), 'score')
    this.checkRoomCompletedEffects(rew.roomComplete)
    return true
  }

  private animatePoppableToZone(pop: BuiltPoppable, zone: BuiltZone): THREE.Vector3 {
    const slotIdx = Math.min(zone.worldSlots.length - 1, zone.occupiedCount)
    zone.occupiedCount += 1
    const dest = zone.worldSlots[slotIdx].clone()
    pop.state = 'arcing'
    pop.arcStart.copy(pop.group.position)
    pop.arcEnd.copy(dest)
    pop.arcT = 0
    pop.arcStartRotY = pop.visual.rotation.y
    pop.arcTargetRotY = zone.def.rotY
    pop.arcHeight = 0.42
    pop.readyRing.visible = false
    return dest
  }

  pickUpItem(itemId: string): boolean {
    const item = this.items.find(i => i.def.id === itemId && i.state === 'floor')
    if (!item) return false
    if (this.heldItemId && this.heldItemId !== itemId) this.dropHeldItem()
    if (this.heldPoppableId) this.dropHeldPoppable()

    this.selectTool('hands', false)
    this.heldItemId = item.def.id
    item.state = 'player_held'
    item.ringMesh.visible = false

    const worldStart = new THREE.Vector3()
    item.root.getWorldPosition(worldStart)
    this.itemsGroup.remove(item.root)
    this.viewmodel.heldPropAnchor.add(item.root)
    this.viewmodel.heldPropAnchor.updateMatrixWorld(true)
    const localStart = this.viewmodel.heldPropAnchor.worldToLocal(worldStart)
    if (localStart.length() > 1.35) localStart.setLength(1.35)
    item.pickupStartPos.copy(localStart)
    item.pickupT = 0
    item.root.position.copy(localStart)
    item.root.rotation.set(0, 0, 0)
    item.visual.scale.set(1, 1, 1)

    this.viewmodel.setHolding(true)
    this.viewmodel.triggerPulse(false)
    this.audio.play('pickup')
    return true
  }

  dropHeldItem(): void {
    if (!this.heldItemId) return
    const item = this.items.find(i => i.def.id === this.heldItemId)
    if (item && item.state === 'player_held' && this.builtRoom) {
      const startWorld = new THREE.Vector3()
      item.root.getWorldPosition(startWorld)
      this.viewmodel.heldPropAnchor.remove(item.root)
      this.itemsGroup.add(item.root)
      const room = this.builtRoom.def
      const dropX = THREE.MathUtils.clamp(this.cam.position.x - Math.sin(this.cam.yaw) * 0.9, -room.width * 0.44, room.width * 0.44)
      const dropZ = THREE.MathUtils.clamp(this.cam.position.z - Math.cos(this.cam.yaw) * 0.9, -room.depth * 0.44, room.depth * 0.44)
      const dropPos = new THREE.Vector3(dropX, getFloorSurfaceY(room, dropX, dropZ), dropZ)
      item.floorPos.copy(dropPos)
      item.root.position.copy(startWorld)
      item.arcStart.copy(startWorld)
      item.arcEnd.copy(dropPos)
      item.arcT = 0
      item.arcStartRotY = item.visual.rotation.y
      item.arcTargetRotY = this.cam.yaw
      item.arcHeight = 0.24
      item.state = 'dropping'
    }
    this.heldItemId = null
    this.viewmodel.setHolding(Boolean(this.heldPoppableId))
  }

  tryPlaceHeldInZone(zoneId: ZoneId): boolean {
    if (!this.heldItemId || !this.builtRoom) return false
    const item = this.items.find(i => i.def.id === this.heldItemId)
    const zone = this.builtRoom.zoneById.get(zoneId)
    if (!item || !zone) return false

    const meta = CATEGORY_META[item.def.category]
    if (meta.zone !== zoneId) {
      this.audio.play('wrong')
      this.cam.addShake(0.14)
      this.hooks.popup(`Try the ${meta.zoneLabel}!`, { x: window.innerWidth * 0.5, y: window.innerHeight * 0.42 }, 'wrong')
      return false
    }

    const startWorld = new THREE.Vector3()
    item.root.getWorldPosition(startWorld)
    this.viewmodel.heldPropAnchor.remove(item.root)
    this.itemsGroup.add(item.root)
    item.root.position.copy(startWorld)
    this.heldItemId = null
    this.viewmodel.setHolding(false)
    this.viewmodel.triggerPulse(false)

    this.completeItemPlacement(item, zone)
    return true
  }

  private animateItemToZone(item: SceneItem, zone: BuiltZone): THREE.Vector3 {
    const slotIdx = Math.min(zone.worldSlots.length - 1, zone.occupiedCount)
    zone.occupiedCount += 1
    const dest = zone.worldSlots[slotIdx].clone()
    item.state = 'arcing'
    item.arcStart.copy(item.root.position)
    item.arcEnd.copy(dest)
    item.arcT = 0
    item.arcStartRotY = item.visual.rotation.y
    item.arcTargetRotY = zone.def.rotY
    // High rim-clearing arc for laundry baskets & recycle bins so items sail over the rim and drop straight inside!
    item.arcHeight = zone.def.id === 'basket' || zone.def.id === 'bin' ? 0.78 : 0.44
    item.assignedZoneId = zone.def.id
    item.ringMesh.visible = false
    return dest
  }

  private completeItemPlacement(item: SceneItem, zone: BuiltZone): void {
    const dest = this.animateItemToZone(item, zone)
    const res = this.rules.placeItem(item.def.category, zone.def.id)
    if (!res.ok) return

    const meta = CATEGORY_META[item.def.category]
    const popPos = this.project(dest.clone().add(new THREE.Vector3(0, 0.35, 0)))

    if (res.firstTimeCategory) {
      this.audio.play('teach')
      this.fx.burst(dest, '#5ee8de', 34, 6)
      this.hooks.popup(`+${res.points} TIDY HABIT!`, popPos, 'teach')
      this.hooks.banner(`Organized: ${meta.ruleText}`)
    } else {
      this.audio.play('place')
      this.fx.sparkle(dest)
      const streak = res.combo > 1 ? ` ×${res.combo}` : ''
      this.hooks.popup(`+${res.points}${streak}`, popPos, 'score')
    }

    this.checkRoomCompletedEffects(res.roomComplete)
  }

  private checkRoomCompletedEffects(justCompleted: boolean): void {
    if (!justCompleted && !(this.rules.isRoomClean && this.roomCompleteNotified !== this.rules.roomIndex)) return
    if (this.roomCompleteNotified === this.rules.roomIndex) return
    this.roomCompleteNotified = this.rules.roomIndex

    if (this.builtRoom) {
      this.fx.burst(this.builtRoom.doorGroup.position.clone().setY(1.4), '#ffd35c', 48, 7.5)
    }

    if (!this.rules.hasNextRoom) {
      this.mode = 'ended'
      this.audio.play('win')
      this.audio.setHooverActive(false)
      this.input.unlockPointer()
      this.hooks.end(this.rules.summary(), this.rules)
    } else {
      this.audio.play('door')
      const curRoom = ROOMS[this.rules.roomIndex]
      const nextRoom = ROOMS[this.rules.roomIndex + 1]
      this.hooks.banner(`${curRoom.name} 100% Spotless! Door to ${nextRoom.name} unlocked!`)
      this.hooks.roomCleared(this.rules.summary(), curRoom.name, nextRoom.name)
    }
  }

  // ─── Fixed Simulation Step ─────────────────────────────────────────────────

  step(dt: number): void {
    if (this.mode !== 'playing') return

    this.rules.unranked ||= tuning.unranked
    this.rules.step(dt)
    this.spraySoundCooldown = Math.max(0, this.spraySoundCooldown - dt)
    this.popSweepCooldown = Math.max(0, this.popSweepCooldown - dt)
    this.senseTimer = Math.max(0, this.senseTimer - dt)
    this.senseCooldown = Math.max(0, this.senseCooldown - dt)

    // Mouse look delta from Pointer Lock / gamepad / touch (always active!)
    const look = this.input.takeLook()
    if (Math.abs(look.x) > 1e-6 || Math.abs(look.y) > 1e-6) {
      this.cam.addLookDelta(look.x, look.y)
      this.viewmodel.addLookSway(look.x, look.y)
    }

    // Update optional Webcam Hand + Face Tracker
    const hand = this.hands.update(dt)

    // Head-rotation camera look (smooth yaw left/right & pitch up/down with neutral deadzone)
    if (hand.enabled && hand.headLookEnabled && hand.faceVisible) {
      const hy = hand.headTurnYaw * 1.95 * dt
      const hp = hand.headTurnPitch * 1.15 * dt * (this.invertY ? -1 : 1)
      if (Math.abs(hy) > 1e-5 || Math.abs(hp) > 1e-5) {
        this.cam.addLookDelta(hy, hp)
        this.viewmodel.addLookSway(hy, hp)
      }
    }

    // First-person WASD + Mouth-Open forward walking (closing mouth stops immediately!)
    // First-person WASD walking + sprint + crouch + wall/furniture collision
    this.cam.update(dt, this.input.move.x, this.input.move.y, this.input.held('sprint'), this.crouchHeld, this.reducedMotion)

    // Update center-screen OR fingertip-cursor raycast
    this.updateLookTarget()

    // Discrete Mouth-Open trigger -> Uses the active tool (exact bubble pop, grab/place, bag trash, fix, spray!)
    if (hand.enabled && hand.faceVisible && hand.justOpenedMouth) {
      this.audio.unlock()
      this.handlePrimaryPress()
    }

    // Discrete Face Eye-Wink Tool Cycling: Left Eye Wink = Prev Tool, Right Eye Wink = Next Tool!
    if (hand.enabled && hand.faceVisible && hand.justWinkedToolDelta !== 0) {
      this.audio.unlock()
      const idx = TOOLS_ORDER.indexOf(this.activeTool)
      const nextIdx = (idx + hand.justWinkedToolDelta + TOOLS_ORDER.length) % TOOLS_ORDER.length
      const nextTool = TOOLS_ORDER[nextIdx]
      this.selectTool(nextTool)
      const dirLabel = hand.justWinkedToolDelta < 0 ? 'Left Wink ←' : 'Right Wink →'
      this.hooks.banner(`${dirLabel} ${TOOL_FRIENDLY_NAME[nextTool]}!`)
    }

    // Optional Hand events (Finger Pop / Hybrid modes only: Pinch -> Exact Click/Pop)
    if (hand.enabled && hand.handVisible) {
      if (hand.justTriggeredSense) this.triggerSense()
      if (hand.justPinched) this.handleHandPinchPress()
    }

    // Continuous tools (Mouse LMB OR Open-Palm Wave Scrub / Fist Hoover / Pinched Fingertip Drag)
    const acting = this.performContinuousTools(dt, hand)
    this.viewmodel.setActing(acting)

    // Animate arcing props & interactive room fixes
    // Animate held-prop pull-into-hand, rim-clearing placement arcs, floor drops & elastic landing settle!
    for (const item of this.items) {
      if (item.state === 'player_held' && item.pickupT < 1) {
        item.pickupT = Math.min(1, item.pickupT + dt * 4.8)
        const ease = 1 - (1 - item.pickupT) ** 3
        item.root.position.lerpVectors(item.pickupStartPos, new THREE.Vector3(0, 0, 0), ease)
        item.root.position.y += Math.sin(item.pickupT * Math.PI) * 0.08
        const popScale = 1 + Math.sin(item.pickupT * Math.PI) * 0.07
        item.visual.scale.setScalar(popScale)
        if (item.pickupT >= 1) {
          item.root.position.set(0, 0, 0)
          item.visual.scale.set(1, 1, 1)
        }
      } else if (item.state === 'arcing' || item.state === 'dropping') {
        const speed = item.state === 'dropping' ? 4.4 : 2.8
        item.arcT = Math.min(1, item.arcT + dt * speed)
        const ease = 1 - (1 - item.arcT) ** 3
        item.root.position.lerpVectors(item.arcStart, item.arcEnd, ease)
        // Asymmetric rim-clearing arc: reaches apex early and drops cleanly downward into baskets/shelves
        const arcCurve = Math.sin(Math.pow(item.arcT, 0.85) * Math.PI)
        item.root.position.y += arcCurve * item.arcHeight
        item.visual.rotation.y = THREE.MathUtils.lerp(item.arcStartRotY, item.arcTargetRotY, ease)
        item.visual.rotation.x = Math.sin(item.arcT * Math.PI) * (item.state === 'arcing' ? 0.24 : 0.12)
        if (item.arcT >= 1) {
          item.root.position.copy(item.arcEnd)
          item.visual.rotation.y = item.arcTargetRotY
          item.visual.rotation.x = 0
          this.fx.puff(item.arcEnd, 0.5)
          if (item.state === 'dropping') {
            item.state = 'floor'
            item.ringMesh.visible = true
            item.settleT = 0.001
          } else {
            item.state = 'settling'
            item.settleT = 0
          }
        }
      } else if (item.state === 'settling' || (item.state === 'floor' && item.settleT > 0)) {
        item.settleT = Math.min(1, item.settleT + dt * 2.9)
        const s = item.settleT
        const sq = Math.sin(s * Math.PI * 2.5) * Math.exp(-s * 5.2) * 0.24
        const scaleY = Math.max(0.72, 1 - sq)
        const scaleXZ = 1 / Math.sqrt(scaleY)
        item.visual.scale.set(scaleXZ, scaleY, scaleXZ)
        if (item.settleT >= 1) {
          item.visual.scale.set(1, 1, 1)
          item.settleT = 0
          if (item.state === 'settling') item.state = 'tidied'
        }
      }
    }

    if (this.builtRoom) {
      const bagTip = this.viewmodel.getTipWorldPos()
      for (const tr of this.builtRoom.trash) tr.update(dt, bagTip)
      for (const f of this.builtRoom.fixes) f.update(dt)
      for (const pop of this.builtRoom.poppables) {
        const aimedBubble =
          this.lookTarget?.kind === 'bubble' && this.lookTarget.popId === pop.def.id ? this.lookTarget.bubbleIndex : null
        pop.update(dt, this.time, aimedBubble)
        if (pop.state === 'player_held' && pop.pickupT < 1) {
          pop.pickupT = Math.min(1, pop.pickupT + dt * 4.8)
          const ease = 1 - (1 - pop.pickupT) ** 3
          pop.group.position.lerpVectors(pop.pickupStartPos, new THREE.Vector3(0, 0.04, 0), ease)
          if (pop.pickupT >= 1) pop.group.position.set(0, 0.04, 0)
        } else if (pop.state === 'binning') {
          pop.arcT = Math.min(1, pop.arcT + dt * 4.4)
          const ease = 1 - (1 - pop.arcT) ** 3
          pop.group.position.lerpVectors(pop.arcStart, bagTip, ease)
          pop.group.position.y += Math.sin(pop.arcT * Math.PI) * 0.34
          pop.visual.rotation.x += dt * 11
          pop.visual.rotation.y += dt * 13
          pop.visual.scale.setScalar(Math.max(0.06, 1 - ease * 0.9))
          if (pop.arcT >= 1) {
            pop.state = 'done'
            pop.group.visible = false
          }
        } else if (pop.state === 'arcing' || pop.state === 'dropping') {
          const speed = pop.state === 'dropping' ? 4.4 : 2.9
          pop.arcT = Math.min(1, pop.arcT + dt * speed)
          const ease = 1 - (1 - pop.arcT) ** 3
          pop.group.position.lerpVectors(pop.arcStart, pop.arcEnd, ease)
          pop.group.position.y += Math.sin(Math.pow(pop.arcT, 0.85) * Math.PI) * pop.arcHeight
          pop.visual.rotation.y = THREE.MathUtils.lerp(pop.arcStartRotY, pop.arcTargetRotY, ease)
          pop.visual.rotation.x = Math.sin(pop.arcT * Math.PI) * 0.22
          if (pop.arcT >= 1) {
            pop.group.position.copy(pop.arcEnd)
            pop.visual.rotation.y = pop.arcTargetRotY
            pop.visual.rotation.x = 0
            this.fx.puff(pop.arcEnd, 0.45)
            if (pop.state === 'dropping') {
              pop.state = 'ready'
              pop.readyRing.visible = true
              pop.settleT = 0.001
            } else {
              pop.state = 'settling'
              pop.settleT = 0
            }
          }
        } else if (pop.state === 'settling' || (pop.state === 'ready' && pop.settleT > 0)) {
          pop.settleT = Math.min(1, pop.settleT + dt * 3.0)
          const s = pop.settleT
          const sq = Math.sin(s * Math.PI * 2.5) * Math.exp(-s * 5.2) * 0.22
          const scaleY = Math.max(0.75, 1 - sq)
          const scaleXZ = 1 / Math.sqrt(scaleY)
          pop.visual.scale.set(scaleXZ, scaleY, scaleXZ)
          if (pop.settleT >= 1) {
            pop.visual.scale.set(1, 1, 1)
            pop.settleT = 0
            if (pop.state === 'settling') pop.state = 'done'
          }
        }
      }
      const wantOpen = this.rules.isRoomClean ? 1 : 0
      this.doorOpenProgress += (wantOpen - this.doorOpenProgress) * Math.min(1, dt * 3.2)
      const angle = this.doorOpenProgress * 1.18
      this.builtRoom.doorLeafLeft.rotation.y = -angle
      this.builtRoom.doorLeafRight.rotation.y = angle
      this.builtRoom.doorGlowMat.opacity = 0.14 + this.doorOpenProgress * (0.76 + Math.sin(this.time * 4) * 0.1)
      this.builtRoom.chandelierLight.intensity = (this.rules.roomIndex === 2 ? 1.55 : 1.25) + this.rules.roomProgress * 0.45
    }
  }

  // ─── Render Frame ──────────────────────────────────────────────────────────

  render(_alpha: number, frameSeconds: number): void {
    this.time += frameSeconds
    if (this.mode === 'attract') {
      this.viewmodel.root.visible = false
      this.cam.updateAttract(this.time)
    } else {
      this.viewmodel.root.visible = true
      this.viewmodel.update(frameSeconds, this.cam.moveSpeed01, this.reducedMotion)
    }

    this.fx.update(frameSeconds)
    this.updateVisualHighlights()
    this.renderer.render(this.scene, this.cam.camera)
  }

  private updateVisualHighlights(): void {
    if (!this.builtRoom) return
    const senseStrength = this.senseTimer > 0 ? Math.min(1, this.senseTimer * 0.8) : 0
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5.5)

    for (const s of this.builtRoom.stains) s.setSenseGlow(senseStrength, this.time)
    for (const d of this.builtRoom.dusts) d.setSenseGlow(senseStrength, this.time)
    for (const t of this.builtRoom.trash) t.setSenseGlow(senseStrength, this.time)
    for (const f of this.builtRoom.fixes) f.setSenseGlow(senseStrength, this.time)
    for (const p of this.builtRoom.poppables) p.setSenseGlow(senseStrength, this.time)

    const heldItem = this.heldItemId ? this.items.find(i => i.def.id === this.heldItemId) : null
    const heldPop = this.heldPoppableId ? this.builtRoom.poppableById.get(this.heldPoppableId) : null
    for (const it of this.items) {
      if (it.state !== 'floor') continue
      const aimed = this.lookTarget?.kind === 'item' && this.lookTarget.id === it.def.id
      it.ringMat.opacity = aimed ? 0.85 : senseStrength > 0 ? 0.72 : 0.24 + pulse * 0.14
      it.ringMat.color.set(aimed ? '#ffffff' : this.rules.hasOrganizedCategory(it.def.category) ? '#5ee8de' : '#ffd35c')
    }

    for (const z of this.builtRoom.zones) {
      const aimed = this.lookTarget?.kind === 'zone' && this.lookTarget.id === z.def.id
      const matchesHeld =
        (heldItem ? z.def.accepts.includes(heldItem.def.category) : false) ||
        (heldPop ? heldPop.def.target === z.def.id : false)
      if ((heldItem || heldPop) && (this.rules.roomIndex === 0 || heldPop ? matchesHeld : aimed)) {
        z.ringMat.color.set('#78f5ee')
        z.ringMat.opacity = aimed ? 0.9 : 0.48 + pulse * 0.3
      } else {
        z.ringMat.color.set('#ffd666')
        z.ringMat.opacity = aimed ? 0.42 : 0.12
      }
    }
  }

  // ─── HUD Snapshot ──────────────────────────────────────────────────────────

  hudSnapshot(): HudSnapshot {
    const room = ROOMS[this.rules.roomIndex]
    const nextRoom = ROOMS[this.rules.roomIndex + 1] ?? null
    const held = this.heldItemId ? this.items.find(i => i.def.id === this.heldItemId) : null
    const heldMeta = held ? CATEGORY_META[held.def.category] : null
    const heldPop = this.heldPoppableId ? this.builtRoom?.poppableById.get(this.heldPoppableId) ?? null : null
    const effectiveHeldLabel = heldMeta?.label ?? (heldPop ? `${heldPop.def.label} → ${heldPop.def.targetLabel}` : null)

    const targetPrompt = this.buildTargetPrompt(effectiveHeldLabel)

    return {
      mode: this.mode,
      roomIndex: this.rules.roomIndex,
      totalRooms: ROOMS.length,
      roomName: room.name,
      roomSizeLabel: room.sizeLabel,
      roomBadge: room.badge,
      nextRoomName: nextRoom?.name ?? null,
      roomPercent: this.rules.roomPercent,
      counts: { ...this.rules.counts },
      score: this.rules.score,
      combo: this.rules.combo,
      comboTimer: this.rules.comboTimer,
      elapsed: this.rules.elapsedSeconds,
      activeTool: this.activeTool,
      heldLabel: effectiveHeldLabel,
      heldCategory: held?.def.category ?? null,
      targetPrompt,
      tipText: room.tip,
      senseCooldown: this.senseCooldown,
      senseActive: this.senseTimer > 0,
      pointerLocked: this.isPointerLocked,
      organizedCategories: this.rules.getOrganizedCategories(),
      doorUnlocked: this.rules.isRoomClean,
      hand: { ...this.hands.state },
    }
  }

  private buildTargetPrompt(heldLabel: string | null): TargetPrompt | null {
    const t = this.lookTarget
    if (!t || !this.builtRoom) return null
    const camOn = this.hands.state.enabled
    const fingerMode = this.hands.usesFingertipCursor

    switch (t.kind) {
      case 'stain': {
        const s = this.builtRoom.stainById.get(t.id)
        if (!s || s.cleaned) return null
        const wrong = this.activeTool !== 'wipes'
        return {
          title: s.def.label,
          action: camOn
            ? wrong
              ? 'Wink L/R to [Wipes], then Open Mouth to Scrub'
              : 'Open Mouth (or Hold Click) to Scrub Clean'
            : wrong
              ? 'Switch to [1] Wipes & Hold Click to Wash'
              : 'Hold Click to Scrub Clean',
          progress: s.progress,
          wrongTool: wrong,
          suggestedTool: 'wipes',
        }
      }
      case 'dust': {
        const d = this.builtRoom.dustById.get(t.id)
        if (!d || d.cleaned) return null
        const wrong = this.activeTool !== 'hoover'
        return {
          title: d.def.label,
          action: camOn
            ? wrong
              ? 'Wink L/R to [Hoover], then Open Mouth to Vacuum'
              : 'Open Mouth (or Hold Click) to Hoover Up'
            : wrong
              ? 'Switch to [2] Hoover & Hold Click to Vacuum'
              : 'Hold Click to Hoover Up',
          progress: d.progress,
          wrongTool: wrong,
          suggestedTool: 'hoover',
        }
      }
      case 'trash': {
        const tr = this.builtRoom.trashById.get(t.id)
        if (!tr || tr.collected) return null
        const wrong = this.activeTool !== 'trash' && !fingerMode
        return {
          title: tr.def.label,
          action: camOn
            ? wrong
              ? 'Wink L/R to [Trash Bag], then Open Mouth to Bag'
              : 'Open Mouth (or Click) to Bag Trash'
            : wrong
              ? 'Press [3] Trash Bag or [E] to Bag'
              : 'Click to Bag Trash',
          progress: null,
          wrongTool: wrong,
          suggestedTool: 'trash',
        }
      }
      case 'fix': {
        const f = this.builtRoom.fixById.get(t.id)
        if (!f || f.fixed) return null
        return {
          title: f.def.label,
          action: camOn ? `Open Mouth or Click — ${f.def.actionLabel}` : `Click or Press [E] — ${f.def.actionLabel}`,
          progress: null,
          wrongTool: false,
        }
      }
      case 'bubble':
      case 'poppable': {
        const pop = this.builtRoom.poppableById.get(t.popId)
        if (!pop || (pop.state !== 'unpopped' && pop.state !== 'ready')) return null
        if (pop.state === 'unpopped') {
          const wrong = this.activeTool !== 'hands' && !fingerMode
          const verb = pop.def.target === 'trash' ? 'binning' : 'shelving'
          const onExactBubble = t.kind === 'bubble'
          return {
            title: `${pop.def.label} (${pop.poppedCount}/${pop.totalBubbles} popped)`,
            action: wrong
              ? camOn
                ? `Wink L/R to [Hands] & Open Mouth to Pop (${pop.remainingBubbles} left)`
                : `Press [4] Hands or [E] to Pop (${pop.remainingBubbles} left before ${verb})`
              : onExactBubble
                ? camOn
                  ? 'Open Mouth or Pinch to Pop This Exact Bubble!'
                  : 'Click to Pop This Bubble!'
                : 'Aim directly at an unpopped bubble dome to pop it',
            progress: pop.poppedCount / pop.totalBubbles,
            progressLabel: `${pop.poppedCount}/${pop.totalBubbles} popped`,
            wrongTool: wrong,
            suggestedTool: 'hands',
          }
        }
        if (pop.state === 'ready') {
          if (pop.def.target === 'trash') {
            const wrong = this.activeTool !== 'trash' && !fingerMode
            return {
              title: `${pop.def.label} (All 9 Popped!)`,
              action: camOn
                ? wrong
                  ? 'Wink L/R to [Trash Bag] & Open Mouth to Bin'
                  : 'Open Mouth to Bin Popped Wrap'
                : wrong
                  ? 'Press [3] Trash Bag or [E] to Bin'
                  : 'Click to Bin Popped Bubble Wrap',
              progress: 1,
              progressLabel: '9/9 popped!',
              wrongTool: wrong,
              suggestedTool: 'trash',
            }
          }
          const wrong = this.activeTool !== 'hands' && !fingerMode
          return {
            title: `${pop.def.label} (All 9 Popped!)`,
            action: camOn
              ? wrong
                ? `Wink L/R to [Hands] & Open Mouth for ${pop.def.targetLabel}`
                : `Open Mouth to Pick Up for ${pop.def.targetLabel}`
              : wrong
                ? `Press [4] Hands or [E] to Carry to ${pop.def.targetLabel}`
                : `Click to Pick Up for ${pop.def.targetLabel}`,
            progress: 1,
            progressLabel: '9/9 popped!',
            wrongTool: wrong,
            suggestedTool: 'hands',
          }
        }
        return null
      }
      case 'item': {
        const it = this.items.find(i => i.def.id === t.id)
        if (!it || it.state !== 'floor') return null
        const m = CATEGORY_META[it.def.category]
        const wrong = this.activeTool !== 'hands' && !fingerMode
        return {
          title: `${m.label} → ${m.zoneLabel}`,
          action: camOn
            ? wrong
              ? 'Wink L/R to [Hands] & Open Mouth to Pick Up'
              : 'Open Mouth to Pick Up & Organize'
            : wrong
              ? 'Press [4] Hands or [E] to Pick Up'
              : 'Click to Pick Up & Organize',
          progress: null,
          wrongTool: wrong,
          suggestedTool: 'hands',
        }
      }
      case 'zone': {
        const z = this.builtRoom.zoneById.get(t.id)
        if (!z || !heldLabel) return null
        return {
          title: z.def.label,
          action: camOn ? `Open Mouth, Pinch or Click to Place ${heldLabel}` : `Click or [E] to Place ${heldLabel}`,
          progress: null,
          wrongTool: false,
        }
      }
      case 'door': {
        if (!this.rules.isRoomClean) return null
        const next = ROOMS[this.rules.roomIndex + 1]
        return {
          title: 'Grand Mansion Door',
          action: next ? `Click or [E] — Enter ${next.name}` : 'Mansion Spotless!',
          progress: null,
          wrongTool: false,
        }
      }
    }
  }

  // ─── Test / Smoke Inspection Helpers ───────────────────────────────────────

  getRemainingTasks() {
    if (!this.builtRoom) return { stains: [], dusts: [], trash: [], fixes: [], props: [], poppables: [] }
    return {
      stains: this.builtRoom.stains.filter(s => !s.cleaned).map(s => ({ id: s.def.id, pos: s.mesh.position.toArray() })),
      dusts: this.builtRoom.dusts.filter(d => !d.cleaned).map(d => ({ id: d.def.id, pos: d.group.position.toArray() })),
      trash: this.builtRoom.trash.filter(t => !t.collected).map(t => ({ id: t.def.id, pos: t.group.position.toArray() })),
      fixes: this.builtRoom.fixes.filter(f => !f.fixed).map(f => ({ id: f.def.id, pos: f.group.position.toArray() })),
      props: this.items
        .filter(i => i.state === 'floor' || i.state === 'player_held')
        .map(i => ({ id: i.def.id, category: i.def.category, zone: CATEGORY_META[i.def.category].zone, pos: i.root.position.toArray() })),
      poppables: this.builtRoom.poppables
        .filter(p => p.state === 'unpopped' || p.state === 'ready' || p.state === 'player_held')
        .map(p => ({
          id: p.def.id,
          kind: p.def.kind,
          target: p.def.target,
          state: p.state,
          popped: p.poppedCount,
          total: p.totalBubbles,
          pos: p.group.position.toArray(),
        })),
    }
  }

  /** Normalized 0..1 viewport coordinates of an exact bubble dome (for testing fingertip raycasting). */
  getPlacedItemsAudit() {
    return this.items
      .filter(i => i.state === 'tidied' || i.state === 'settling' || i.state === 'arcing')
      .map(i => {
        const box = new THREE.Box3().setFromObject(i.visual)
        return {
          id: i.def.id,
          category: i.def.category,
          zoneId: i.assignedZoneId,
          state: i.state,
          rootY: Number(i.root.position.y.toFixed(3)),
          visualMinY: Number(box.min.y.toFixed(3)),
          visualMaxY: Number(box.max.y.toFixed(3)),
        }
      })
  }

  getBubbleViewportPos(popId: string, bubbleIndex: number): { x: number; y: number } | null {
    const pop = this.builtRoom?.poppableById.get(popId)
    const cell = pop?.cells[bubbleIndex]
    if (!cell) return null
    this.cam.camera.updateMatrixWorld(true)
    pop.group.updateMatrixWorld(true)
    const world = new THREE.Vector3()
    cell.hitMesh.getWorldPosition(world)
    const projected = world.project(this.cam.camera)
    return { x: (projected.x + 1) * 0.5, y: (1 - projected.y) * 0.5 }
  }

  /** Position player facing a specific room target smoothly (for camera framing & smoke tests). */
  focusTarget(pos: [number, number, number], standDist = 1.6): void {
    const target = new THREE.Vector3(pos[0], pos[1], pos[2])
    const dir = new THREE.Vector3(0 - pos[0], 0, 0 - pos[2])
    if (dir.lengthSq() < 0.01) dir.set(0, 0, 1)
    dir.normalize()
    const stand = new THREE.Vector3(pos[0] + dir.x * standDist, 0, pos[2] + dir.z * standDist)
    this.cam.setPose(stand.x, stand.z, 0)
    this.cam.lookAtWorld(target)
    this.updateLookTarget()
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
