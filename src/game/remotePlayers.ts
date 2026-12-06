import * as THREE from 'three'
import type { CleaningTool } from './rooms'
import type { RemoteTrack, SeatId } from '../net/protocol'

const SEAT_PALETTE: Record<SeatId, { apron: string; cap: string; label: string }> = {
  p1: { apron: '#e5a83c', cap: '#c98620', label: 'P1' },
  p2: { apron: '#35a69b', cap: '#227a72', label: 'P2' },
  p3: { apron: '#d96a53', cap: '#b14935', label: 'P3' },
  p4: { apron: '#826bc9', cap: '#5d47a6', label: 'P4' },
}

type AvatarRig = {
  root: THREE.Group
  rightArm: THREE.Group
  tools: Record<CleaningTool, THREE.Object3D>
  suctionBeam: THREE.Mesh
  workPhase: number
}

function makeBadgeTexture(text: string, bg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 64
  const ctx = c.getContext('2d')!
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.roundRect(10, 10, 108, 44, 22)
  ctx.fill()
  ctx.strokeStyle = '#fff9ee'
  ctx.lineWidth = 4
  ctx.stroke()
  ctx.fillStyle = '#fffdf8'
  ctx.font = 'bold 28px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 64, 33)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Renders up to 3 remote co-op players in the room as charming stylized 3D cleaners
 * with seat-colored caps, aprons, floating P1–P4 badges, and their live active tool!
 */
export class RemotePlayersRenderer {
  readonly root = new THREE.Group()
  private avatars = new Map<SeatId, AvatarRig>()

  private createAvatar(seat: SeatId): AvatarRig {
    const pal = SEAT_PALETTE[seat]
    const g = new THREE.Group()

    const apronMat = new THREE.MeshStandardMaterial({ color: pal.apron, roughness: 0.72 })
    const capMat = new THREE.MeshStandardMaterial({ color: pal.cap, roughness: 0.68 })
    const shirtMat = new THREE.MeshStandardMaterial({ color: '#f3ede2', roughness: 0.78 })
    const skinMat = new THREE.MeshStandardMaterial({ color: '#ecc6a8', roughness: 0.74 })

    // Torso & apron
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.56, 6, 12), shirtMat)
    torso.position.y = 0.88
    torso.castShadow = true
    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.28), apronMat)
    apron.position.set(0, 0.82, -0.06)
    apron.castShadow = true

    // Head & cap + eyes facing -Z (matching first-person yaw forward!)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 12), skinMat)
    head.position.y = 1.48
    head.castShadow = true
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.215, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), capMat)
    cap.position.y = 1.52
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.16), capMat)
    brim.position.set(0, 1.54, -0.18)

    const eyeMat = new THREE.MeshStandardMaterial({ color: '#1d2630', roughness: 0.4 })
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), eyeMat)
    eyeL.position.set(-0.07, 1.48, -0.18)
    const eyeR = eyeL.clone()
    eyeR.position.x = 0.07

    // Floating seat badge
    const badgeMat = new THREE.SpriteMaterial({ map: makeBadgeTexture(pal.label, pal.cap), transparent: true })
    const badge = new THREE.Sprite(badgeMat)
    badge.position.set(0, 1.98, 0)
    badge.scale.set(0.56, 0.28, 1)

    // Right arm holding the active cleaning tool
    const rightArm = new THREE.Group()
    rightArm.position.set(0.3, 1.12, -0.1)
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.26, 4, 8), shirtMat)
    sleeve.rotation.x = Math.PI / 2 - 0.3
    sleeve.position.set(0, -0.04, -0.14)
    rightArm.add(sleeve)

    // Mini tool props on teammate's hand
    const wipesMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.07, 0.18),
      new THREE.MeshStandardMaterial({ color: '#f5cf58', roughness: 0.8 }),
    )
    wipesMesh.position.set(0, -0.05, -0.34)

    const hooverGroup = new THREE.Group()
    const hBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 0.45, 10),
      new THREE.MeshStandardMaterial({ color: '#2ea59a', roughness: 0.55 }),
    )
    hBody.rotation.x = Math.PI / 2
    hBody.position.set(0, -0.05, -0.45)
    const suctionBeam = new THREE.Mesh(
      new THREE.ConeGeometry(0.15, 0.42, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: '#78f5ff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    )
    suctionBeam.rotation.x = -Math.PI / 2
    suctionBeam.position.set(0, -0.05, -0.82)
    hooverGroup.add(hBody, suctionBeam)

    const trashMesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.16, 0),
      new THREE.MeshStandardMaterial({ color: '#33444f', roughness: 0.65 }),
    )
    trashMesh.position.set(0, -0.18, -0.34)

    const handsMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 10, 8),
      new THREE.MeshStandardMaterial({ color: '#f0e8da', roughness: 0.75 }),
    )
    handsMesh.position.set(0, -0.04, -0.32)

    rightArm.add(wipesMesh, hooverGroup, trashMesh, handsMesh)

    // Subtle floor ring
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.42, 24),
      new THREE.MeshBasicMaterial({ color: pal.apron, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.025

    g.add(torso, apron, head, cap, brim, eyeL, eyeR, badge, rightArm, ring)
    this.root.add(g)

    return {
      root: g,
      rightArm,
      tools: {
        wipes: wipesMesh,
        hoover: hooverGroup,
        trash: trashMesh,
        hands: handsMesh,
      },
      suctionBeam,
      workPhase: 0,
    }
  }

  sync(tracks: Map<SeatId, RemoteTrack>, dt: number): void {
    // Remove disconnected seats
    for (const [seat, rig] of [...this.avatars.entries()]) {
      if (!tracks.has(seat)) {
        this.root.remove(rig.root)
        this.avatars.delete(seat)
      }
    }

    // Update active remote teammates
    for (const [seat, track] of tracks.entries()) {
      if (!track.initialized) continue
      let rig = this.avatars.get(seat)
      if (!rig) {
        rig = this.createAvatar(seat)
        this.avatars.set(seat, rig)
      }

      rig.root.position.set(track.x, 0, track.z)
      rig.root.rotation.y = track.yaw

      for (const [t, obj] of Object.entries(rig.tools) as [CleaningTool, THREE.Object3D][]) {
        obj.visible = t === track.tool
      }

      if (track.acting) {
        rig.workPhase += dt * 12
        rig.rightArm.rotation.x = -0.15 + Math.sin(rig.workPhase) * 0.25
        rig.rightArm.rotation.z = Math.cos(rig.workPhase) * 0.14
      } else {
        rig.rightArm.rotation.x *= Math.max(0, 1 - dt * 8)
        rig.rightArm.rotation.z *= Math.max(0, 1 - dt * 8)
      }

      const beamMat = rig.suctionBeam.material as THREE.MeshBasicMaterial
      beamMat.opacity = track.acting && track.tool === 'hoover' ? 0.28 : 0
    }
  }

  clear(): void {
    for (const rig of this.avatars.values()) {
      this.root.remove(rig.root)
    }
    this.avatars.clear()
  }
}
