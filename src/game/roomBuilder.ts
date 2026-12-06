import * as THREE from 'three'
import { WashableStain } from './cleaningSurface'
import { BuiltPoppable } from './poppable'
import {
  CATEGORY_META,
  getFloorSurfaceY,
  type DustDef,
  type FixDef,
  type ItemCategory,
  type RoomDef,
  type TrashDef,
  type ZoneDef,
  type ZoneId,
} from './rooms'

export type BuiltZone = {
  def: ZoneDef
  group: THREE.Group
  hitMesh: THREE.Mesh
  ringMesh: THREE.Mesh
  ringMat: THREE.MeshBasicMaterial
  worldSlots: THREE.Vector3[]
  robotStandWorld: THREE.Vector3
  occupiedCount: number
}

export type BuiltDust = {
  def: DustDef
  group: THREE.Group
  hitMesh: THREE.Mesh
  pieces: { mesh: THREE.Object3D; basePos: THREE.Vector3; baseScale: number; order: number }[]
  beacon: THREE.Mesh
  progress: number
  cleaned: boolean
  color: string
  applyVacuum(delta: number, nozzleWorld?: THREE.Vector3): boolean
  setProgress(p: number): boolean
  setSenseGlow(strength: number, time: number): void
}

export type BuiltTrash = {
  def: TrashDef
  group: THREE.Group
  hitMesh: THREE.Mesh
  beacon: THREE.Mesh
  collected: boolean
  flying: boolean
  collect(targetWorld?: THREE.Vector3): void
  update(dt: number, liveTargetWorld?: THREE.Vector3): void
  setSenseGlow(strength: number, time: number): void
}

export type BuiltFix = {
  def: FixDef
  group: THREE.Group
  pivot: THREE.Group
  hitMesh: THREE.Mesh
  beacon: THREE.Mesh
  lampLight?: THREE.PointLight
  lampShadeMat?: THREE.MeshStandardMaterial
  fixed: boolean
  animT: number
  fixNow(): void
  update(dt: number): void
  setSenseGlow(strength: number, time: number): void
}

export type BuiltRoom = {
  def: RoomDef
  group: THREE.Group
  zones: BuiltZone[]
  zoneById: Map<ZoneId, BuiltZone>
  zoneByCategory: Map<ItemCategory, BuiltZone>
  stains: WashableStain[]
  stainById: Map<string, WashableStain>
  dusts: BuiltDust[]
  dustById: Map<string, BuiltDust>
  trash: BuiltTrash[]
  trashById: Map<string, BuiltTrash>
  fixes: BuiltFix[]
  fixById: Map<string, BuiltFix>
  poppables: BuiltPoppable[]
  poppableById: Map<string, BuiltPoppable>
  doorGroup: THREE.Group
  doorLeafLeft: THREE.Group
  doorLeafRight: THREE.Group
  doorGlowMat: THREE.MeshBasicMaterial
  doorHitMesh: THREE.Mesh
  chandelierLight: THREE.PointLight
  dispose(): void
}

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

function makeWoodTexture(baseHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  const base = new THREE.Color(baseHex)
  const darker = base.clone().multiplyScalar(0.86)
  ctx.fillStyle = `#${base.getHexString()}`
  ctx.fillRect(0, 0, 512, 512)
  const plankH = 64
  for (let row = 0; row < 8; row += 1) {
    const y = row * plankH
    ctx.fillStyle = row % 2 === 0 ? `#${base.getHexString()}` : `#${darker.getHexString()}`
    ctx.fillRect(0, y, 512, plankH - 2)
    ctx.fillStyle = 'rgba(32, 18, 9, 0.25)'
    ctx.fillRect(0, y + plankH - 2, 512, 2)
    const offset = (row % 2) * 128
    for (let x = offset; x < 512; x += 256) {
      ctx.fillRect(x, y, 2, plankH)
    }
    ctx.fillStyle = 'rgba(255, 240, 210, 0.06)'
    for (let g = 0; g < 5; g += 1) {
      ctx.fillRect(0, y + 8 + g * 11, 512, 2)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

function makeRugTexture(mainHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = mainHex
  ctx.fillRect(0, 0, 512, 512)
  ctx.strokeStyle = '#e4be73'
  ctx.lineWidth = 20
  ctx.strokeRect(24, 24, 464, 464)
  ctx.lineWidth = 6
  ctx.strokeRect(52, 52, 408, 408)
  ctx.fillStyle = 'rgba(255, 244, 214, 0.14)'
  ctx.beginPath()
  ctx.moveTo(256, 118)
  ctx.lineTo(394, 256)
  ctx.lineTo(256, 394)
  ctx.lineTo(118, 256)
  ctx.closePath()
  ctx.fill()
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeWindowSkyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const ctx = c.getContext('2d')!
  // Crisp sunlit daytime sky gradient so wiping away dark window grime reveals a bright view!
  const sky = ctx.createLinearGradient(0, 0, 0, 256)
  sky.addColorStop(0, '#62b4ea')
  sky.addColorStop(0.56, '#b8e3ff')
  sky.addColorStop(0.84, '#fff1cf')
  sky.addColorStop(1, '#c8e3ab')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 256, 256)

  // Warm morning sun glow
  const sun = ctx.createRadialGradient(204, 48, 6, 204, 48, 74)
  sun.addColorStop(0, 'rgba(255, 252, 224, 0.96)')
  sun.addColorStop(0.45, 'rgba(255, 240, 185, 0.48)')
  sun.addColorStop(1, 'rgba(255, 240, 185, 0)')
  ctx.fillStyle = sun
  ctx.fillRect(0, 0, 256, 256)

  // Fluffy white clouds
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)'
  for (const [cx, cy, rx, ry] of [
    [68, 76, 38, 16],
    [94, 70, 26, 15],
    [168, 114, 34, 14],
    [194, 110, 24, 12],
  ]) {
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  // Distant manor garden hedges near bottom sill
  ctx.fillStyle = '#6da669'
  ctx.beginPath()
  ctx.moveTo(0, 256)
  ctx.lineTo(0, 212)
  ctx.quadraticCurveTo(64, 188, 128, 206)
  ctx.quadraticCurveTo(192, 222, 256, 198)
  ctx.lineTo(256, 256)
  ctx.closePath()
  ctx.fill()

  // Subtle diagonal glass shine reflection streaks
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)'
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.moveTo(26, 226)
  ctx.lineTo(148, 26)
  ctx.moveTo(64, 232)
  ctx.lineTo(176, 48)
  ctx.stroke()

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function stdMat(color: string, roughness = 0.78, metalness = 0.06): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness })
}

export function buildRoom(def: RoomDef): BuiltRoom {
  const group = new THREE.Group()
  const disposables: Array<{ dispose(): void }> = []
  const track = <T extends { dispose(): void }>(x: T): T => {
    disposables.push(x)
    return x
  }

  const w = def.width
  const d = def.depth
  const h = def.wallHeight
  const halfW = w / 2
  const halfD = d / 2

  // ─── Hardwood Floor & Woven Center Rug ───────────────────────────────────
  const woodTex = track(makeWoodTexture(def.floorColor))
  woodTex.repeat.set(Math.max(2, Math.round(w / 2.2)), Math.max(2, Math.round(d / 2.2)))
  const floorMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.74, metalness: 0.04 }))
  const floor = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.4, 0.24, d + 0.4)), floorMat)
  floor.position.set(0, -0.12, 0)
  floor.receiveShadow = true
  group.add(floor)

  const rugTex = track(makeRugTexture(def.rugColor))
  const rugMat = track(new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92, metalness: 0 }))
  const rug = new THREE.Mesh(track(new THREE.BoxGeometry(def.rugSize[0], 0.02, def.rugSize[1])), rugMat)
  rug.position.set(0, 0.01, 0.15)
  rug.receiveShadow = true
  group.add(rug)

  // ─── Full 4 Enclosed First-Person Mansion Walls + Ceiling + Chandelier ──
  const wallUpperMat = track(stdMat(def.wallColor, 0.86, 0.02))
  const wallLowerMat = track(stdMat(def.trimColor, 0.76, 0.06))
  const creamTrimMat = track(stdMat('#ece0ca', 0.72, 0.06))
  const ceilingMat = track(stdMat('#f6efe2', 0.9, 0.0))
  const wallT = 0.22
  const wainscotH = 1.05

  const addWall = (len: number, posX: number, posZ: number, rotY: number) => {
    const wg = new THREE.Group()
    wg.position.set(posX, 0, posZ)
    wg.rotation.y = rotY

    const lower = new THREE.Mesh(track(new THREE.BoxGeometry(len, wainscotH, wallT)), wallLowerMat)
    lower.position.y = wainscotH / 2
    lower.receiveShadow = true
    wg.add(lower)

    const upperH = h - wainscotH
    const upper = new THREE.Mesh(track(new THREE.BoxGeometry(len, upperH, wallT)), wallUpperMat)
    upper.position.y = wainscotH + upperH / 2
    upper.receiveShadow = true
    wg.add(upper)

    // Chair rail, baseboard, and ceiling crown molding
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(len + 0.04, 0.08, wallT + 0.06)), creamTrimMat)
    rail.position.y = wainscotH
    const crown = new THREE.Mesh(track(new THREE.BoxGeometry(len + 0.06, 0.14, wallT + 0.1)), creamTrimMat)
    crown.position.y = h - 0.07
    const base = new THREE.Mesh(track(new THREE.BoxGeometry(len + 0.04, 0.14, wallT + 0.05)), creamTrimMat)
    base.position.y = 0.07
    wg.add(rail, crown, base)

    group.add(wg)
  }

  addWall(w + wallT * 2, 0, -halfD - wallT / 2, 0) // North
  addWall(w + wallT * 2, 0, halfD + wallT / 2, Math.PI) // South
  addWall(d + wallT, -halfW - wallT / 2, 0, Math.PI / 2) // West
  addWall(d + wallT, halfW + wallT / 2, 0, -Math.PI / 2) // East

  // Ceiling slab + recessed coffer beams + glowing brass chandelier
  const ceiling = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.4, 0.2, d + 0.4)), ceilingMat)
  ceiling.position.set(0, h + 0.1, 0)
  group.add(ceiling)

  const beamMat = track(stdMat('#7c5639', 0.78, 0.06))
  const beamCount = def.index === 0 ? 2 : def.index === 1 ? 3 : 4
  for (let i = 1; i <= beamCount; i++) {
    const bx = -halfW + (w / (beamCount + 1)) * i
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.14, d)), beamMat)
    beam.position.set(bx, h - 0.06, 0)
    group.add(beam)
  }

  // Brass chandelier hanging in room center
  const brassMat = track(stdMat('#e0b557', 0.36, 0.56))
  const bulbMat = track(
    new THREE.MeshStandardMaterial({ color: '#fff4d4', emissive: '#ffcf70', emissiveIntensity: 0.7, roughness: 0.3 }),
  )
  const chand = new THREE.Group()
  chand.position.set(0, h, 0)
  const rod = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 0.65, 8)), brassMat)
  rod.position.y = -0.325
  const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.45, 0.032, 8, 22)), brassMat)
  ring.rotation.x = Math.PI / 2
  ring.position.y = -0.66
  chand.add(rod, ring)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const bulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.065, 10, 8)), bulbMat)
    bulb.position.set(Math.cos(a) * 0.45, -0.58, Math.sin(a) * 0.45)
    chand.add(bulb)
  }
  group.add(chand)

  const chandelierLight = new THREE.PointLight('#ffebd0', def.index === 2 ? 1.7 : 1.35, Math.max(w, d) * 1.45, 1.3)
  chandelierLight.position.set(0, h - 0.78, 0)
  group.add(chandelierLight)

  // ─── Sunlit Mansion Windows behind every 'window' stain ──────────────────
  const windowSkyTex = track(makeWindowSkyTexture())
  const addWindow = (pos: readonly [number, number, number], orientation: string, width: number, height: number) => {
    const wg = new THREE.Group()
    wg.position.set(pos[0], pos[1], pos[2])
    if (orientation === 'west') {
      wg.position.x = -halfW + 0.02
      wg.rotation.y = Math.PI / 2
    } else if (orientation === 'east') {
      wg.position.x = halfW - 0.02
      wg.rotation.y = -Math.PI / 2
    } else if (orientation === 'north') {
      wg.position.z = -halfD + 0.02
    } else {
      wg.position.z = halfD - 0.02
      wg.rotation.y = Math.PI
    }
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(width + 0.24, height + 0.24, 0.09)), creamTrimMat)
    const skyGlass = new THREE.Mesh(
      track(new THREE.PlaneGeometry(width, height)),
      track(new THREE.MeshBasicMaterial({ map: windowSkyTex })),
    )
    skyGlass.position.z = 0.048
    const mullV = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, height, 0.024)), creamTrimMat)
    mullV.position.z = 0.078
    const mullH = new THREE.Mesh(track(new THREE.BoxGeometry(width, 0.055, 0.024)), creamTrimMat)
    mullH.position.z = 0.078
    // Drapes framing each window
    const drapeMat = track(stdMat(def.rugColor, 0.9, 0))
    const drapeL = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, height + 0.4, 0.14)), drapeMat)
    drapeL.position.set(-width * 0.5 - 0.16, 0, 0.06)
    const drapeR = drapeL.clone()
    drapeR.position.x = width * 0.5 + 0.16
    wg.add(frame, skyGlass, mullV, mullH, drapeL, drapeR)
    group.add(wg)
  }

  for (const s of def.stains) {
    if (s.style === 'window') {
      addWindow(s.pos, s.orientation, s.size[0], s.size[1])
    }
  }
  // Always include a sunlit secondary window in Room 1 on the west wall so light feels cozy
  if (def.index === 0) {
    addWindow([-halfW, 1.82, 1.5], 'west', 1.45, 1.35)
  }

  // Extra cozy fireplace mantel on the south wall in Medium & Grand rooms
  if (def.index >= 1) {
    const fp = new THREE.Group()
    fp.position.set(def.index === 1 ? -0.4 : 1.2, 0, halfD - 0.22)
    fp.rotation.y = Math.PI
    const stone = track(stdMat('#c8bfb2', 0.88, 0.02))
    const hearth = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 0.14, 0.56)), stone)
    hearth.position.y = 0.07
    const surroundL = new THREE.Mesh(track(new THREE.BoxGeometry(0.38, 1.25, 0.42)), stone)
    surroundL.position.set(-0.78, 0.72, 0)
    const surroundR = surroundL.clone()
    surroundR.position.x = 0.78
    const mantel = new THREE.Mesh(track(new THREE.BoxGeometry(2.25, 0.18, 0.54)), wallLowerMat)
    mantel.position.set(0, 1.38, 0.04)
    const firebox = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 1.12, 0.3)), track(stdMat('#2a2422', 0.95, 0)))
    firebox.position.set(0, 0.64, -0.05)
    fp.add(hearth, surroundL, surroundR, mantel, firebox)
    group.add(fp)
  }

  // Grand classical columns in Room 3
  if (def.index >= 2) {
    const colMat = track(stdMat('#efe5d6', 0.7, 0.05))
    for (const [cx, cz] of [
      [-halfW + 0.4, -halfD + 0.4],
      [halfW - 0.4, -halfD + 0.4],
      [-halfW + 0.4, halfD - 0.4],
      [halfW - 0.4, halfD - 0.4],
    ]) {
      const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.26, h - 0.1, 14)), colMat)
      col.position.set(cx, h * 0.5, cz)
      col.castShadow = true
      group.add(col)
    }
  }

  // ─── Grand Double Mansion Door (East Wall — Unlocks at 100% Clean!) ─────
  const doorGroup = new THREE.Group()
  doorGroup.position.set(def.doorPos[0], def.doorPos[1], def.doorPos[2])
  doorGroup.rotation.y = -Math.PI / 2

  const doorFrameMat = track(stdMat('#5b3824', 0.66, 0.08))
  const doorWoodMat = track(stdMat('#7d4d30', 0.68, 0.08))

  const frameL = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 2.55, 0.22)), doorFrameMat)
  frameL.position.set(-0.98, 1.275, 0)
  const frameR = frameL.clone()
  frameR.position.x = 0.98
  const frameTop = new THREE.Mesh(track(new THREE.BoxGeometry(2.18, 0.24, 0.26)), doorFrameMat)
  frameTop.position.set(0, 2.58, 0.02)
  doorGroup.add(frameL, frameR, frameTop)

  const doorGlowMat = track(new THREE.MeshBasicMaterial({ color: '#ffd978', transparent: true, opacity: 0.14 }))
  const doorPortal = new THREE.Mesh(track(new THREE.PlaneGeometry(1.78, 2.42)), doorGlowMat)
  doorPortal.position.set(0, 1.21, -0.02)
  doorGroup.add(doorPortal)

  const makeDoorLeaf = (side: -1 | 1) => {
    const pivot = new THREE.Group()
    pivot.position.set(side * 0.88, 0, 0.04)
    const leaf = new THREE.Mesh(track(new THREE.BoxGeometry(0.86, 2.42, 0.09)), doorWoodMat)
    leaf.position.set(-side * 0.43, 1.21, 0)
    leaf.castShadow = true
    pivot.add(leaf)
    const panelMat = track(stdMat('#673c24', 0.72, 0.08))
    const pTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.86, 0.12)), panelMat)
    pTop.position.set(-side * 0.43, 1.72, 0)
    const pBot = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.76, 0.12)), panelMat)
    pBot.position.set(-side * 0.43, 0.68, 0)
    const knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 10, 10)), brassMat)
    knob.position.set(-side * 0.76, 1.12, 0.08)
    pivot.add(pTop, pBot, knob)
    return pivot
  }

  const doorLeafLeft = makeDoorLeaf(-1)
  const doorLeafRight = makeDoorLeaf(1)
  doorGroup.add(doorLeafLeft, doorLeafRight)

  const doorHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.1, 2.6, 0.8)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  )
  doorHitMesh.position.set(0, 1.3, 0.25)
  doorHitMesh.userData = { kind: 'door' }
  doorGroup.add(doorHitMesh)
  group.add(doorGroup)

  // ─── Furniture Drop Zones ────────────────────────────────────────────────
  const zones: BuiltZone[] = []
  const zoneById = new Map<ZoneId, BuiltZone>()
  const zoneByCategory = new Map<ItemCategory, BuiltZone>()

  for (const zDef of def.zones) {
    const built = buildZoneFurniture(zDef, track)
    group.add(built.group)
    zones.push(built)
    zoneById.set(zDef.id, built)
    for (const cat of zDef.accepts) zoneByCategory.set(cat, built)
  }

  // ─── Washable Dirt / Coffee / Mud / Window Stains ────────────────────────
  const stains: WashableStain[] = []
  const stainById = new Map<string, WashableStain>()
  for (const sDef of def.stains) {
    const stain = new WashableStain(sDef)
    // Seat every window stain cleanly in front of skyGlass (+0.078 off the wall) and behind the front mullions!
    if (sDef.style === 'window') {
      if (sDef.orientation === 'north') stain.mesh.position.z = -halfD + 0.078
      else if (sDef.orientation === 'south') stain.mesh.position.z = halfD - 0.078
      else if (sDef.orientation === 'west') stain.mesh.position.x = -halfW + 0.078
      else if (sDef.orientation === 'east') stain.mesh.position.x = halfW - 0.078
    }
    group.add(stain.mesh)
    stains.push(stain)
    stainById.set(sDef.id, stain)
  }

  // ─── Hooverable Dust / Crumbs / Cobwebs / Shards / Soil ──────────────────
  const dusts: BuiltDust[] = []
  const dustById = new Map<string, BuiltDust>()
  for (const dDef of def.dusts) {
    const dust = buildDustCluster(dDef, track)
    group.add(dust.group)
    dusts.push(dust)
    dustById.set(dDef.id, dust)
  }

  // ─── Scattered Trash Pieces ──────────────────────────────────────────────
  const trash: BuiltTrash[] = []
  const trashById = new Map<string, BuiltTrash>()
  for (const tDef of def.trash) {
    const tr = buildTrashProp(tDef, getFloorSurfaceY(def, tDef.pos[0], tDef.pos[2]), track)
    group.add(tr.group)
    trash.push(tr)
    trashById.set(tDef.id, tr)
  }

  // ─── Interactive Little Room Fixes (Crooked Art, Tipped Stools, Lamps) ───
  const fixes: BuiltFix[] = []
  const fixById = new Map<string, BuiltFix>()
  for (const fDef of def.fixes) {
    const fx = buildFixProp(fDef, track)
    group.add(fx.group)
    fixes.push(fx)
    fixById.set(fDef.id, fx)
  }

  // ─── Interactive Bubble Wrap & Rainbow Silicone Pop-It Toys ──────────────
  const poppables: BuiltPoppable[] = []
  const poppableById = new Map<string, BuiltPoppable>()
  for (const pDef of def.poppables) {
    const pop = new BuiltPoppable(pDef, getFloorSurfaceY(def, pDef.pos[0], pDef.pos[2]))
    group.add(pop.group)
    poppables.push(pop)
    poppableById.set(pDef.id, pop)
  }

  return {
    def,
    group,
    zones,
    zoneById,
    zoneByCategory,
    stains,
    stainById,
    dusts,
    dustById,
    trash,
    trashById,
    fixes,
    fixById,
    poppables,
    poppableById,
    doorGroup,
    doorLeafLeft,
    doorLeafRight,
    doorGlowMat,
    doorHitMesh,
    chandelierLight,
    dispose() {
      for (const s of stains) s.dispose()
      for (const item of disposables) item.dispose()
    },
  }
}

// ============================================================================
// FURNITURE DROP ZONES
// ============================================================================
function buildZoneFurniture(def: ZoneDef, track: <T extends { dispose(): void }>(x: T) => T): BuiltZone {
  const g = new THREE.Group()
  g.position.set(def.pos[0], def.pos[1], def.pos[2])
  g.rotation.y = def.rotY

  const woodDark = track(stdMat('#6b442a', 0.74, 0.06))
  const woodWarm = track(stdMat('#9c683d', 0.72, 0.06))
  const brass = track(stdMat('#dfb559', 0.38, 0.52))
  const cream = track(stdMat('#f2e6d0', 0.82, 0.02))
  const accentHex = CATEGORY_META[def.accepts[0]].color
  const accent = track(stdMat(accentHex, 0.78, 0.06))

  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
    return m
  }

  const [hitW, hitH, hitD] = def.size

  switch (def.id) {
    case 'bookshelf': {
      box(1.75, 2.2, 0.08, woodDark, 0, 1.1, -0.24)
      box(0.1, 2.2, 0.56, woodDark, -0.82, 1.1, 0)
      box(0.1, 2.2, 0.56, woodDark, 0.82, 1.1, 0)
      box(1.86, 0.12, 0.64, woodDark, 0, 2.22, 0.02)
      for (const sy of [0.34, 0.9, 1.48]) box(1.6, 0.07, 0.52, woodWarm, 0, sy, 0)
      const decoCols = ['#8c3c3c', '#3d6378', '#52734d', '#b88b3d', '#6e4e7a']
      for (let i = 0; i < 5; i++) {
        box(0.1, 0.36, 0.24, track(stdMat(decoCols[i], 0.82, 0.04)), -0.6 + i * 0.12, 0.54, -0.04)
        box(0.1, 0.34, 0.24, track(stdMat(decoCols[(i + 2) % 5], 0.82, 0.04)), 0.18 + i * 0.11, 1.68, -0.04)
      }
      break
    }
    case 'desk': {
      box(1.82, 0.1, 0.88, woodWarm, 0, 0.82, 0)
      for (const lx of [-0.8, 0.8]) {
        for (const lz of [-0.34, 0.34]) box(0.1, 0.8, 0.1, woodDark, lx, 0.4, lz)
      }
      // Drawer front + serving tray for mugs + warm desk lamp
      box(0.56, 0.24, 0.06, woodDark, -0.45, 0.65, 0.39)
      box(0.14, 0.04, 0.06, brass, -0.45, 0.65, 0.44)
      box(1.04, 0.03, 0.52, cream, -0.1, 0.885, 0.04)
      const lampBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 12)), brass)
      lampBase.position.set(0.66, 0.895, -0.22)
      const lampStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 8)), brass)
      lampStem.position.set(0.66, 1.08, -0.22)
      const lampShade = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.18, 0.18, 12)),
        track(new THREE.MeshStandardMaterial({ color: '#f7d88b', emissive: '#ffbe55', emissiveIntensity: 0.38, roughness: 0.6 })),
      )
      lampShade.position.set(0.66, 1.28, -0.22)
      g.add(lampBase, lampStem, lampShade)
      break
    }
    case 'bin': {
      const outer = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.36, 0.29, 0.62, 18, 1, true)),
        track(new THREE.MeshStandardMaterial({ color: '#5c493e', roughness: 0.72, metalness: 0.2, side: THREE.DoubleSide })),
      )
      outer.position.y = 0.31
      outer.castShadow = true
      const bottom = new THREE.Mesh(track(new THREE.CylinderGeometry(0.29, 0.29, 0.04, 16)), woodDark)
      bottom.position.y = 0.02
      const innerPad = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.305, 0.285, 0.1, 16)),
        track(stdMat('#cfc4b0', 0.92, 0)),
      )
      innerPad.position.y = 0.09
      innerPad.receiveShadow = true
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.36, 0.028, 8, 22)), brass)
      rim.rotation.x = Math.PI / 2
      rim.position.y = 0.62
      g.add(outer, bottom, innerPad, rim)
      break
    }
    case 'basket': {
      const wicker = track(stdMat('#c89c68', 0.88, 0.02))
      const linenMat = track(
        new THREE.MeshStandardMaterial({ color: '#e6dac4', roughness: 0.94, metalness: 0, side: THREE.DoubleSide }),
      )
      const body = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.42, 0.34, 0.66, 18, 1, true)),
        track(new THREE.MeshStandardMaterial({ color: '#c89c68', roughness: 0.9, side: THREE.DoubleSide })),
      )
      body.position.y = 0.33
      body.castShadow = true
      const floorDisc = new THREE.Mesh(track(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 16)), wicker)
      floorDisc.position.y = 0.025
      // Cozy interior cloth liner + folded linen base cushion (top at y = 0.20) so placed laundry rests solidly inside!
      const innerLiner = new THREE.Mesh(track(new THREE.CylinderGeometry(0.395, 0.322, 0.6, 18, 1, true)), linenMat)
      innerLiner.position.y = 0.34
      const linenBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.345, 0.32, 0.15, 18)), linenMat)
      linenBase.position.y = 0.125
      linenBase.receiveShadow = true
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.42, 0.045, 8, 22)), track(stdMat('#b0824e', 0.86, 0.02)))
      rim.rotation.x = Math.PI / 2
      rim.position.y = 0.66
      g.add(body, floorDisc, innerLiner, linenBase, rim)
      break
    }
    case 'shoerack': {
      box(1.58, 0.06, 0.56, woodWarm, 0, 0.32, 0)
      box(1.58, 0.06, 0.56, woodWarm, 0, 0.66, 0)
      for (const lx of [-0.72, 0.72]) {
        for (const lz of [-0.22, 0.22]) box(0.07, 0.7, 0.07, woodDark, lx, 0.35, lz)
      }
      box(1.7, 0.02, 0.7, track(stdMat('#7a6550', 0.94, 0)), 0, 0.01, 0.04)
      break
    }
    case 'sofa': {
      const velvet = track(stdMat('#355c5a', 0.88, 0.02))
      box(2.5, 0.42, 0.98, velvet, 0, 0.36, 0)
      box(2.5, 0.72, 0.26, velvet, 0, 0.74, -0.36)
      box(0.26, 0.62, 1.0, velvet, -1.24, 0.5, 0)
      box(0.26, 0.62, 1.0, velvet, 1.24, 0.5, 0)
      for (const lx of [-1.1, 1.1]) {
        for (const lz of [-0.38, 0.38]) box(0.1, 0.16, 0.1, woodDark, lx, 0.08, lz)
      }
      break
    }
    case 'plantstand': {
      box(1.12, 0.08, 0.78, woodWarm, 0, 0.82, 0)
      box(0.96, 0.06, 0.64, woodWarm, 0, 0.36, 0)
      for (const lx of [-0.48, 0.48]) {
        for (const lz of [-0.31, 0.31]) box(0.07, 0.82, 0.07, woodDark, lx, 0.41, lz)
      }
      break
    }
    case 'credenza': {
      box(1.96, 0.76, 0.68, woodDark, 0, 0.52, 0)
      box(2.04, 0.08, 0.76, woodWarm, 0, 0.92, 0)
      box(1.66, 0.02, 0.48, cream, 0, 0.97, 0)
      box(0.16, 0.04, 0.06, brass, -0.46, 0.56, 0.36)
      box(0.16, 0.04, 0.06, brass, 0.46, 0.56, 0.36)
      break
    }
  }

  const badge = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.03, 0.12)), accent)
  badge.position.set(0, 0.02, hitD * 0.5 + 0.06)
  g.add(badge)

  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: '#ffd666',
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  const ringR = Math.max(hitW, hitD) * 0.55
  const ringMesh = new THREE.Mesh(track(new THREE.RingGeometry(ringR * 0.78, ringR * 0.92, 32)), ringMat)
  ringMesh.rotation.x = -Math.PI / 2
  ringMesh.position.y = 0.03
  g.add(ringMesh)

  const hitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(hitW + 0.2, hitH + 0.2, hitD + 0.2)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  )
  hitMesh.position.set(0, hitH * 0.5, 0)
  hitMesh.userData = { kind: 'zone', zoneId: def.id }
  g.add(hitMesh)

  const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), def.rotY)
  const basePos = new THREE.Vector3(def.pos[0], def.pos[1], def.pos[2])
  const worldSlots = def.slots.map(s => new THREE.Vector3(s[0], s[1], s[2]).applyQuaternion(quat).add(basePos))
  const robotStandWorld = new THREE.Vector3(def.standOffset[0], 0, def.standOffset[1]).add(basePos)

  return {
    def,
    group: g,
    hitMesh,
    ringMesh,
    ringMat,
    worldSlots,
    robotStandWorld,
    occupiedCount: 0,
  }
}

// ============================================================================
// HOOVERABLE DUST / CRUMBS / COBWEBS / SHARDS / SOIL / ASH
// ============================================================================
function buildDustCluster(def: DustDef, track: <T extends { dispose(): void }>(x: T) => T): BuiltDust {
  const g = new THREE.Group()
  g.position.set(def.pos[0], def.pos[1], def.pos[2])
  const rng = mulberry32(def.seed)

  const styleColors: Record<DustDef['style'], string> = {
    crumbs: '#c9975b',
    dust: '#b9b4aa',
    cobweb: '#e6e8ec',
    shards: '#b6e2ea',
    ash: '#5c5855',
    soil: '#5e4028',
  }
  const color = styleColors[def.style]
  const pieces: BuiltDust['pieces'] = []

  if (def.style === 'cobweb') {
    const webMat = track(
      new THREE.MeshBasicMaterial({ color: '#eef2f7', transparent: true, opacity: 0.72, side: THREE.DoubleSide }),
    )
    // Crisscrossing cobweb strands + translucent web sheet tucked into the room corner!
    for (let i = 0; i < 12; i++) {
      const len = def.radius * (0.65 + rng() * 0.65)
      const strand = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.008, len, 5)), webMat)
      const px = (rng() - 0.5) * def.radius * 0.7
      const py = (rng() - 0.5) * def.radius * 0.6
      const pz = (rng() - 0.5) * def.radius * 0.7
      strand.position.set(px, py, pz)
      strand.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI)
      g.add(strand)
      pieces.push({ mesh: strand, basePos: strand.position.clone(), baseScale: 1, order: i / 12 })
    }
    const veil = new THREE.Mesh(
      track(new THREE.CircleGeometry(def.radius * 0.68, 7)),
      track(new THREE.MeshBasicMaterial({ color: '#e6ebf2', transparent: true, opacity: 0.42, side: THREE.DoubleSide })),
    )
    veil.rotation.set(0.45, Math.PI / 4, 0.2)
    g.add(veil)
    pieces.push({ mesh: veil, basePos: veil.position.clone(), baseScale: 1, order: 0.9 })
  } else {
    const mat = track(
      new THREE.MeshStandardMaterial({
        color,
        roughness: def.style === 'shards' ? 0.32 : 0.92,
        metalness: def.style === 'shards' ? 0.2 : 0.02,
      }),
    )
    const count = 16
    for (let i = 0; i < count; i++) {
      const geo =
        def.style === 'dust'
          ? track(new THREE.DodecahedronGeometry(0.08 + rng() * 0.07, 0))
          : def.style === 'shards'
            ? track(new THREE.TetrahedronGeometry(0.055 + rng() * 0.05, 0))
            : track(new THREE.IcosahedronGeometry(0.045 + rng() * 0.045, 0))
      const m = new THREE.Mesh(geo, mat)
      const ang = rng() * Math.PI * 2
      const r = Math.sqrt(rng()) * def.radius * 0.78
      const scaleY = def.style === 'dust' ? 0.72 : 0.45
      m.scale.set(1, scaleY, 1)
      m.position.set(Math.cos(ang) * r, 0.03 + rng() * 0.03, Math.sin(ang) * r)
      m.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI)
      m.castShadow = true
      g.add(m)
      pieces.push({ mesh: m, basePos: m.position.clone(), baseScale: 1, order: i / count })
    }
  }

  const beacon = new THREE.Mesh(
    track(new THREE.RingGeometry(def.radius * 0.5, def.radius * 0.64, 24)),
    track(new THREE.MeshBasicMaterial({ color: '#70f2ff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })),
  )
  if (def.style !== 'cobweb') {
    beacon.rotation.x = -Math.PI / 2
    beacon.position.y = 0.04
  }
  g.add(beacon)

  const hitMesh = new THREE.Mesh(
    track(new THREE.SphereGeometry(def.radius * 0.92, 10, 8)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  )
  hitMesh.position.y = def.style === 'cobweb' ? 0 : 0.22
  hitMesh.userData = { kind: 'dust', dustId: def.id }
  g.add(hitMesh)

  const dust: BuiltDust = {
    def,
    group: g,
    hitMesh,
    pieces,
    beacon,
    progress: 0,
    cleaned: false,
    color,
    applyVacuum(delta: number, nozzleWorld?: THREE.Vector3): boolean {
      if (this.cleaned) return false
      this.progress = Math.min(1, this.progress + delta)
      const localNozzle = nozzleWorld ? g.worldToLocal(nozzleWorld.clone()) : new THREE.Vector3(0, 0.7, 0)

      for (const p of this.pieces) {
        // Pieces progressively detach, spin rapidly & spiral helically straight into the hoover nozzle!
        const localT = THREE.MathUtils.clamp((this.progress - p.order * 0.55) / 0.45, 0, 1)
        if (localT >= 1) {
          p.mesh.visible = false
        } else if (localT > 0) {
          p.mesh.visible = true
          const easeIn = localT * localT
          const swirlAngle = localT * 10.5 + p.order * Math.PI * 2
          const swirlRadius = Math.sin(localT * Math.PI) * 0.24
          p.mesh.position.lerpVectors(p.basePos, localNozzle, easeIn)
          p.mesh.position.x += Math.cos(swirlAngle) * swirlRadius
          p.mesh.position.z += Math.sin(swirlAngle) * swirlRadius
          p.mesh.position.y += Math.sin(localT * Math.PI) * 0.16
          p.mesh.rotation.x += delta * 18
          p.mesh.rotation.y += delta * 24
          const stretch = 1 + Math.sin(localT * Math.PI) * 0.35
          const shrink = Math.max(0.05, p.baseScale * (1 - localT * 0.88))
          p.mesh.scale.set(shrink, shrink * stretch, shrink)
        }
      }
      if (this.progress >= 0.999) {
        this.cleaned = true
        this.group.visible = false
        return true
      }
      return false
    },
    setProgress(p: number): boolean {
      if (this.cleaned) return false
      const target = Math.max(this.progress, Math.min(1, p))
      const delta = target - this.progress
      if (delta <= 0 && target < 1) return false
      return this.applyVacuum(Math.max(delta, target >= 1 ? 1 : 0))
    },
    setSenseGlow(strength: number, time: number): void {
      const mat = this.beacon.material as THREE.MeshBasicMaterial
      if (this.cleaned || strength <= 0.01) {
        mat.opacity = 0
        return
      }
      mat.opacity = strength * (0.55 + Math.sin(time * 7.5) * 0.25)
      this.beacon.scale.setScalar(1 + Math.sin(time * 5) * 0.14)
    },
  }
  return dust
}

// ============================================================================
// SCATTERED TRASH LITTER
// ============================================================================
function buildTrashProp(def: TrashDef, floorY: number, track: <T extends { dispose(): void }>(x: T) => T): BuiltTrash {
  const g = new THREE.Group()
  g.position.set(def.pos[0], floorY, def.pos[2])
  g.rotation.y = def.rotY

  if (def.style === 'paper') {
    const ball = new THREE.Mesh(
      track(new THREE.DodecahedronGeometry(0.13, 0)),
      track(stdMat('#e9e2d2', 0.92, 0)),
    )
    ball.scale.set(1.1, 0.78, 0.95)
    ball.position.y = 0.1
    ball.castShadow = true
    g.add(ball)
  } else if (def.style === 'can') {
    const can = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.06, 0.06, 0.17, 12)),
      track(stdMat('#c94e45', 0.45, 0.45)),
    )
    can.rotation.z = Math.PI / 2 - 0.15
    can.position.y = 0.065
    can.castShadow = true
    g.add(can)
  } else if (def.style === 'box') {
    const box = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.36, 0.09, 0.34)),
      track(stdMat('#c8a273', 0.88, 0.02)),
    )
    box.position.y = 0.045
    box.castShadow = true
    const lid = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.36, 0.025, 0.34)),
      track(stdMat('#d6b285', 0.88, 0.02)),
    )
    lid.position.set(0, 0.14, -0.14)
    lid.rotation.x = -0.38
    g.add(box, lid)
  } else if (def.style === 'cup') {
    const cup = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.065, 0.045, 0.17, 12)),
      track(stdMat('#f2ece0', 0.82, 0)),
    )
    cup.rotation.z = Math.PI / 2 - 0.12
    cup.position.y = 0.065
    const sleeve = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.062, 0.056, 0.06, 12)),
      track(stdMat('#a0734a', 0.88, 0)),
    )
    sleeve.rotation.z = Math.PI / 2 - 0.12
    sleeve.position.y = 0.065
    g.add(cup, sleeve)
  } else {
    // Foil snack wrapper
    const wrap = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.22, 0.035, 0.14)),
      track(stdMat('#e5923e', 0.48, 0.35)),
    )
    wrap.position.y = 0.025
    wrap.rotation.z = 0.12
    g.add(wrap)
  }

  const beacon = new THREE.Mesh(
    track(new THREE.RingGeometry(0.24, 0.33, 20)),
    track(new THREE.MeshBasicMaterial({ color: '#ff9b5e', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })),
  )
  beacon.rotation.x = -Math.PI / 2
  beacon.position.y = 0.035
  g.add(beacon)

  const hitMesh = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.32, 8, 8)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  )
  hitMesh.position.y = 0.14
  hitMesh.userData = { kind: 'trash', trashId: def.id }
  g.add(hitMesh)

  const flyStart = new THREE.Vector3()
  const flyEnd = new THREE.Vector3()
  let flyT = 0

  return {
    def,
    group: g,
    hitMesh,
    beacon,
    collected: false,
    flying: false,
    collect(targetWorld?: THREE.Vector3) {
      if (this.collected) return
      this.collected = true
      this.beacon.visible = false
      if (targetWorld) {
        this.flying = true
        flyT = 0
        flyStart.copy(this.group.position)
        flyEnd.copy(targetWorld)
      } else {
        this.flying = false
        this.group.visible = false
      }
    },
    update(dt: number, liveTargetWorld?: THREE.Vector3) {
      if (!this.flying) return
      if (liveTargetWorld) flyEnd.copy(liveTargetWorld)
      flyT = Math.min(1, flyT + dt * 4.5)
      const ease = 1 - Math.pow(1 - flyT, 3)
      this.group.position.lerpVectors(flyStart, flyEnd, ease)
      this.group.position.y += Math.sin(flyT * Math.PI) * 0.36
      this.group.rotation.x += dt * 11
      this.group.rotation.y += dt * 14
      this.group.scale.setScalar(Math.max(0.06, 1 - ease * 0.88))
      if (flyT >= 1) {
        this.flying = false
        this.group.visible = false
      }
    },
    setSenseGlow(strength: number, time: number) {
      const mat = this.beacon.material as THREE.MeshBasicMaterial
      if (this.collected || strength <= 0.01) {
        mat.opacity = 0
        return
      }
      mat.opacity = strength * (0.6 + Math.sin(time * 8) * 0.25)
    },
  }
}

// ============================================================================
// LITTLE TACTILE ROOM FIXES (Crooked Paintings, Tipped Stools, Unlit Lamps)
// ============================================================================
function buildFixProp(def: FixDef, track: <T extends { dispose(): void }>(x: T) => T): BuiltFix {
  const g = new THREE.Group()
  g.position.set(def.pos[0], def.pos[1], def.pos[2])
  g.rotation.y = def.rotY

  const pivot = new THREE.Group()
  g.add(pivot)

  let lampLight: THREE.PointLight | undefined
  let lampShadeMat: THREE.MeshStandardMaterial | undefined
  let hitGeo: THREE.BufferGeometry = track(new THREE.BoxGeometry(1.1, 1.0, 0.4))
  let hitY = 0

  if (def.kind === 'painting') {
    const frameMat = track(stdMat('#c89c4d', 0.45, 0.46))
    const artMat = track(stdMat(def.color ?? '#4b7380', 0.84, 0.02))
    const skyMat = track(stdMat('#e5c99b', 0.85, 0.02))
    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.86, 0.07)), frameMat)
    frame.castShadow = true
    const art = new THREE.Mesh(track(new THREE.PlaneGeometry(0.98, 0.68)), artMat)
    art.position.z = 0.042
    const horizon = new THREE.Mesh(track(new THREE.PlaneGeometry(0.98, 0.3)), skyMat)
    horizon.position.set(0, 0.19, 0.046)
    pivot.add(frame, art, horizon)
    // Start visibly crooked!
    pivot.rotation.z = 0.27
    hitGeo = track(new THREE.BoxGeometry(1.3, 1.0, 0.35))
  } else if (def.kind === 'stool') {
    const wood = track(stdMat('#7a5032', 0.74, 0.06))
    const cushion = track(stdMat('#a84d45', 0.88, 0.02))
    const seat = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.28, 0.1, 14)), cushion)
    seat.position.y = 0.48
    seat.castShadow = true
    pivot.add(seat)
    for (const [lx, lz] of [
      [-0.17, -0.17],
      [0.17, -0.17],
      [-0.17, 0.17],
      [0.17, 0.17],
    ]) {
      const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.025, 0.46, 8)), wood)
      leg.position.set(lx, 0.23, lz)
      leg.castShadow = true
      pivot.add(leg)
    }
    // Start knocked sideways on the floor!
    pivot.position.y = 0.28
    pivot.rotation.z = Math.PI / 2 - 0.08
    hitGeo = track(new THREE.BoxGeometry(0.85, 0.75, 0.85))
    hitY = 0.35
  } else {
    // Tall standing floor lamp — starts switched OFF!
    const brass = track(stdMat('#cfa54e', 0.42, 0.5))
    const base = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.26, 0.06, 14)), brass)
    base.position.y = 0.03
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.036, 1.55, 10)), brass)
    pole.position.y = 0.8
    pole.castShadow = true
    lampShadeMat = track(
      new THREE.MeshStandardMaterial({
        color: '#bfb7a6',
        emissive: '#ffb84d',
        emissiveIntensity: 0,
        roughness: 0.78,
      }),
    )
    const shade = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.3, 0.36, 14, 1, true)), lampShadeMat)
    shade.position.y = 1.62
    shade.material.side = THREE.DoubleSide
    pivot.add(base, pole, shade)
    lampLight = new THREE.PointLight('#ffcf86', 0, 7.5, 1.6)
    lampLight.position.set(0, 1.58, 0)
    pivot.add(lampLight)
    hitGeo = track(new THREE.BoxGeometry(0.75, 1.9, 0.75))
    hitY = 0.95
  }

  const beacon = new THREE.Mesh(
    track(new THREE.RingGeometry(0.32, 0.42, 24)),
    track(new THREE.MeshBasicMaterial({ color: '#9cf587', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })),
  )
  if (def.kind !== 'painting') {
    beacon.rotation.x = -Math.PI / 2
    beacon.position.y = 0.05
  } else {
    beacon.position.z = 0.1
  }
  g.add(beacon)

  const hitMesh = new THREE.Mesh(hitGeo, track(new THREE.MeshBasicMaterial({ visible: false })))
  hitMesh.position.y = hitY
  hitMesh.userData = { kind: 'fix', fixId: def.id }
  g.add(hitMesh)

  return {
    def,
    group: g,
    pivot,
    hitMesh,
    beacon,
    lampLight,
    lampShadeMat,
    fixed: false,
    animT: 0,
    fixNow() {
      if (this.fixed) return
      this.fixed = true
      if (this.lampShadeMat) {
        this.lampShadeMat.color.set('#fff1c9')
      }
    },
    update(dt: number) {
      if (!this.fixed) return
      if (this.animT < 1) {
        this.animT = Math.min(1, this.animT + dt * 2.4)
        const t = this.animT
        const ease = 1 - Math.pow(1 - t, 3)
        if (this.def.kind === 'painting') {
          // Crisp hand-straighten with a natural damped pendulum settle!
          const dampedSwing = Math.cos(t * Math.PI * 3.5) * Math.exp(-t * 4.2) * 0.27
          this.pivot.rotation.z = t >= 1 ? 0 : dampedSwing
          this.pivot.position.y = Math.sin(Math.min(1, t * 2.8) * Math.PI) * 0.035
        } else if (this.def.kind === 'stool') {
          // Hop upright in the first 60%, then elastic landing squash-and-stretch settle!
          if (t < 0.62) {
            const u = t / 0.62
            const ue = 1 - Math.pow(1 - u, 3)
            this.pivot.rotation.z = THREE.MathUtils.lerp(Math.PI / 2 - 0.08, 0, ue)
            this.pivot.position.y = THREE.MathUtils.lerp(0.28, 0, ue) + Math.sin(u * Math.PI) * 0.24
            this.pivot.scale.set(1, 1, 1)
          } else {
            const s = (t - 0.62) / 0.38
            this.pivot.rotation.z = 0
            this.pivot.position.y = 0
            const sq = Math.sin(s * Math.PI * 2.2) * Math.exp(-s * 4.5) * 0.16
            this.pivot.scale.set(1 + sq * 0.7, 1 - sq, 1 + sq * 0.7)
          }
        } else {
          // Standing lamp warm glow ramp + gentle shade tug wobble
          if (this.lampLight) this.lampLight.intensity = 1.65 * ease
          if (this.lampShadeMat) this.lampShadeMat.emissiveIntensity = 0.65 * ease
          const wob = Math.sin(t * Math.PI * 4) * Math.exp(-t * 4.5) * 0.07
          this.pivot.rotation.z = t >= 1 ? 0 : wob
        }
        if (this.animT >= 1) {
          this.pivot.rotation.z = 0
          this.pivot.position.y = 0
          this.pivot.scale.set(1, 1, 1)
          if (this.lampLight) this.lampLight.intensity = 1.65
          if (this.lampShadeMat) this.lampShadeMat.emissiveIntensity = 0.65
        }
      }
    },
    setSenseGlow(strength: number, time: number) {
      const mat = this.beacon.material as THREE.MeshBasicMaterial
      if (this.fixed || strength <= 0.01) {
        mat.opacity = 0
        return
      }
      mat.opacity = strength * (0.62 + Math.sin(time * 7.5) * 0.25)
    },
  }
}
