/**
 * Free, 100% on-device Webcam Hand-Gesture Controls powered by `@mediapipe/tasks-vision`.
 * Dynamically loaded ONLY when the player enables Hand Cam so boot bundle stays minimal
 * and existing WASD + Mouse controls remain completely untouched.
 *
 * Supports all 3 selectable hackathon modes:
 *   1. `air`    — Air-Cleaning Gestures: Open-palm wave scrubs stains, Pinch pops/grabs/fixes,
 *                 Closed Fist activates Cordless Hoover, Peace Sign triggers Dirt Sense.
 *   2. `finger` — Fingertip Direct-Pop Cursor: Index fingertip aims a floating screen reticle
 *                 directly at any 3D bubble dome, stain, dust bunny, or prop; Pinch or quick
 *                 Poke pops that exact bubble or interacts directly!
 *   3. `hybrid` — Hybrid Mode: Floating Fingertip Cursor targets anything on screen PLUS
 *                 Open-Palm Wave scrubs, Closed Fist vacuums, Pinch pops/grabs/fixes, and
 *                 Peace Sign triggers Dirt Sense!
 */

export type HandControlMode = 'air' | 'finger' | 'hybrid'

export type HandGesture = 'none' | 'open_palm' | 'scrub_wave' | 'pinch' | 'fist' | 'peace' | 'point'

export type HandStatus = 'off' | 'loading' | 'active' | 'error'

export type HandFrameState = {
  enabled: boolean
  status: HandStatus
  mode: HandControlMode
  errorMessage: string | null
  handVisible: boolean
  /** Normalized screen position (0..1 left->right, 0..1 top->bottom), mirrored like a natural webcam. */
  cursorX: number
  cursorY: number
  /** Three.js Normalized Device Coordinates (-1..1). */
  ndcX: number
  ndcY: number
  gesture: HandGesture
  gestureLabel: string
  pinching: boolean
  /** True on the rising edge of a pinch or forward finger poke. */
  justPinched: boolean
  /** True while waving an open palm fast enough to scrub stains. */
  scrubbing: boolean
  /** True while holding a closed fist (Hoover suction). */
  hoovering: boolean
  /** True on rising edge of Peace Sign (Dirt Sense). */
  justTriggeredSense: boolean
  /** 0..1 hand wave velocity intensity for scrubbing power. */
  waveIntensity: number
}

type Landmark = { x: number; y: number; z: number }

const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

const HAND_BONES: readonly [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
]

export function gestureDisplayName(g: HandGesture): string {
  switch (g) {
    case 'scrub_wave':
      return 'Wave Scrub'
    case 'open_palm':
      return 'Open Palm'
    case 'pinch':
      return 'Pinch Pop / Grab'
    case 'fist':
      return 'Fist Hoover'
    case 'peace':
      return 'Peace -> Dirt Sense'
    case 'point':
      return 'Fingertip Aim'
    default:
      return 'Show Hand to Cam'
  }
}

export class HandController {
  mode: HandControlMode = 'hybrid'
  status: HandStatus = 'off'
  errorMessage: string | null = null

  private landmarker: {
    detectForVideo(video: HTMLVideoElement, timestampMs: number): { landmarks?: Landmark[][] }
    close(): void
  } | null = null
  private video: HTMLVideoElement | null = null
  private stream: MediaStream | null = null
  private previewCanvas: HTMLCanvasElement | null = null
  private previewCtx: CanvasRenderingContext2D | null = null

  private lastVideoTime = -1
  private smoothX = 0.5
  private smoothY = 0.5
  private prevPalmX = 0.5
  private prevPalmY = 0.5
  private prevTipZ = 0
  private waveEnergy = 0
  private wasPinching = false
  private wasPeace = false
  private senseEdgeCooldown = 0
  private pokeCooldown = 0
  private lastLandmarks: Landmark[] | null = null
  private syntheticOverride: Partial<HandFrameState> | null = null

  readonly state: HandFrameState = {
    enabled: false,
    status: 'off',
    mode: 'hybrid',
    errorMessage: null,
    handVisible: false,
    cursorX: 0.5,
    cursorY: 0.5,
    ndcX: 0,
    ndcY: 0,
    gesture: 'none',
    gestureLabel: 'Hand Cam Off',
    pinching: false,
    justPinched: false,
    scrubbing: false,
    hoovering: false,
    justTriggeredSense: false,
    waveIntensity: 0,
  }

  attachPreviewCanvas(canvas: HTMLCanvasElement | null): void {
    this.previewCanvas = canvas
    this.previewCtx = canvas ? canvas.getContext('2d') : null
  }

  setMode(mode: HandControlMode): void {
    this.mode = mode
    this.state.mode = mode
  }

  get usesFingertipCursor(): boolean {
    return this.state.enabled && (this.mode === 'finger' || this.mode === 'hybrid') && this.state.handVisible
  }

  async enable(): Promise<{ ok: boolean; error?: string }> {
    if (this.status === 'active' || this.status === 'loading') {
      return { ok: true }
    }
    this.status = 'loading'
    this.errorMessage = null
    this.state.enabled = true
    this.state.status = 'loading'
    this.state.gestureLabel = 'Starting webcam...'

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Webcam API unavailable in this browser.')
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 320 }, height: { ideal: 240 }, facingMode: 'user' },
        audio: false,
      })
      this.stream = stream

      const video = document.createElement('video')
      video.srcObject = stream
      video.muted = true
      video.playsInline = true
      await video.play()
      this.video = video

      this.state.gestureLabel = 'Loading Hand AI...'
      if (!this.landmarker) {
        const vision = await import('@mediapipe/tasks-vision')
        const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL)
        this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: HAND_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.5,
        }).catch(async () => {
          // Graceful CPU fallback when WebGL delegate isn't supported
          return vision.HandLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: HAND_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.5,
          })
        })
      }

      this.status = 'active'
      this.state.status = 'active'
      this.state.gestureLabel = 'Show Hand to Cam'
      this.lastVideoTime = -1
      return { ok: true }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err)
      const friendly =
        rawMsg.toLowerCase().includes('permission') || rawMsg.toLowerCase().includes('denied')
          ? 'Camera permission denied — WASD & Mouse stay active!'
          : rawMsg.toLowerCase().includes('found') || rawMsg.toLowerCase().includes('device')
            ? 'No webcam detected — WASD & Mouse stay active!'
            : `Hand Cam unavailable (${rawMsg.slice(0, 60)})`
      this.disable()
      this.status = 'error'
      this.errorMessage = friendly
      this.state.status = 'error'
      this.state.errorMessage = friendly
      this.state.gestureLabel = 'No Webcam'
      return { ok: false, error: friendly }
    }
  }

  disable(): void {
    this.syntheticOverride = null
    if (this.stream) {
      for (const t of this.stream.getTracks()) t.stop()
      this.stream = null
    }
    if (this.video) {
      this.video.pause()
      this.video.srcObject = null
      this.video = null
    }
    this.status = 'off'
    this.errorMessage = null
    this.lastLandmarks = null
    this.wasPinching = false
    this.wasPeace = false
    this.waveEnergy = 0

    Object.assign(this.state, {
      enabled: false,
      status: 'off',
      mode: this.mode,
      errorMessage: null,
      handVisible: false,
      gesture: 'none' as HandGesture,
      gestureLabel: 'Hand Cam Off',
      pinching: false,
      justPinched: false,
      scrubbing: false,
      hoovering: false,
      justTriggeredSense: false,
      waveIntensity: 0,
    })

    if (this.previewCtx && this.previewCanvas) {
      this.previewCtx.clearRect(0, 0, this.previewCanvas.width, this.previewCanvas.height)
    }
  }

  /** Inject synthetic hand tracking data (handy for automated verification or testing without a webcam). */
  setSimulatedHand(patch: Partial<HandFrameState> | null): void {
    this.syntheticOverride = patch
    if (patch) {
      this.status = 'active'
      this.state.enabled = true
      this.state.status = 'active'
      this.state.errorMessage = null
    } else if (!this.stream) {
      this.disable()
    }
  }

  /** Step hand tracking once per animation frame (called from Game.step). */
  update(dt: number): HandFrameState {
    this.senseEdgeCooldown = Math.max(0, this.senseEdgeCooldown - dt)
    this.pokeCooldown = Math.max(0, this.pokeCooldown - dt)
    this.state.justPinched = false
    this.state.justTriggeredSense = false
    this.state.mode = this.mode

    if (this.syntheticOverride) {
      const ov = this.syntheticOverride
      const cx = ov.cursorX ?? this.state.cursorX
      const cy = ov.cursorY ?? this.state.cursorY
      const pinchingNow = Boolean(ov.pinching)
      const peaceNow = ov.gesture === 'peace'
      this.state.enabled = true
      this.state.status = 'active'
      this.state.handVisible = ov.handVisible ?? true
      this.state.cursorX = cx
      this.state.cursorY = cy
      this.state.ndcX = cx * 2 - 1
      this.state.ndcY = -(cy * 2 - 1)
      this.state.gesture = ov.gesture ?? (pinchingNow ? 'pinch' : 'point')
      this.state.gestureLabel = ov.gestureLabel ?? gestureDisplayName(this.state.gesture)
      this.state.pinching = pinchingNow
      this.state.justPinched = ov.justPinched ?? (pinchingNow && !this.wasPinching)
      this.state.scrubbing = Boolean(ov.scrubbing)
      this.state.hoovering = Boolean(ov.hoovering)
      this.state.justTriggeredSense = Boolean(ov.justTriggeredSense) || (peaceNow && !this.wasPeace)
      this.state.waveIntensity = ov.waveIntensity ?? (ov.scrubbing ? 0.85 : 0)
      this.wasPinching = pinchingNow
      this.wasPeace = peaceNow
      this.drawPreview(null)
      return this.state
    }

    if (this.status !== 'active' || !this.video || !this.landmarker) {
      return this.state
    }

    if (this.video.readyState >= 2 && this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime
      try {
        const res = this.landmarker.detectForVideo(this.video, performance.now())
        const hand = res.landmarks?.[0] ?? null
        this.processLandmarks(hand, dt)
        this.drawPreview(hand)
      } catch {
        // Ignore occasional single-frame video timestamp hiccups
      }
    } else {
      this.waveEnergy = Math.max(0, this.waveEnergy - dt * 1.8)
    }

    return this.state
  }

  private processLandmarks(lm: Landmark[] | null, dt: number): void {
    this.lastLandmarks = lm
    if (!lm || lm.length < 21) {
      this.state.handVisible = false
      this.state.gesture = 'none'
      this.state.gestureLabel = 'Show Hand to Cam'
      this.state.pinching = false
      this.state.scrubbing = false
      this.state.hoovering = false
      this.state.waveIntensity = 0
      this.wasPinching = false
      this.wasPeace = false
      return
    }

    this.state.handVisible = true

    const wrist = lm[0]
    const thumbTip = lm[4]
    const indexPip = lm[6]
    const indexTip = lm[8]
    const middleMcp = lm[9]
    const middlePip = lm[10]
    const middleTip = lm[12]
    const ringPip = lm[14]
    const ringTip = lm[16]
    const pinkyPip = lm[18]
    const pinkyTip = lm[20]

    // Scale-invariant palm size reference (wrist -> middle MCP)
    const palmScale = Math.max(0.06, Math.hypot(middleMcp.x - wrist.x, middleMcp.y - wrist.y))

    // Finger extension checks (tip noticeably farther from wrist than PIP joint)
    const dist = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y)
    const indexUp = dist(indexTip, wrist) > dist(indexPip, wrist) * 1.12
    const middleUp = dist(middleTip, wrist) > dist(middlePip, wrist) * 1.12
    const ringUp = dist(ringTip, wrist) > dist(ringPip, wrist) * 1.1
    const pinkyUp = dist(pinkyTip, wrist) > dist(pinkyPip, wrist) * 1.08

    // Pinch ratio: distance between thumb tip & index tip normalized by palm scale
    const pinchDist = dist(thumbTip, indexTip) / palmScale
    const pinchThresh = this.wasPinching ? 0.44 : 0.34 // hysteresis prevents flicker!
    const pinchingNow = pinchDist < pinchThresh

    // Smooth mirrored screen coordinates from Index Fingertip (slightly padded margin so edges are easy to reach)
    const rawX = 1 - indexTip.x
    const rawY = indexTip.y
    const mappedX = Math.max(0.02, Math.min(0.98, (rawX - 0.1) / 0.8))
    const mappedY = Math.max(0.02, Math.min(0.98, (rawY - 0.1) / 0.8))
    const smoothAlpha = Math.min(1, dt * 16 + 0.25)
    this.smoothX += (mappedX - this.smoothX) * smoothAlpha
    this.smoothY += (mappedY - this.smoothY) * smoothAlpha

    this.state.cursorX = this.smoothX
    this.state.cursorY = this.smoothY
    this.state.ndcX = this.smoothX * 2 - 1
    this.state.ndcY = -(this.smoothY * 2 - 1)

    // Palm motion speed for open-palm scrubbing gesture!
    const palmX = 1 - middleMcp.x
    const palmY = middleMcp.y
    const safeDt = Math.max(0.016, dt)
    const palmSpeed = Math.hypot(palmX - this.prevPalmX, palmY - this.prevPalmY) / safeDt
    this.prevPalmX = palmX
    this.prevPalmY = palmY

    // Forward fingertip poke (quick push toward webcam in Z) for Finger-Pop mode!
    const tipZDelta = this.prevTipZ - indexTip.z
    this.prevTipZ = indexTip.z
    const pokedForward =
      this.mode === 'finger' &&
      indexUp &&
      !middleUp &&
      !pinchingNow &&
      this.pokeCooldown <= 0 &&
      tipZDelta > 0.042
    if (pokedForward) this.pokeCooldown = 0.28

    // Classify clear, unmistakable hand poses
    const isFist = !indexUp && !middleUp && !ringUp && !pinkyUp && !pinchingNow
    const isPeace = indexUp && middleUp && !ringUp && !pinkyUp && !pinchingNow
    const isOpenPalm = indexUp && middleUp && ringUp && pinkyUp && !pinchingNow

    if (isOpenPalm) {
      const targetWave = palmSpeed > 0.35 ? Math.min(1, (palmSpeed - 0.25) / 1.4) : 0
      this.waveEnergy = Math.max(targetWave, this.waveEnergy - dt * 2.4)
    } else {
      this.waveEnergy = Math.max(0, this.waveEnergy - dt * 4.5)
    }

    const scrubbing = (this.mode === 'air' || this.mode === 'hybrid') && isOpenPalm && this.waveEnergy > 0.16
    const hoovering = (this.mode === 'air' || this.mode === 'hybrid') && isFist
    const peaceTriggered =
      (this.mode === 'air' || this.mode === 'hybrid') && isPeace && !this.wasPeace && this.senseEdgeCooldown <= 0
    if (peaceTriggered) this.senseEdgeCooldown = 2.0

    let gesture: HandGesture = 'point'
    if (pinchingNow || pokedForward) gesture = 'pinch'
    else if (hoovering) gesture = 'fist'
    else if (isPeace) gesture = 'peace'
    else if (scrubbing) gesture = 'scrub_wave'
    else if (isOpenPalm) gesture = 'open_palm'
    else if (indexUp) gesture = 'point'

    this.state.gesture = gesture
    this.state.gestureLabel = gestureDisplayName(gesture)
    this.state.pinching = pinchingNow
    this.state.justPinched = (pinchingNow && !this.wasPinching) || pokedForward
    this.state.scrubbing = scrubbing
    this.state.hoovering = hoovering
    this.state.justTriggeredSense = peaceTriggered
    this.state.waveIntensity = this.waveEnergy

    this.wasPinching = pinchingNow
    this.wasPeace = isPeace
  }

  private drawPreview(lm: Landmark[] | null): void {
    const canvas = this.previewCanvas
    const ctx = this.previewCtx
    if (!canvas || !ctx) return
    const w = canvas.width
    const h = canvas.height

    ctx.save()
    ctx.clearRect(0, 0, w, h)

    if (this.video && this.video.readyState >= 2) {
      // Mirrored live webcam feed
      ctx.translate(w, 0)
      ctx.scale(-1, 1)
      ctx.drawImage(this.video, 0, 0, w, h)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = 'rgba(20, 14, 28, 0.24)'
      ctx.fillRect(0, 0, w, h)
    } else {
      ctx.fillStyle = '#1d1426'
      ctx.fillRect(0, 0, w, h)
    }

    if (lm && lm.length >= 21) {
      ctx.strokeStyle = this.state.pinching
        ? '#ffd464'
        : this.state.scrubbing
          ? '#7ce696'
          : this.state.hoovering
            ? '#ff90d1'
            : '#5ee8de'
      ctx.lineWidth = 2
      ctx.beginPath()
      for (const [a, b] of HAND_BONES) {
        ctx.moveTo((1 - lm[a].x) * w, lm[a].y * h)
        ctx.lineTo((1 - lm[b].x) * w, lm[b].y * h)
      }
      ctx.stroke()

      for (let i = 0; i < lm.length; i += 1) {
        const px = (1 - lm[i].x) * w
        const py = lm[i].y * h
        ctx.fillStyle = i === 8 || i === 4 ? '#ffd464' : '#ffffff'
        ctx.beginPath()
        ctx.arc(px, py, i === 8 ? 4 : 2.2, 0, Math.PI * 2)
        ctx.fill()
      }
    } else if (this.syntheticOverride && this.state.handVisible) {
      // Draw simulated fingertip indicator in preview box during testing
      const px = this.state.cursorX * w
      const py = this.state.cursorY * h
      ctx.strokeStyle = '#5ee8de'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(px, py, 12, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = '#ffd464'
      ctx.beginPath()
      ctx.arc(px, py, 4.5, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  getLastLandmarks(): Landmark[] | null {
    return this.lastLandmarks
  }
}
