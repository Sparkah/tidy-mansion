import * as THREE from 'three'
import type { RoomDef, ZoneDef } from './rooms'
import { CATEGORIES } from './rooms'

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

export type BuiltRoom = {
  def: RoomDef
  group: THREE.Group
  zones: BuiltZone[]
  zoneById: Map<string, BuiltZone>
  zoneByCategory: Map<string, BuiltZone>
  doorGroup: THREE.Group
  doorLeafLeft: THREE.Group
  doorLeafRight: THREE.Group
  doorGlowMat: THREE.MeshBasicMaterial
  doorHitMesh: THREE.Mesh
  dispose(): void
}

function makeWoodTexture(baseHex: string, plankHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = baseHex
  ctx.fillRect(0, 0, 512, 512)
  const plankH = 64
  for (let row = 0; row < 8; row += 1) {
    const y = row * plankH
    ctx.fillStyle = row % 2 === 0 ? baseHex : plankHex
    ctx.fillRect(0, y, 512, plankH - 2)
    ctx.fillStyle = 'rgba(35, 20, 10, 0.24)'
    ctx.fillRect(0, y + plankH - 2, 512, 2)
    const offset = (row % 2) * 128
    for (let x = offset; x < 512; x += 256) {
      ctx.fillRect(x, y, 2, plankH)
    }
    ctx.fillStyle = 'rgba(255, 235, 205, 0.06)'
    for (let g = 0; g < 5; g += 1) {
      ctx.fillRect(0, y + 8 + g * 11, 512, 2)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3, 3)
  return tex
}

function makeRugTexture(mainHex: string, borderHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')!
  ctx.fillStyle = mainHex
  ctx.fillRect(0, 0, 512, 512)
  ctx.strokeStyle = borderHex
  ctx.lineWidth = 22
  ctx.strokeRect(24, 24, 464, 464)
  ctx.lineWidth = 6
  ctx.strokeRect(50, 50, 412, 412)
  // Subtle diamond medallion
  ctx.fillStyle = 'rgba(255, 244, 214, 0.14)'
  ctx.beginPath()
  ctx.moveTo(256, 120)
  ctx.lineTo(392, 256)
  ctx.lineTo(256, 392)
  ctx.lineTo(120, 256)
  ctx.closePath()
  ctx.fill()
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

  // ─── Floor slab + wood planks ────────────────────────────────────────────
  const woodTex = track(makeWoodTexture(def.palette.floorBase, def.palette.floorPlank))
  woodTex.repeat.set(Math.max(2, Math.round(w / 2.2)), Math.max(2, Math.round(d / 2.2)))
  const floorMat = track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.74, metalness: 0.04 }))
  const floorGeo = track(new THREE.BoxGeometry(w + 0.4, 0.36, d + 0.4))
  const floor = new THREE.Mesh(floorGeo, floorMat)
  floor.position.set(0, -0.18, 0)
  floor.receiveShadow = true
  group.add(floor)

  // Floor trim plinth beneath the diorama
  const plinthMat = track(stdMat('#3b2920', 0.85, 0.05))
  const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.65, 0.22, d + 0.65)), plinthMat)
  plinth.position.set(0, -0.45, 0)
  group.add(plinth)

  // Center woven rug
  const rugTex = track(makeRugTexture(def.palette.rugMain, def.palette.rugBorder))
  const rugMat = track(new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.92, metalness: 0.0 }))
  const rugW = Math.min(w * 0.56, 7.6)
  const rugD = Math.min(d * 0.52, 5.4)
  const rug = new THREE.Mesh(track(new THREE.BoxGeometry(rugW, 0.024, rugD)), rugMat)
  rug.position.set(0, 0.012, 0.35)
  rug.receiveShadow = true
  group.add(rug)

  // ─── Back & Left cutaway mansion walls with wainscoting ──────────────────
  const wallUpperMat = track(stdMat(def.palette.wallUpper, 0.86, 0.02))
  const wallLowerMat = track(stdMat(def.palette.wallLower, 0.76, 0.05))
  const trimMat = track(stdMat(def.palette.trim, 0.68, 0.1))
  const wallT = 0.24
  const wainscotH = 1.25

  const addWall = (len: number, posX: number, posZ: number, rotY: number) => {
    const wg = new THREE.Group()
    wg.position.set(posX, 0, posZ)
    wg.rotation.y = rotY

    const lower = new THREE.Mesh(track(new THREE.BoxGeometry(len, wainscotH, wallT)), wallLowerMat)
    lower.position.y = wainscotH / 2
    lower.receiveShadow = true
    lower.castShadow = true
    wg.add(lower)

    const upperH = h - wainscotH
    const upper = new THREE.Mesh(track(new THREE.BoxGeometry(len, upperH, wallT)), wallUpperMat)
    upper.position.y = wainscotH + upperH / 2
    upper.receiveShadow = true
    upper.castShadow = true
    wg.add(upper)

    // Chair rail & crown molding & baseboard
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(len + 0.06, 0.09, wallT + 0.08)), trimMat)
    rail.position.y = wainscotH
    wg.add(rail)

    const crown = new THREE.Mesh(track(new THREE.BoxGeometry(len + 0.08, 0.14, wallT + 0.12)), trimMat)
    crown.position.y = h - 0.07
    wg.add(crown)

    const base = new THREE.Mesh(track(new THREE.BoxGeometry(len + 0.06, 0.16, wallT + 0.06)), trimMat)
    base.position.y = 0.08
    wg.add(base)

    group.add(wg)
  }

  // Back wall (-Z) and Left wall (-X) + low decorative front/right floor lip
  addWall(w + wallT * 2, 0, -halfD - wallT / 2, 0)
  addWall(d + wallT, -halfW - wallT / 2, 0, Math.PI / 2)

  // Low cutaway lip on right (+X) and front (+Z) so room feels bounded without blocking camera
  const lipMat = track(stdMat(def.palette.wallLower, 0.8, 0.05))
  const rightLip = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.24, d + 0.2)), lipMat)
  rightLip.position.set(halfW + 0.08, 0.12, 0)
  rightLip.receiveShadow = true
  group.add(rightLip)

  const frontLip = new THREE.Mesh(track(new THREE.BoxGeometry(w + 0.32, 0.2, 0.16)), lipMat)
  frontLip.position.set(0, 0.1, halfD + 0.08)
  frontLip.receiveShadow = true
  group.add(frontLip)

  // ─── Sunlit Mansion Window on the Left Wall ──────────────────────────────
  const winGroup = new THREE.Group()
  winGroup.position.set(-halfW + 0.02, 2.25, -d * 0.12)
  winGroup.rotation.y = Math.PI / 2
  const winFrame = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 1.55, 0.12)), trimMat)
  winGroup.add(winFrame)
  const winGlassMat = track(
    new THREE.MeshBasicMaterial({ color: '#fff3d1', transparent: true, opacity: 0.92 }),
  )
  const winGlass = new THREE.Mesh(track(new THREE.PlaneGeometry(1.64, 1.3)), winGlassMat)
  winGlass.position.z = 0.07
  winGroup.add(winGlass)
  // Mullion bars
  const barV = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 1.32, 0.06)), trimMat)
  barV.position.z = 0.08
  winGroup.add(barV)
  const barH = new THREE.Mesh(track(new THREE.BoxGeometry(1.66, 0.06, 0.06)), trimMat)
  barH.position.z = 0.08
  winGroup.add(barH)
  group.add(winGroup)

  // Extra grand architectural accents in larger rooms
  if (def.index >= 1) {
    // Framed warm mansion landscape painting on back wall
    const frameMat = track(stdMat('#c89c4d', 0.45, 0.45))
    const artMat = track(stdMat('#5d8a82', 0.82, 0.02))
    for (const px of [-w * 0.25, w * 0.25]) {
      const pic = new THREE.Group()
      pic.position.set(px, 2.38, -halfD + 0.04)
      pic.add(new THREE.Mesh(track(new THREE.BoxGeometry(1.35, 0.95, 0.07)), frameMat))
      const canvasMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(1.15, 0.76)), artMat)
      canvasMesh.position.z = 0.045
      pic.add(canvasMesh)
      group.add(pic)
    }
  }
  if (def.index >= 2) {
    // Grand Hall classical pilasters along back wall
    const pillarMat = track(stdMat('#efe5d5', 0.68, 0.06))
    for (const cx of [-halfW + 0.5, -2.1, 2.1, halfW - 0.5]) {
      const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.2, 0.24, h - 0.2, 12)), pillarMat)
      col.position.set(cx, (h - 0.2) / 2, -halfD + 0.2)
      col.castShadow = true
      col.receiveShadow = true
      group.add(col)
    }
  }

  // ─── Grand Mansion Door (Unlocks & Swings Open when Room is Tidy!) ───────
  const doorGroup = new THREE.Group()
  doorGroup.position.set(def.doorX, 0, -halfD + 0.04)
  const doorFrameMat = track(stdMat('#5c3924', 0.65, 0.1))
  const doorWoodMat = track(stdMat('#7c4c2f', 0.68, 0.08))
  const brassMat = track(stdMat('#e2b857', 0.36, 0.58))

  // Architrave surround
  const frameL = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 2.55, 0.22)), doorFrameMat)
  frameL.position.set(-0.98, 1.275, 0)
  const frameR = frameL.clone()
  frameR.position.x = 0.98
  const frameTop = new THREE.Mesh(track(new THREE.BoxGeometry(2.18, 0.24, 0.26)), doorFrameMat)
  frameTop.position.set(0, 2.58, 0.02)
  doorGroup.add(frameL, frameR, frameTop)

  // Glowing golden portal backing behind doors (becomes bright when unlocked)
  const doorGlowMat = track(
    new THREE.MeshBasicMaterial({ color: '#ffd978', transparent: true, opacity: 0.12 }),
  )
  const doorPortal = new THREE.Mesh(track(new THREE.PlaneGeometry(1.78, 2.42)), doorGlowMat)
  doorPortal.position.set(0, 1.21, -0.02)
  doorGroup.add(doorPortal)

  // Double door leaves hinged at left & right
  const makeDoorLeaf = (side: -1 | 1) => {
    const pivot = new THREE.Group()
    pivot.position.set(side * 0.88, 0, 0.04)
    const leaf = new THREE.Mesh(track(new THREE.BoxGeometry(0.86, 2.42, 0.09)), doorWoodMat)
    leaf.position.set(-side * 0.43, 1.21, 0)
    leaf.castShadow = true
    leaf.receiveShadow = true
    pivot.add(leaf)
    // Raised molding panels
    const panelMat = track(stdMat('#683d24', 0.72, 0.08))
    const pTop = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.88, 0.12)), panelMat)
    pTop.position.set(-side * 0.43, 1.72, 0)
    const pBot = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.78, 0.12)), panelMat)
    pBot.position.set(-side * 0.43, 0.68, 0)
    pivot.add(pTop, pBot)
    // Brass handle
    const knob = new THREE.Mesh(track(new THREE.SphereGeometry(0.06, 10, 10)), brassMat)
    knob.position.set(-side * 0.76, 1.12, 0.08)
    pivot.add(knob)
    return pivot
  }

  const doorLeafLeft = makeDoorLeaf(-1)
  const doorLeafRight = makeDoorLeaf(1)
  doorGroup.add(doorLeafLeft, doorLeafRight)

  // Invisible click hitbox for clicking the unlocked Mansion Door
  const doorHitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.1, 2.6, 0.7)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  )
  doorHitMesh.position.set(0, 1.3, 0.25)
  doorHitMesh.userData = { kind: 'door' }
  doorGroup.add(doorHitMesh)
  group.add(doorGroup)

  // ─── Furniture Drop Zones ────────────────────────────────────────────────
  const zones: BuiltZone[] = []
  const zoneById = new Map<string, BuiltZone>()
  const zoneByCategory = new Map<string, BuiltZone>()

  for (const zDef of def.zones) {
    const built = buildZoneFurniture(zDef, track)
    group.add(built.group)
    zones.push(built)
    zoneById.set(zDef.id, built)
    zoneByCategory.set(zDef.category, built)
  }

  return {
    def,
    group,
    zones,
    zoneById,
    zoneByCategory,
    doorGroup,
    doorLeafLeft,
    doorLeafRight,
    doorGlowMat,
    doorHitMesh,
    dispose() {
      for (const item of disposables) item.dispose()
    },
  }
}

function buildZoneFurniture(
  def: ZoneDef,
  track: <T extends { dispose(): void }>(x: T) => T,
): BuiltZone {
  const g = new THREE.Group()
  g.position.set(def.pos[0], def.pos[1], def.pos[2])
  g.rotation.y = def.rotY

  const woodDark = track(stdMat('#6b442a', 0.74, 0.06))
  const woodWarm = track(stdMat('#9c683d', 0.72, 0.06))
  const brass = track(stdMat('#dfb559', 0.38, 0.52))
  const cream = track(stdMat('#f2e6d0', 0.82, 0.02))
  const accent = track(stdMat(CATEGORIES[def.category].accentHex, 0.78, 0.06))

  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
    return m
  }

  let hitW = 1.6
  let hitH = 1.4
  let hitD = 1.0

  switch (def.style) {
    case 'bookshelf': {
      hitW = 1.65
      hitH = 2.25
      hitD = 0.72
      box(1.52, 2.15, 0.08, woodDark, 0, 1.075, -0.24)
      box(0.1, 2.15, 0.56, woodDark, -0.71, 1.075, 0)
      box(0.1, 2.15, 0.56, woodDark, 0.71, 1.075, 0)
      box(1.62, 0.12, 0.64, woodDark, 0, 2.16, 0.02)
      // Shelves
      for (const sy of [0.32, 0.88, 1.46]) {
        box(1.38, 0.07, 0.52, woodWarm, 0, sy, 0)
      }
      // Decorative background books on bottom shelf so it reads immediately as a bookshelf
      const decoColors = ['#8c3c3c', '#3d6378', '#52734d', '#b88b3d']
      for (let i = 0; i < 4; i += 1) {
        box(0.1, 0.34, 0.24, track(stdMat(decoColors[i], 0.82, 0.04)), -0.5 + i * 0.12, 0.52, -0.05)
      }
      break
    }
    case 'desk': {
      hitW = 1.85
      hitH = 1.25
      hitD = 1.0
      box(1.68, 0.1, 0.88, woodWarm, 0, 0.76, 0)
      for (const lx of [-0.74, 0.74]) {
        for (const lz of [-0.34, 0.34]) {
          box(0.1, 0.74, 0.1, woodDark, lx, 0.37, lz)
        }
      }
      // Serving tray / coaster mat on desktop for mugs
      box(0.92, 0.03, 0.52, cream, -0.1, 0.825, 0.06)
      box(0.96, 0.05, 0.04, brass, -0.1, 0.835, 0.31)
      box(0.96, 0.05, 0.04, brass, -0.1, 0.835, -0.19)
      // Little warm banker's lamp on right corner
      const lampBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.11, 0.13, 0.05, 12)), brass)
      lampBase.position.set(0.62, 0.835, -0.22)
      const lampStem = new THREE.Mesh(track(new THREE.CylinderGeometry(0.025, 0.025, 0.34, 8)), brass)
      lampStem.position.set(0.62, 1.01, -0.22)
      const lampShade = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.18, 0.18, 12)),
        track(new THREE.MeshStandardMaterial({ color: '#f7d88b', emissive: '#ffbe55', emissiveIntensity: 0.35, roughness: 0.6 })),
      )
      lampShade.position.set(0.62, 1.2, -0.22)
      g.add(lampBase, lampStem, lampShade)
      break
    }
    case 'wastebin': {
      hitW = 0.85
      hitH = 0.9
      hitD = 0.85
      const outer = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.32, 0.25, 0.56, 16, 1, true)),
        track(new THREE.MeshStandardMaterial({ color: '#5c493e', roughness: 0.72, metalness: 0.2, side: THREE.DoubleSide })),
      )
      outer.position.y = 0.28
      outer.castShadow = true
      outer.receiveShadow = true
      const bottom = new THREE.Mesh(track(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 16)), woodDark)
      bottom.position.y = 0.02
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.32, 0.028, 8, 20)), brass)
      rim.rotation.x = Math.PI / 2
      rim.position.y = 0.56
      g.add(outer, bottom, rim)
      break
    }
    case 'laundry_basket': {
      hitW = 1.05
      hitH = 0.95
      hitD = 1.05
      const wicker = track(stdMat('#c89c68', 0.88, 0.02))
      const body = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.42, 0.34, 0.64, 18, 1, true)),
        track(new THREE.MeshStandardMaterial({ color: '#c89c68', roughness: 0.9, side: THREE.DoubleSide })),
      )
      body.position.y = 0.32
      body.castShadow = true
      body.receiveShadow = true
      const floorDisc = new THREE.Mesh(track(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 16)), wicker)
      floorDisc.position.y = 0.025
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.42, 0.045, 8, 22)), track(stdMat('#b0824e', 0.86, 0.02)))
      rim.rotation.x = Math.PI / 2
      rim.position.y = 0.64
      g.add(body, floorDisc, rim)
      break
    }
    case 'shoe_rack': {
      hitW = 1.65
      hitH = 0.9
      hitD = 0.82
      box(1.48, 0.06, 0.56, woodWarm, 0, 0.28, 0)
      box(1.48, 0.06, 0.56, woodWarm, 0, 0.62, 0)
      for (const lx of [-0.68, 0.68]) {
        for (const lz of [-0.22, 0.22]) {
          box(0.07, 0.68, 0.07, woodDark, lx, 0.34, lz)
        }
      }
      // Entry mat beneath rack
      box(1.62, 0.02, 0.72, track(stdMat('#7a6550', 0.94, 0)), 0, 0.01, 0.04)
      break
    }
    case 'sofa': {
      hitW = 2.45
      hitH = 1.25
      hitD = 1.2
      const velvet = track(stdMat('#355c5a', 0.88, 0.02))
      box(2.15, 0.38, 0.92, velvet, 0, 0.34, 0) // seat
      box(2.15, 0.68, 0.24, velvet, 0, 0.72, -0.34) // backrest
      box(0.24, 0.58, 0.94, velvet, -1.04, 0.48, 0) // left arm
      box(0.24, 0.58, 0.94, velvet, 1.04, 0.48, 0) // right arm
      for (const lx of [-0.95, 0.95]) {
        for (const lz of [-0.36, 0.36]) {
          box(0.1, 0.16, 0.1, woodDark, lx, 0.08, lz)
        }
      }
      break
    }
    case 'plant_stand': {
      hitW = 1.55
      hitH = 1.2
      hitD = 0.78
      box(1.36, 0.08, 0.54, woodWarm, 0, 0.82, 0)
      box(1.18, 0.06, 0.44, woodWarm, 0, 0.36, 0)
      for (const lx of [-0.6, 0.6]) {
        for (const lz of [-0.2, 0.2]) {
          box(0.07, 0.82, 0.07, woodDark, lx, 0.41, lz)
        }
      }
      break
    }
    case 'tea_credenza': {
      hitW = 2.15
      hitH = 1.28
      hitD = 0.86
      box(1.96, 0.74, 0.66, woodDark, 0, 0.51, 0)
      box(2.04, 0.08, 0.74, woodWarm, 0, 0.9, 0)
      // Gold runner & cabinet handles
      box(1.66, 0.02, 0.46, cream, 0, 0.95, 0)
      box(0.16, 0.04, 0.06, brass, -0.46, 0.56, 0.35)
      box(0.16, 0.04, 0.06, brass, 0.46, 0.56, 0.35)
      for (const lx of [-0.88, 0.88]) {
        for (const lz of [-0.26, 0.26]) {
          box(0.09, 0.18, 0.09, brass, lx, 0.09, lz)
        }
      }
      break
    }
  }

  // Subtle colored badge strip on front floor rim so zones are visually scannable
  const badge = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.03, 0.12)), accent)
  badge.position.set(0, 0.02, hitD * 0.5 + 0.06)
  g.add(badge)

  // Glowing ground ring (pulses brightly when hovered or tutorial target)
  const ringMat = track(
    new THREE.MeshBasicMaterial({
      color: '#ffd666',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  )
  const ringMesh = new THREE.Mesh(
    track(new THREE.RingGeometry(def.radius * 0.72, def.radius * 0.88, 32)),
    ringMat,
  )
  ringMesh.rotation.x = -Math.PI / 2
  ringMesh.position.y = 0.035
  g.add(ringMesh)

  // Generous invisible raycast collider for effortless clicking
  const hitMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(hitW, hitH, hitD)),
    track(new THREE.MeshBasicMaterial({ visible: false })),
  )
  hitMesh.position.set(0, hitH / 2, 0)
  hitMesh.userData = { kind: 'zone', zoneId: def.id }
  g.add(hitMesh)

  // Precompute world positions for neat object slots & robot stand point
  const quat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), def.rotY)
  const basePos = new THREE.Vector3(def.pos[0], def.pos[1], def.pos[2])

  const worldSlots = def.slots.map(s =>
    new THREE.Vector3(s[0], s[1], s[2]).applyQuaternion(quat).add(basePos),
  )
  const robotStandWorld = new THREE.Vector3(
    def.robotStandOffset[0],
    def.robotStandOffset[1],
    def.robotStandOffset[2],
  ).add(basePos)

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
