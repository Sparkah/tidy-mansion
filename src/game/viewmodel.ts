import * as THREE from 'three'
import type { CleaningTool } from './rooms'

/**
 * First-person handheld 3D tool rig mounted to the player camera!
 * Gives House-Flipper-style tactile presence:
 *  - [1] Spray Bottle + Scrubbing Microfiber Sponge/Wipes (figure-8 scrub + animated spray trigger & mist)
 *  - [2] Cordless Handheld Hoover (smooth spin-up ramp, orbiting cyclone dust, glowing air-vortex suction cone)
 *  - [3] Heavy-Duty Trash Bag (catch-lean, open-mouth chomp & elastic squash swell with every bagged item)
 *  - [4] Helper Hands (articulated finger-poke recoil on bubble pops, swipe on room fixes, smooth cradle hold)
 */
export class ToolViewmodel {
  readonly root = new THREE.Group()
  private toolGroups: Record<CleaningTool, THREE.Group>
  private currentTool: CleaningTool = 'wipes'

  // Animated sub-parts
  private spongeGroup!: THREE.Group
  private sprayBottle!: THREE.Group
  private sprayTrigger!: THREE.Mesh
  private sprayMist!: THREE.Mesh
  private hooverGroup!: THREE.Group
  private suctionCone!: THREE.Mesh
  private dustSwirlGroup!: THREE.Group
  private trashBagGroup!: THREE.Group
  private trashBagMesh!: THREE.Mesh
  private trashTopFrill!: THREE.Mesh
  private handsGroup!: THREE.Group
  private leftHand!: THREE.Group
  private rightHand!: THREE.Group
  private pokeFinger!: THREE.Group
  readonly heldPropAnchor = new THREE.Group()

  private equipAnim = 0
  private workTime = 0
  private bobTime = 0
  private bagFill = 0
  private actionPulse = 0
  private sprayPulse = 0
  private pokePulse = 0
  private swipePulse = 0
  private hooverSpin = 0
  private holdBlend = 0
  private isHolding = false
  private isActing = false

  // Camera-look sway lag (damped inertia when turning head)
  private swayLagX = 0
  private swayLagY = 0

  constructor() {
    this.toolGroups = {
      wipes: this.buildWipesRig(),
      hoover: this.buildHooverRig(),
      trash: this.buildTrashRig(),
      hands: this.buildHandsRig(),
    }

    for (const [tool, group] of Object.entries(this.toolGroups) as [CleaningTool, THREE.Group][]) {
      group.visible = tool === this.currentTool
      this.root.add(group)
    }

    // Subtle soft fill light attached to viewmodel so held tools always look rich & readable
    const handLight = new THREE.PointLight('#fff4e2', 0.48, 2.3)
    handLight.position.set(0.15, 0.2, -0.25)
    this.root.add(handLight)
  }

  get activeTool(): CleaningTool {
    return this.currentTool
  }

  setTool(tool: CleaningTool): void {
    if (this.currentTool === tool) return
    this.currentTool = tool
    this.equipAnim = 1.0
    for (const [key, group] of Object.entries(this.toolGroups) as [CleaningTool, THREE.Group][]) {
      group.visible = key === tool
    }
  }

  setHolding(holding: boolean): void {
    this.isHolding = holding
  }

  /** Feed camera turn delta each frame for subtle AAA handheld weapon/tool inertia lag. */
  addLookSway(dx: number, dy: number): void {
    this.swayLagX = THREE.MathUtils.clamp(this.swayLagX - dx * 0.045, -0.055, 0.055)
    this.swayLagY = THREE.MathUtils.clamp(this.swayLagY + dy * 0.038, -0.045, 0.045)
  }

  triggerPulse(bagBump = false): void {
    this.actionPulse = 1.0
    if (bagBump) this.bagFill = Math.min(1, this.bagFill + 0.14)
  }

  triggerSpray(): void {
    this.sprayPulse = 1.0
  }

  triggerPoke(): void {
    this.pokePulse = 1.0
    this.actionPulse = Math.max(this.actionPulse, 0.55)
  }

  triggerFixSwipe(): void {
    this.swipePulse = 1.0
    this.actionPulse = 1.0
  }

  resetBag(): void {
    this.bagFill = 0
  }

  setActing(acting: boolean): void {
    this.isActing = acting
  }

  /** World position of the active tool nozzle/sponge/bag opening for particle & fly-in targets. */
  getTipWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    if (this.currentTool === 'hoover') {
      this.suctionCone.getWorldPosition(out)
    } else if (this.currentTool === 'wipes') {
      this.spongeGroup.getWorldPosition(out)
    } else if (this.currentTool === 'trash') {
      this.trashTopFrill.getWorldPosition(out)
    } else {
      this.heldPropAnchor.getWorldPosition(out)
    }
    return out
  }

  update(dt: number, moveSpeed01: number, reducedMotion: boolean): void {
    const safeDt = Math.min(0.05, dt)
    this.equipAnim = Math.max(0, this.equipAnim - safeDt * 4.4)
    this.actionPulse = Math.max(0, this.actionPulse - safeDt * 4.0)
    this.sprayPulse = Math.max(0, this.sprayPulse - safeDt * 4.8)
    this.pokePulse = Math.max(0, this.pokePulse - safeDt * 6.2)
    this.swipePulse = Math.max(0, this.swipePulse - safeDt * 4.2)

    const holdTarget = this.isHolding ? 1 : 0
    this.holdBlend += (holdTarget - this.holdBlend) * Math.min(1, safeDt * 11)

    const spinTarget = this.currentTool === 'hoover' && this.isActing ? 1 : 0
    this.hooverSpin += (spinTarget - this.hooverSpin) * Math.min(1, safeDt * (spinTarget > 0 ? 9 : 5.5))

    if (this.isActing) this.workTime += safeDt * 10.5
    else this.workTime *= Math.max(0, 1 - safeDt * 5)

    // Damped spring decay for camera-look inertia lag
    const lagDecay = Math.exp(-safeDt * 11)
    this.swayLagX *= lagDecay
    this.swayLagY *= lagDecay

    if (!reducedMotion) {
      this.bobTime += safeDt * (2.2 + moveSpeed01 * 7.6)
    }

    const walkBobX = reducedMotion ? 0 : Math.cos(this.bobTime) * (0.006 + moveSpeed01 * 0.02)
    const walkBobY = reducedMotion ? 0 : Math.abs(Math.sin(this.bobTime)) * (0.005 + moveSpeed01 * 0.024)
    const inertiaX = reducedMotion ? 0 : this.swayLagX
    const inertiaY = reducedMotion ? 0 : this.swayLagY

    // Ease-out-back equip spring lift with crisp wrist settle!
    const eProg = 1 - this.equipAnim
    const overshoot = this.equipAnim > 0 ? Math.sin(eProg * Math.PI) * 0.032 : 0
    const equipDrop = this.equipAnim * this.equipAnim * 0.31 - overshoot
    const equipTilt = this.equipAnim * this.equipAnim * 0.38

    this.root.position.set(walkBobX + inertiaX, -walkBobY - equipDrop + inertiaY, 0)
    this.root.rotation.set(-equipTilt + inertiaY * 0.6, inertiaX * 0.8, -inertiaX * 0.45)

    // Tool-specific lively tactile animations
    if (this.currentTool === 'wipes') {
      // Smooth figure-8 Lissajous microfiber scrubbing!
      const act = this.isActing ? 1 : 0
      const figX = act * Math.sin(this.workTime * 1.15) * 0.125
      const figY = act * Math.sin(this.workTime * 2.3) * 0.048
      const figZ = act * (-0.1 + Math.cos(this.workTime * 2.3) * 0.022)
      this.spongeGroup.position.set(0.39 + figX, -0.25 + figY, -0.62 + figZ)
      this.spongeGroup.rotation.set(
        act ? -0.34 + Math.sin(this.workTime * 2.3) * 0.14 : -0.14,
        -0.28 + figX * 0.85,
        act ? Math.cos(this.workTime * 1.15) * 0.3 : 0.12,
      )

      // Left-hand spray bottle trigger squeeze & mist burst!
      const sprayAmt = Math.max(this.sprayPulse, this.isActing ? 0.55 + Math.sin(this.workTime * 2.2) * 0.35 : 0)
      const sprayKick = this.sprayPulse * 0.032
      this.sprayBottle.position.set(-0.42, -0.28 + sprayAmt * 0.045, -0.63 + sprayKick)
      this.sprayBottle.rotation.set(0.16 * sprayAmt + this.sprayPulse * 0.14, 0.32, -0.12 - sprayAmt * 0.06)
      this.sprayTrigger.rotation.x = 0.35 - sprayAmt * 0.42
      const mistMat = this.sprayMist.material as THREE.MeshBasicMaterial
      mistMat.opacity = sprayAmt > 0.12 ? Math.min(0.42, sprayAmt * 0.36) : 0
      const mistScale = sprayAmt > 0.12 ? 0.72 + sprayAmt * 0.45 : 0.01
      this.sprayMist.scale.set(mistScale, mistScale * 1.15, mistScale)
    } else if (this.currentTool === 'hoover') {
      // Smooth spin-up ramp, dual-frequency motor hum, orbiting cyclone dust & dynamic suction cone!
      const spin = this.hooverSpin
      const vibX = spin > 0.02 && !reducedMotion ? Math.sin(this.bobTime * 27) * 0.0055 * spin : 0
      const vibY = spin > 0.02 && !reducedMotion ? Math.cos(this.bobTime * 33) * 0.0055 * spin : 0
      this.hooverGroup.position.set(0.39 + vibX, -0.27 + vibY + spin * 0.025, -0.64 - spin * 0.08)
      this.hooverGroup.rotation.set(-0.12 - spin * 0.08, -0.14 + spin * 0.05, 0.06 + vibX * 3)
      const coneMat = this.suctionCone.material as THREE.MeshBasicMaterial
      coneMat.opacity = spin * (0.26 + Math.sin(this.workTime * 2.8) * 0.09)
      const coneStretch = 0.75 + spin * 0.38 + Math.sin(this.workTime * 3.4) * 0.07 * spin
      this.suctionCone.scale.set(0.85 + spin * 0.25, coneStretch, 0.85 + spin * 0.25)
      this.suctionCone.rotation.y += safeDt * (1.2 + spin * 13)
      this.dustSwirlGroup.rotation.z += safeDt * (1 + spin * 19)
      this.dustSwirlGroup.rotation.y += safeDt * (0.7 + spin * 12)
    } else if (this.currentTool === 'trash') {
      // Elastic catch-lean + open-mouth chomp + weighted sway!
      const p = this.actionPulse
      const bounce = Math.sin(p * Math.PI * 2) * p * 0.18
      const swell = 1 + this.bagFill * 0.26 + bounce
      const squashY = 1 + this.bagFill * 0.16 - bounce * 0.65
      this.trashBagGroup.position.set(0.41 - p * 0.06, -0.34 + Math.sin(p * Math.PI) * 0.11, -0.65 - p * 0.1)
      this.trashBagGroup.rotation.set(p * 0.22, -p * 0.18, -0.08 + Math.sin(this.bobTime * 0.85) * 0.055)
      this.trashBagMesh.scale.set(swell, squashY, swell)
      const mouthOpen = 1 + Math.sin(p * Math.PI) * 0.42
      this.trashTopFrill.scale.set(mouthOpen, 1 + p * 0.2, mouthOpen)
    } else if (this.currentTool === 'hands') {
      // Expressive hands: smooth cradle pose when carrying props, crisp finger-poke on bubble pops, swipe on room fixes!
      const pokeCurve = Math.sin(this.pokePulse * Math.PI)
      const swipeCurve = Math.sin(this.swipePulse * Math.PI)
      const hb = this.holdBlend

      this.handsGroup.position.set(0, -0.02 + this.actionPulse * 0.03, -this.actionPulse * 0.04)

      // Left hand glides gently inward & upward to cradle held props
      this.leftHand.position.set(
        THREE.MathUtils.lerp(-0.27, -0.21, hb),
        THREE.MathUtils.lerp(-0.28, -0.21, hb),
        THREE.MathUtils.lerp(-0.54, -0.62, hb),
      )
      this.leftHand.rotation.set(
        THREE.MathUtils.lerp(0.18, 0.36, hb),
        THREE.MathUtils.lerp(0.25, 0.44, hb),
        THREE.MathUtils.lerp(0.15, -0.18, hb),
      )

      // Right hand pokes forward on exact bubble pop OR swipes smoothly on room fixes OR cradles props
      this.rightHand.position.set(
        THREE.MathUtils.lerp(0.27, 0.21, hb) - pokeCurve * 0.11 - swipeCurve * 0.08,
        THREE.MathUtils.lerp(-0.28, -0.21, hb) + pokeCurve * 0.08 + swipeCurve * 0.11,
        THREE.MathUtils.lerp(-0.54, -0.62, hb) - pokeCurve * 0.18 - swipeCurve * 0.1,
      )
      this.rightHand.rotation.set(
        THREE.MathUtils.lerp(0.18, 0.36, hb) - pokeCurve * 0.28 + swipeCurve * 0.25,
        THREE.MathUtils.lerp(-0.25, -0.44, hb) + pokeCurve * 0.18,
        THREE.MathUtils.lerp(-0.15, 0.18, hb) + swipeCurve * 0.4,
      )
      // Articulated index finger extends & taps on bubble pop!
      this.pokeFinger.rotation.x = -0.18 - pokeCurve * 0.34 + hb * 0.42

      // Gentle held-prop breathing float while carried
      const breathe = reducedMotion ? 0 : Math.sin(this.bobTime * 0.9) * 0.008
      this.heldPropAnchor.position.set(0, -0.18 + breathe + this.actionPulse * 0.03, -0.78)
      this.heldPropAnchor.rotation.set(
        reducedMotion ? 0 : Math.sin(this.bobTime * 0.6) * 0.025,
        reducedMotion ? 0 : Math.cos(this.bobTime * 0.5) * 0.035,
        0,
      )
    }
  }

  private buildWipesRig(): THREE.Group {
    const g = new THREE.Group()

    // Right hand: thick yellow microfiber scrub sponge with teal scouring pad
    this.spongeGroup = new THREE.Group()
    const foamMat = new THREE.MeshStandardMaterial({ color: '#f5cf58', roughness: 0.82 })
    const padMat = new THREE.MeshStandardMaterial({ color: '#2ea89c', roughness: 0.9 })
    const gloveMat = new THREE.MeshStandardMaterial({ color: '#e6b89c', roughness: 0.72 })
    const cuffMat = new THREE.MeshStandardMaterial({ color: '#397b74', roughness: 0.78 })

    const foam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.065, 0.22), foamMat)
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.164, 0.022, 0.224), padMat)
    pad.position.y = -0.042
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.14), gloveMat)
    hand.position.set(0.02, 0.055, 0.05)
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.22, 10), cuffMat)
    wrist.rotation.x = Math.PI / 2 - 0.18
    wrist.position.set(0.05, 0.02, 0.21)
    this.spongeGroup.add(foam, pad, hand, wrist)
    this.spongeGroup.position.set(0.39, -0.25, -0.62)
    g.add(this.spongeGroup)

    // Left hand: translucent mint-teal cleaning spray bottle with articulated trigger
    this.sprayBottle = new THREE.Group()
    const bottleBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.065, 0.21, 14),
      new THREE.MeshStandardMaterial({ color: '#56c2c9', roughness: 0.42, metalness: 0.05, transparent: true, opacity: 0.88 }),
    )
    const neck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.032, 0.06, 10),
      new THREE.MeshStandardMaterial({ color: '#f4f7f5', roughness: 0.5 }),
    )
    neck.position.y = 0.125
    const nozzleHead = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.045, 0.11),
      new THREE.MeshStandardMaterial({ color: '#f4f7f5', roughness: 0.45 }),
    )
    nozzleHead.position.set(0, 0.165, -0.025)
    this.sprayTrigger = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.055, 0.022),
      new THREE.MeshStandardMaterial({ color: '#e66c55', roughness: 0.55 }),
    )
    this.sprayTrigger.position.set(0, 0.135, -0.055)
    this.sprayTrigger.rotation.x = 0.35

    this.sprayMist = new THREE.Mesh(
      new THREE.ConeGeometry(0.12, 0.38, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: '#c8f8ff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    )
    this.sprayMist.rotation.x = Math.PI / 2
    this.sprayMist.position.set(0, 0.165, -0.28)

    this.sprayBottle.add(bottleBody, neck, nozzleHead, this.sprayTrigger, this.sprayMist)
    this.sprayBottle.position.set(-0.42, -0.28, -0.63)
    g.add(this.sprayBottle)

    return g
  }

  private buildHooverRig(): THREE.Group {
    const g = new THREE.Group()
    this.hooverGroup = new THREE.Group()

    const bodyMat = new THREE.MeshStandardMaterial({ color: '#eef3f0', roughness: 0.52, metalness: 0.12 })
    const accentMat = new THREE.MeshStandardMaterial({ color: '#2ea59a', roughness: 0.55, metalness: 0.15 })
    const pipeMat = new THREE.MeshStandardMaterial({ color: '#9ca8b0', roughness: 0.42, metalness: 0.55 })
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#bfe8ee',
      roughness: 0.3,
      transparent: true,
      opacity: 0.55,
    })

    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.082, 0.24, 14), bodyMat)
    motor.rotation.x = Math.PI / 2
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.055, 14), accentMat)
    band.rotation.x = Math.PI / 2
    band.position.z = -0.05

    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.18, 14), glassMat)
    cup.rotation.x = Math.PI / 2
    cup.position.set(0, -0.04, -0.14)

    // Multi-piece orbiting cyclone dust cluster inside transparent chamber!
    this.dustSwirlGroup = new THREE.Group()
    this.dustSwirlGroup.position.set(0, -0.04, -0.14)
    const dustMat = new THREE.MeshStandardMaterial({ color: '#c4b196', roughness: 0.9 })
    for (let i = 0; i < 4; i += 1) {
      const a = (i / 4) * Math.PI * 2
      const mote = new THREE.Mesh(new THREE.OctahedronGeometry(0.022 + (i % 2) * 0.008, 0), dustMat)
      mote.position.set(Math.cos(a) * 0.032, Math.sin(a) * 0.032, (i - 1.5) * 0.025)
      this.dustSwirlGroup.add(mote)
    }

    const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.52, 10), pipeMat)
    wand.rotation.x = Math.PI / 2
    wand.position.set(0, 0.01, -0.34)

    const nozzle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.048, 0.12), accentMat)
    nozzle.position.set(0, -0.01, -0.62)

    const bumper = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.016, 0.025),
      new THREE.MeshStandardMaterial({ color: '#ffd166', emissive: '#ffba33', emissiveIntensity: 0.25, roughness: 0.6 }),
    )
    bumper.position.set(0, -0.01, -0.68)

    this.suctionCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.52, 16, 1, true),
      new THREE.MeshBasicMaterial({ color: '#78f5ff', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    )
    this.suctionCone.rotation.x = -Math.PI / 2
    this.suctionCone.position.set(0, -0.01, -0.92)

    this.hooverGroup.add(motor, band, cup, this.dustSwirlGroup, wand, nozzle, bumper, this.suctionCone)
    this.hooverGroup.position.set(0.39, -0.27, -0.64)
    g.add(this.hooverGroup)
    return g
  }

  private buildTrashRig(): THREE.Group {
    const g = new THREE.Group()
    this.trashBagGroup = new THREE.Group()
    const bagMat = new THREE.MeshStandardMaterial({ color: '#33444f', roughness: 0.62, metalness: 0.05 })
    const tieMat = new THREE.MeshStandardMaterial({ color: '#f2c14e', roughness: 0.7 })

    const bagGeo = new THREE.DodecahedronGeometry(0.19, 1)
    bagGeo.scale(0.95, 1.25, 0.85)
    this.trashBagMesh = new THREE.Mesh(bagGeo, bagMat)

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.018, 8, 16), tieMat)
    collar.rotation.x = Math.PI / 2
    collar.position.y = 0.21
    this.trashBagMesh.add(collar)

    this.trashTopFrill = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.09, 9), bagMat)
    this.trashTopFrill.position.y = 0.24
    this.trashTopFrill.rotation.x = Math.PI
    this.trashBagMesh.add(this.trashTopFrill)

    this.trashBagGroup.add(this.trashBagMesh)
    this.trashBagGroup.position.set(0.41, -0.34, -0.65)
    g.add(this.trashBagGroup)
    return g
  }

  private buildHandsRig(): THREE.Group {
    const g = new THREE.Group()
    this.handsGroup = new THREE.Group()

    const gloveMat = new THREE.MeshStandardMaterial({ color: '#f0e8da', roughness: 0.76 })
    const cuffMat = new THREE.MeshStandardMaterial({ color: '#397b74', roughness: 0.78 })

    const makeHand = (side: -1 | 1) => {
      const h = new THREE.Group()
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.044, 0.12), gloveMat)
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.054, 0.24, 10), cuffMat)
      sleeve.rotation.x = Math.PI / 2
      sleeve.position.set(0, -0.01, 0.16)
      // Subtle thumb + curled fingers so hands look clearly recognizable in first-person
      const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.068), gloveMat)
      thumb.position.set(-side * 0.054, 0.002, -0.015)
      thumb.rotation.y = side * 0.42
      h.add(palm, sleeve, thumb)

      for (let i = 0; i < 4; i += 1) {
        const fx = (-0.033 + i * 0.022) * side
        const isRightIndex = side === 1 && i === 0
        if (isRightIndex) {
          this.pokeFinger = new THREE.Group()
          this.pokeFinger.position.set(-0.032, 0.004, -0.056)
          const seg = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.022, 0.088), gloveMat)
          seg.position.set(0, 0, -0.04)
          this.pokeFinger.add(seg)
          h.add(this.pokeFinger)
        } else {
          const finger = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.022, 0.065), gloveMat)
          finger.position.set(fx, -0.004, -0.082)
          finger.rotation.x = 0.24
          h.add(finger)
        }
      }

      h.position.set(side * 0.27, -0.28, -0.54)
      h.rotation.set(0.18, side * -0.25, side * -0.15)
      return h
    }

    this.leftHand = makeHand(-1)
    this.rightHand = makeHand(1)
    this.handsGroup.add(this.leftHand, this.rightHand)
    this.heldPropAnchor.position.set(0, -0.18, -0.78)
    this.handsGroup.add(this.heldPropAnchor)
    g.add(this.handsGroup)
    return g
  }
}
