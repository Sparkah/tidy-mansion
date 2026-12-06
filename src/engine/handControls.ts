import type { CleaningTool } from '../game/rooms'

/**
 * Free, 100% on-device Webcam Face (+ optional Hand) Controls powered by `@mediapipe/tasks-vision`.
 * Dynamically loaded ONLY when the player enables Cam Controls so boot stays fast
 * and existing WASD + Mouse controls always remain active.
 *
 * Face Controls (MediaPipe FaceLandmarker — Primary, Rock-Solid):
 *   - Left Eye Wink  -> Previous Tool (ignores natural both-eyes blinks!)
 *   - Right Eye Wink -> Next Tool (ignores natural both-eyes blinks!)
 *   - Open Mouth     -> Use Active Tool (large scrub/hoover/bag area); Close Mouth -> Stop immediately!
 *   - Turn / Tilt Head (Left/Right/Up/Down with neutral deadzone + [R] Center) -> Rotate Camera Look
 *
 * Optional Hand Gestures (only active if player switches to Finger Pop or Hybrid mode):
 *   - Pinch (Thumb + Index) -> Exact-Bubble Pop / Grab / Place
 *   - Wave Open Hand -> Air-Scrub stains
 */

export type HandControlMode = 'air' | 'finger' | 'hybrid'

export type HandGesture =
  | 'none'
  | 'face_ready'
  | 'wink_left'
  | 'wink_right'
  | 'mouth_use'
  | 'scrub_wave'
  | 'pinch'
  | 'fist'
  | 'point'

export type HandStatus = 'off' | 'loading' | 'active' | 'error'

export type HandFrameState = {
  enabled: boolean
  status: HandStatus
  mode: HandControlMode
  errorMessage: string | null

  // Optional Hand tracking (Finger Pop / Hybrid modes)
  handVisible: boolean
  fingerCount: number
  /** Normalized screen position (0..1 left->right, 0..1 top->bottom), mirrored naturally. */
  cursorX: number
  cursorY: number
  /** Three.js Normalized Device Coordinates (-1..1). */
  ndcX: number
  ndcY: number
  gesture: HandGesture
  gestureLabel: string
  pinching: boolean
  /** True on rising edge of a pinch or forward finger poke. */
  justPinched: boolean
  /** True while waving an open hand fast enough to scrub stains. */
  scrubbing: boolean
  /** True while holding a closed fist (Hoover suction). */
  hoovering: boolean
  /** Legacy direct tool select (kept null in webcam mode; eye winks cycle tools reliably). */
  justSelectedTool: CleaningTool | null
  /** True on rising edge of Dirt Sense gesture. */
  justTriggeredSense: boolean
  /** 0..1 wave speed intensity for scrubbing power. */
  waveIntensity: number

  // Face tracking (Eye-Wink Tool Switch + Mouth-Open Tool Use + Head-Rotation Look)
  faceReady: boolean
  faceVisible: boolean
  headLookEnabled: boolean
  mouthOpen: boolean
  /** True on the rising edge when mouth opens (discrete tool trigger: pop/grab/bag/fix/spray). */
  justOpenedMouth: boolean
  /** 0..1 normalized mouth openness. */
  mouthOpenness: number
  /** 0..1 anatomical left-eye closure score. */
  leftEyeClosed: number
  /** 0..1 anatomical right-eye closure score. */
  rightEyeClosed: number
  /** Rising-edge tool switch from intentional single-eye wink: -1 = Left Wink (Prev), +1 = Right Wink (Next). */
  justWinkedToolDelta: -1 | 0 | 1
  /** Human-readable eye wink indicator ('Ready', 'Left ←', 'Right →', 'Blink'). */
  winkLabel: string
  /** -1 (turn left) to +1 (turn right) head yaw rotation outside neutral deadzone. */
  headTurnYaw: number
  /** -1 (look up) to +1 (look down) head pitch rotation outside neutral deadzone. */
  headTurnPitch: number
  /** Human-readable head direction label ('● Center', '◀ Turn Left', 'Turn Right ▶', '▲ Look Up', '▼ Look Down'). */
  headLabel: string
}

type Landmark = { x: number; y: number; z: number }
type BlendshapeCategory = { categoryName: string; score: number }

const MEDIAPIPE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

const BENIGN_MEDIAPIPE_STDERR_RE =
  /^(?:INFO:|WARNING:\s*All log messages before absl::InitializeLog|[IW]\d{4}\s|\s*Created TensorFlow Lite XNNPACK delegate|gl_context|Feedback manager requires a model|OpenGL error checking is disabled)/i

let mediaPipeConsolePatched = false

/**
 * MediaPipe's Emscripten WASM runtime writes normal C++ `INFO:` startup lines
 * (like `INFO: Created TensorFlow Lite XNNPACK delegate for CPU.`) to POSIX stderr,
 * which Emscripten routes to `console.error`. Downgrade only those known benign
 * informational lines to `console.debug` while keeping every real error intact.
 */
function installMediaPipeLogFilter(): void {
  if (mediaPipeConsolePatched) return
  mediaPipeConsolePatched = true
  const origError = console.error.bind(console)
  console.error = (...args: unknown[]) => {
    const text = args
      .filter((a): a is string => typeof a === 'string')
      .join(' ')
      .trim()
    if (text && BENIGN_MEDIAPIPE_STDERR_RE.test(text)) {
      console.debug('[MediaPipe]', ...args)
      return
    }
    origError(...args)
  }
}

installMediaPipeLogFilter()

const HAND_BONES: readonly [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
]

export const TOOL_FRIENDLY_NAME: Record<CleaningTool, string> = {
  wipes: 'Wipes',
  hoover: 'Hoover',
  trash: 'Trash Bag',
  hands: 'Hands',
}

export function gestureDisplayName(g: HandGesture): string {
  switch (g) {
    case 'face_ready':
      return 'Face Cam Active'
    case 'wink_left':
      return 'Left Wink -> Prev Tool'
    case 'wink_right':
      return 'Right Wink -> Next Tool'
    case 'mouth_use':
      return 'Open Mouth -> Using Tool'
    case 'scrub_wave':
      return 'Wave Hand -> Scrub'
    case 'pinch':
      return 'Pinch -> Pop / Use'
    case 'fist':
      return 'Fist -> Hoover'
    case 'point':
      return 'Fingertip Aim'
    default:
      return 'Look at Camera'
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function dist2(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function applyDeadzone(delta: number, deadzone: number, maxRange: number): number {
  const abs = Math.abs(delta)
  if (abs <= deadzone) return 0
  const norm = Math.min(1, (abs - deadzone) / Math.max(0.01, maxRange - deadzone))
  // Smooth quadratic ramp near deadzone so small head aim adjustments feel steady and controllable
  return Math.sign(delta) * (norm * 0.55 + norm * norm * 0.45)
}

export class HandController {
  /** Default to 'air' (Face Aim) so center head-aim + eye winks + open mouth work cleanly without accidental hand interference. */
  mode: HandControlMode = 'air'
  status: HandStatus = 'off'
  errorMessage: string | null = null

  private handLandmarker: {
    detectForVideo(video: HTMLVideoElement, timestampMs: number): { landmarks?: Landmark[][] }
    close(): void
  } | null = null
  private faceLandmarker: {
    detectForVideo(
      video: HTMLVideoElement,
      timestampMs: number,
    ): {
      faceLandmarks?: Landmark[][]
      faceBlendshapes?: Array<{ categories: BlendshapeCategory[] }>
    }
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
  private pokeCooldown = 0

  // Face smoothing, wink debounce & natural-blink guard
  private smoothMouth = 0
  private mouthWasOpen = false
  private smoothLeftBlink = 0
  private smoothRightBlink = 0
  private leftWinkHold = 0
  private rightWinkHold = 0
  private winkCooldown = 0
  private bothBlinkGuard = 0
  private winkDisplayTimer = 0
  private winkDisplayText = 'Ready'

  // Head look smoothing & auto-calibration
  private smoothRawYaw = 0
  private smoothRawPitch = 0
  private baseHeadYaw = 0
  private baseHeadPitch = 0
  private headCalibSamples = 0
  private headCalibSumYaw = 0
  private headCalibSumPitch = 0
  private lastHandLandmarks: Landmark[] | null = null
  private lastFaceLandmarks: Landmark[] | null = null
  private syntheticOverride: Partial<HandFrameState> | null = null

  readonly state: HandFrameState = {
    enabled: false,
    status: 'off',
    mode: 'air',
    errorMessage: null,
    handVisible: false,
    fingerCount: 0,
    cursorX: 0.5,
    cursorY: 0.5,
    ndcX: 0,
    ndcY: 0,
    gesture: 'none',
    gestureLabel: 'Cam Off',
    pinching: false,
    justPinched: false,
    scrubbing: false,
    hoovering: false,
    justSelectedTool: null,
    justTriggeredSense: false,
    waveIntensity: 0,

    faceReady: false,
    faceVisible: false,
    headLookEnabled: true,
    mouthOpen: false,
    justOpenedMouth: false,
    mouthOpenness: 0,
    leftEyeClosed: 0,
    rightEyeClosed: 0,
    justWinkedToolDelta: 0,
    winkLabel: 'Ready',
    headTurnYaw: 0,
    headTurnPitch: 0,
    headLabel: '● Center',
  }

  attachPreviewCanvas(canvas: HTMLCanvasElement | null): void {
    this.previewCanvas = canvas
    this.previewCtx = canvas ? canvas.getContext('2d') : null
  }

  setMode(mode: HandControlMode): void {
    this.mode = mode
    this.state.mode = mode
  }

  setHeadLookEnabled(enabled: boolean): void {
    this.state.headLookEnabled = enabled
    if (!enabled) {
      this.state.headTurnYaw = 0
      this.state.headTurnPitch = 0
      this.state.headLabel = 'Off'
    }
  }

  /** Recalibrate neutral "looking straight ahead" head orientation to the current head pose. */
  recenterHead(): void {
    this.baseHeadYaw = this.smoothRawYaw
    this.baseHeadPitch = this.smoothRawPitch
    this.headCalibSamples = 8
    this.state.headTurnYaw = 0
    this.state.headTurnPitch = 0
    this.state.headLabel = 'Centered!'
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

      this.state.gestureLabel = 'Loading Face AI...'
      if (!this.faceLandmarker || !this.handLandmarker) {
        installMediaPipeLogFilter()
        const vision = await import('@mediapipe/tasks-vision')
        const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL)

        const loadFace = async () => {
          if (this.faceLandmarker) return this.faceLandmarker
          const opts = (delegate: 'GPU' | 'CPU') => ({
            baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
            runningMode: 'VIDEO' as const,
            numFaces: 1,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: false,
            minFaceDetectionConfidence: 0.5,
            minFacePresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          })
          return vision.FaceLandmarker.createFromOptions(fileset, opts('GPU')).catch(() =>
            vision.FaceLandmarker.createFromOptions(fileset, opts('CPU')),
          )
        }

        const loadHand = async () => {
          if (this.handLandmarker) return this.handLandmarker
          const opts = (delegate: 'GPU' | 'CPU') => ({
            baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
            runningMode: 'VIDEO' as const,
            numHands: 1,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.5,
          })
          return vision.HandLandmarker.createFromOptions(fileset, opts('GPU')).catch(() =>
            vision.HandLandmarker.createFromOptions(fileset, opts('CPU')),
          )
        }

        const [faceRes, handRes] = await Promise.allSettled([loadFace(), loadHand()])
        if (faceRes.status === 'fulfilled') {
          this.faceLandmarker = faceRes.value
          this.state.faceReady = true
        }
        if (handRes.status === 'fulfilled') {
          this.handLandmarker = handRes.value
        }
        if (!this.faceLandmarker && !this.handLandmarker) {
          throw new Error('Could not initialize MediaPipe Face or Hand tracking.')
        }
      } else {
        this.state.faceReady = Boolean(this.faceLandmarker)
      }

      this.status = 'active'
      this.state.status = 'active'
      this.state.gestureLabel = 'Face Cam Active'
      this.lastVideoTime = -1
      this.headCalibSamples = 0
      this.headCalibSumYaw = 0
      this.headCalibSumPitch = 0
      this.leftWinkHold = 0
      this.rightWinkHold = 0
      this.winkCooldown = 0.4
      this.bothBlinkGuard = 0
      return { ok: true }
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : String(err)
      const friendly =
        rawMsg.toLowerCase().includes('permission') || rawMsg.toLowerCase().includes('denied')
          ? 'Camera permission denied — open Preview in a new tab or use WASD & Mouse!'
          : rawMsg.toLowerCase().includes('found') || rawMsg.toLowerCase().includes('device')
            ? 'No webcam detected — WASD & Mouse stay active!'
            : `Cam unavailable (${rawMsg.slice(0, 56)})`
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
    this.lastHandLandmarks = null
    this.lastFaceLandmarks = null
    this.wasPinching = false
    this.mouthWasOpen = false
    this.waveEnergy = 0
    this.smoothLeftBlink = 0
    this.smoothRightBlink = 0
    this.leftWinkHold = 0
    this.rightWinkHold = 0
    this.winkCooldown = 0
    this.bothBlinkGuard = 0
    this.winkDisplayTimer = 0
    this.winkDisplayText = 'Ready'

    Object.assign(this.state, {
      enabled: false,
      status: 'off',
      mode: this.mode,
      errorMessage: null,
      handVisible: false,
      fingerCount: 0,
      gesture: 'none' as HandGesture,
      gestureLabel: 'Cam Off',
      pinching: false,
      justPinched: false,
      scrubbing: false,
      hoovering: false,
      justSelectedTool: null,
      justTriggeredSense: false,
      waveIntensity: 0,
      faceVisible: false,
      mouthOpen: false,
      justOpenedMouth: false,
      mouthOpenness: 0,
      leftEyeClosed: 0,
      rightEyeClosed: 0,
      justWinkedToolDelta: 0,
      winkLabel: 'Ready',
      headTurnYaw: 0,
      headTurnPitch: 0,
      headLabel: '● Center',
    })

    if (this.previewCtx && this.previewCanvas) {
      this.previewCtx.clearRect(0, 0, this.previewCanvas.width, this.previewCanvas.height)
    }
  }

  /** Inject synthetic face + hand state (for automated Playwright verification without a physical webcam). */
  setSimulatedHand(patch: Partial<HandFrameState> | null): void {
    this.syntheticOverride = patch
    if (patch) {
      this.status = 'active'
      this.state.enabled = true
      this.state.status = 'active'
      this.state.faceReady = true
      this.state.errorMessage = null
    } else if (!this.stream) {
      this.disable()
    }
  }

  /** Step face (+ optional hand) tracking once per simulation step (called from Game.step). */
  update(dt: number): HandFrameState {
    this.pokeCooldown = Math.max(0, this.pokeCooldown - dt)
    this.winkCooldown = Math.max(0, this.winkCooldown - dt)
    this.bothBlinkGuard = Math.max(0, this.bothBlinkGuard - dt)
    this.winkDisplayTimer = Math.max(0, this.winkDisplayTimer - dt)
    if (this.winkDisplayTimer <= 0) this.winkDisplayText = 'Ready'

    this.state.justPinched = false
    this.state.justSelectedTool = null
    this.state.justTriggeredSense = false
    this.state.justOpenedMouth = false
    this.state.justWinkedToolDelta = 0
    this.state.mode = this.mode

    if (this.syntheticOverride) {
      const ov = this.syntheticOverride
      const cx = ov.cursorX ?? this.state.cursorX
      const cy = ov.cursorY ?? this.state.cursorY
      const pinchingNow = Boolean(ov.pinching)
      this.state.enabled = true
      this.state.status = 'active'
      this.state.faceReady = true
      this.state.handVisible = ov.handVisible ?? false
      this.state.fingerCount = ov.fingerCount ?? 0
      this.state.cursorX = cx
      this.state.cursorY = cy
      this.state.ndcX = cx * 2 - 1
      this.state.ndcY = -(cy * 2 - 1)
      this.state.pinching = pinchingNow
      this.state.justPinched = ov.justPinched ?? (pinchingNow && !this.wasPinching)
      this.state.scrubbing = Boolean(ov.scrubbing)
      this.state.hoovering = Boolean(ov.hoovering)
      this.state.justSelectedTool = ov.justSelectedTool ?? null
      this.state.justTriggeredSense = Boolean(ov.justTriggeredSense)
      this.state.waveIntensity = ov.waveIntensity ?? (ov.scrubbing ? 0.85 : 0)

      // Simulated Face Controls (Left/Right Eye Wink + Mouth Open Use Tool + Head Rotation)
      this.state.faceVisible = ov.faceVisible ?? false
      const mouthNow = Boolean(ov.mouthOpen)
      this.state.mouthOpen = mouthNow
      this.state.justOpenedMouth = ov.justOpenedMouth ?? (mouthNow && !this.mouthWasOpen)
      this.state.mouthOpenness = ov.mouthOpenness ?? (this.state.mouthOpen ? 0.68 : 0.04)
      this.mouthWasOpen = mouthNow

      const leftBlink = ov.leftEyeClosed ?? 0
      const rightBlink = ov.rightEyeClosed ?? 0
      this.state.leftEyeClosed = leftBlink
      this.state.rightEyeClosed = rightBlink
      if (ov.justWinkedToolDelta !== undefined) {
        this.state.justWinkedToolDelta = ov.justWinkedToolDelta
        if (ov.justWinkedToolDelta === -1) {
          this.winkDisplayText = 'Left ←'
          this.winkDisplayTimer = 0.65
        } else if (ov.justWinkedToolDelta === 1) {
          this.winkDisplayText = 'Right →'
          this.winkDisplayTimer = 0.65
        }
      } else if (this.state.faceVisible) {
        this.evaluateEyeWink(leftBlink, rightBlink, dt)
      }
      this.state.winkLabel = ov.winkLabel ?? this.winkDisplayText

      this.state.headTurnYaw = this.state.headLookEnabled ? (ov.headTurnYaw ?? 0) : 0
      this.state.headTurnPitch = this.state.headLookEnabled ? (ov.headTurnPitch ?? 0) : 0
      this.state.headLabel =
        ov.headLabel ??
        (!this.state.headLookEnabled
          ? 'Off'
          : this.state.headTurnYaw < -0.15
            ? '◀ Turn Left'
            : this.state.headTurnYaw > 0.15
              ? 'Turn Right ▶'
              : this.state.headTurnPitch < -0.15
                ? '▲ Look Up'
                : this.state.headTurnPitch > 0.15
                  ? '▼ Look Down'
                  : '● Center')

      const g: HandGesture =
        ov.gesture ??
        (pinchingNow
          ? 'pinch'
          : this.state.justWinkedToolDelta === -1
            ? 'wink_left'
            : this.state.justWinkedToolDelta === 1
              ? 'wink_right'
              : this.state.mouthOpen
                ? 'mouth_use'
                : this.state.handVisible
                  ? 'point'
                  : this.state.faceVisible
                    ? 'face_ready'
                    : 'none')
      this.state.gesture = g
      this.state.gestureLabel = ov.gestureLabel ?? gestureDisplayName(g)

      this.wasPinching = pinchingNow
      this.drawPreview(null, null)
      return this.state
    }

    if (this.status !== 'active' || !this.video) {
      return this.state
    }

    if (this.video.readyState >= 2 && this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime
      const nowMs = performance.now()

      if (this.faceLandmarker) {
        try {
          const faceRes = this.faceLandmarker.detectForVideo(this.video, nowMs)
          const flm = faceRes.faceLandmarks?.[0] ?? null
          const blend = faceRes.faceBlendshapes?.[0]?.categories ?? null
          this.lastFaceLandmarks = flm
          this.processFaceLandmarks(flm, blend, dt)
        } catch {
          // Skip transient face frame error
        }
      }

      // Only run optional Hand tracking when Finger Pop or Hybrid mode is selected (saves CPU & avoids noise in Face Aim mode!)
      if (this.handLandmarker && this.mode !== 'air') {
        try {
          const handRes = this.handLandmarker.detectForVideo(this.video, nowMs + 1)
          const lm = handRes.landmarks?.[0] ?? null
          this.lastHandLandmarks = lm
          this.processHandLandmarks(lm, dt)
        } catch {
          // Skip transient camera frame error
        }
      } else {
        this.lastHandLandmarks = null
        this.state.handVisible = false
        this.state.pinching = false
        this.state.scrubbing = false
        this.state.hoovering = false
        this.wasPinching = false
      }

      // Update unified primary status label cleanly
      if (!this.state.handVisible) {
        if (this.winkDisplayTimer > 0 && this.winkDisplayText === 'Left ←') {
          this.state.gesture = 'wink_left'
        } else if (this.winkDisplayTimer > 0 && this.winkDisplayText === 'Right →') {
          this.state.gesture = 'wink_right'
        } else if (this.state.faceVisible && this.state.mouthOpen) {
          this.state.gesture = 'mouth_use'
        } else if (this.state.faceVisible) {
          this.state.gesture = 'face_ready'
        } else {
          this.state.gesture = 'none'
        }
        this.state.gestureLabel = gestureDisplayName(this.state.gesture)
      }

      this.drawPreview(this.lastHandLandmarks, this.lastFaceLandmarks)
    }

    return this.state
  }

  /**
   * Evaluate intentional single-eye wink vs natural both-eyes blink.
   * - Both eyes closed simultaneously -> natural blink (ignored + 0.22s guard against staggered reopening)
   * - Left eye closed while right eye stays open for >= 0.085s -> Previous Tool (-1)
   * - Right eye closed while left eye stays open for >= 0.085s -> Next Tool (+1)
   */
  private evaluateEyeWink(leftClosed: number, rightClosed: number, dt: number): void {
    const bothClosed = leftClosed >= 0.42 && rightClosed >= 0.42
    if (bothClosed) {
      this.leftWinkHold = 0
      this.rightWinkHold = 0
      this.bothBlinkGuard = 0.22
      if (this.winkDisplayTimer <= 0) this.winkDisplayText = 'Blink'
      return
    }

    if (this.bothBlinkGuard > 0 || this.winkCooldown > 0) {
      this.leftWinkHold = 0
      this.rightWinkHold = 0
      return
    }

    const leftWinking = leftClosed >= 0.46 && rightClosed <= 0.30 && leftClosed - rightClosed >= 0.2
    const rightWinking = rightClosed >= 0.46 && leftClosed <= 0.30 && rightClosed - leftClosed >= 0.2

    if (leftWinking) {
      this.leftWinkHold += dt
      this.rightWinkHold = 0
      if (this.leftWinkHold >= 0.085) {
        this.state.justWinkedToolDelta = -1
        this.winkCooldown = 0.56
        this.leftWinkHold = 0
        this.winkDisplayText = 'Left ←'
        this.winkDisplayTimer = 0.7
      }
    } else if (rightWinking) {
      this.rightWinkHold += dt
      this.leftWinkHold = 0
      if (this.rightWinkHold >= 0.085) {
        this.state.justWinkedToolDelta = 1
        this.winkCooldown = 0.56
        this.rightWinkHold = 0
        this.winkDisplayText = 'Right →'
        this.winkDisplayTimer = 0.7
      }
    } else {
      this.leftWinkHold = Math.max(0, this.leftWinkHold - dt * 2.5)
      this.rightWinkHold = Math.max(0, this.rightWinkHold - dt * 2.5)
    }
  }

  private processHandLandmarks(lm: Landmark[] | null, dt: number): void {
    if (!lm || lm.length < 21) {
      this.state.handVisible = false
      this.state.fingerCount = 0
      this.state.pinching = false
      this.state.scrubbing = false
      this.state.hoovering = false
      this.state.waveIntensity = 0
      this.wasPinching = false
      this.waveEnergy = Math.max(0, this.waveEnergy - dt * 4)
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

    // Mirrored index-fingertip cursor (0..1)
    const rawX = clamp(1 - indexTip.x, 0.02, 0.98)
    const rawY = clamp(indexTip.y, 0.02, 0.98)
    const alpha = 0.44
    this.smoothX += (rawX - this.smoothX) * alpha
    this.smoothY += (rawY - this.smoothY) * alpha
    this.state.cursorX = this.smoothX
    this.state.cursorY = this.smoothY
    this.state.ndcX = this.smoothX * 2 - 1
    this.state.ndcY = -(this.smoothY * 2 - 1)

    const palmSize = Math.max(0.055, dist2(wrist, middleMcp))

    // Palm motion speed for optional open-hand wave scrubbing
    const palmX = 1 - middleMcp.x
    const palmY = middleMcp.y
    const safeDt = Math.max(0.012, dt)
    const palmSpeed = Math.hypot(palmX - this.prevPalmX, palmY - this.prevPalmY) / safeDt
    this.prevPalmX = palmX
    this.prevPalmY = palmY

    const isExtended = (tip: Landmark, pip: Landmark) =>
      dist2(tip, wrist) > dist2(pip, wrist) * 1.1 && tip.y < pip.y + palmSize * 0.08
    const indexUp = isExtended(indexTip, indexPip)
    const middleUp = isExtended(middleTip, middlePip)
    const ringUp = isExtended(ringTip, ringPip)
    const pinkyUp = isExtended(pinkyTip, pinkyPip)
    const nonThumbCount = Number(indexUp) + Number(middleUp) + Number(ringUp) + Number(pinkyUp)

    // Pinch detection (Thumb + Index tips close together)
    const pinchDist = dist2(thumbTip, indexTip)
    const pinchThresh = this.wasPinching ? palmSize * 0.42 : palmSize * 0.33
    const pinchingNow = pinchDist < pinchThresh

    // Forward fingertip poke (quick push toward webcam in Finger Pop mode)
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

    // Optional open-hand wave scrubbing (only in Hybrid mode)
    if (this.mode === 'hybrid' && nonThumbCount >= 4 && !pinchingNow) {
      const targetWave = palmSpeed > 0.36 ? Math.min(1, (palmSpeed - 0.22) / 1.35) : 0
      this.waveEnergy = Math.max(targetWave, this.waveEnergy - dt * 2.4)
    } else {
      this.waveEnergy = Math.max(0, this.waveEnergy - dt * 4.5)
    }

    const scrubbing = this.mode === 'hybrid' && nonThumbCount >= 4 && this.waveEnergy > 0.18
    const gesture: HandGesture = pinchingNow || pokedForward ? 'pinch' : scrubbing ? 'scrub_wave' : 'point'

    this.state.fingerCount = nonThumbCount
    this.state.gesture = gesture
    this.state.gestureLabel = gestureDisplayName(gesture)
    this.state.pinching = pinchingNow
    this.state.justPinched = (pinchingNow && !this.wasPinching) || pokedForward
    this.state.scrubbing = scrubbing
    this.state.hoovering = false
    this.state.waveIntensity = this.waveEnergy

    this.wasPinching = pinchingNow
  }

  private processFaceLandmarks(lm: Landmark[] | null, blendshapes: BlendshapeCategory[] | null, dt: number): void {
    if (!lm || lm.length < 455) {
      this.state.faceVisible = false
      this.state.mouthOpen = false
      this.state.justOpenedMouth = false
      this.state.mouthOpenness = 0
      this.state.leftEyeClosed = 0
      this.state.rightEyeClosed = 0
      this.state.winkLabel = 'No Face'
      this.state.headTurnYaw = 0
      this.state.headTurnPitch = 0
      this.state.headLabel = this.state.headLookEnabled ? 'No Face' : 'Off'
      this.mouthWasOpen = false
      this.leftWinkHold = 0
      this.rightWinkHold = 0
      return
    }

    this.state.faceVisible = true

    // 1. Mouth Open -> Use Active Tool / Mouth Closed -> Stop immediately!
    const upperLip = lm[13]
    const lowerLip = lm[14]
    const forehead = lm[10]
    const chin = lm[152]
    const faceH = Math.max(0.08, Math.hypot(forehead.x - chin.x, forehead.y - chin.y))
    const lipRatio = Math.hypot(upperLip.x - lowerLip.x, upperLip.y - lowerLip.y) / faceH

    const jawBlend = blendshapes?.find(c => c.categoryName === 'jawOpen')?.score ?? 0
    const rawOpenness = clamp(Math.max(jawBlend, (lipRatio - 0.015) * 4.5), 0, 1)
    this.smoothMouth += (rawOpenness - this.smoothMouth) * 0.42
    this.state.mouthOpenness = this.smoothMouth

    const openNow = this.mouthWasOpen ? this.smoothMouth >= 0.16 : this.smoothMouth >= 0.27
    this.state.justOpenedMouth = openNow && !this.mouthWasOpen
    this.mouthWasOpen = openNow
    this.state.mouthOpen = openNow

    // 2. Left Eye Wink (Prev Tool) / Right Eye Wink (Next Tool) — ignores natural two-eye blinks!
    // Anatomical Left Eye landmarks (362 inner, 263 outer, 386/385 upper, 374/380 lower)
    const leftEyeWidth = Math.max(0.015, dist2(lm[263], lm[362]))
    const leftEar = (dist2(lm[386], lm[374]) + dist2(lm[385], lm[380])) / (2 * leftEyeWidth)
    const leftEarClosed = clamp((0.25 - leftEar) / 0.13, 0, 1)

    // Anatomical Right Eye landmarks (33 outer, 133 inner, 159/160 upper, 145/144 lower)
    const rightEyeWidth = Math.max(0.015, dist2(lm[33], lm[133]))
    const rightEar = (dist2(lm[159], lm[145]) + dist2(lm[160], lm[144])) / (2 * rightEyeWidth)
    const rightEarClosed = clamp((0.25 - rightEar) / 0.13, 0, 1)

    const leftBlend = blendshapes?.find(c => c.categoryName === 'eyeBlinkLeft')?.score
    const rightBlend = blendshapes?.find(c => c.categoryName === 'eyeBlinkRight')?.score

    const leftRaw = leftBlend !== undefined ? leftBlend * 0.82 + leftEarClosed * 0.18 : leftEarClosed
    const rightRaw = rightBlend !== undefined ? rightBlend * 0.82 + rightEarClosed * 0.18 : rightEarClosed

    this.smoothLeftBlink += (leftRaw - this.smoothLeftBlink) * 0.58
    this.smoothRightBlink += (rightRaw - this.smoothRightBlink) * 0.58
    this.state.leftEyeClosed = this.smoothLeftBlink
    this.state.rightEyeClosed = this.smoothRightBlink

    this.evaluateEyeWink(this.smoothLeftBlink, this.smoothRightBlink, dt)
    this.state.winkLabel = this.winkDisplayText

    // 3. Head Rotation -> Smooth Camera Yaw (Left/Right) & Pitch (Up/Down)
    const nose = lm[1]
    const leftCheek = lm[234] // raw left side of camera frame (user's physical right ear/cheek)
    const rightCheek = lm[454] // raw right side of camera frame (user's physical left ear/cheek)
    const faceW = Math.max(0.08, Math.hypot(rightCheek.x - leftCheek.x, rightCheek.y - leftCheek.y))
    const midCheekX = (leftCheek.x + rightCheek.x) * 0.5
    const midFaceY = (forehead.y + chin.y) * 0.5

    // Turning physical head LEFT moves nose toward raw RIGHT (+x), so negate for -yaw = left, +yaw = right
    const rawYaw = -((nose.x - midCheekX) / faceW) * 2.2
    const rawPitch = ((nose.y - midFaceY) / faceH) * 2.2

    if (this.headCalibSamples < 6) {
      this.headCalibSumYaw += rawYaw
      this.headCalibSumPitch += rawPitch
      this.headCalibSamples += 1
      this.baseHeadYaw = this.headCalibSumYaw / this.headCalibSamples
      this.baseHeadPitch = this.headCalibSumPitch / this.headCalibSamples
      this.smoothRawYaw = rawYaw
      this.smoothRawPitch = rawPitch
    } else {
      this.smoothRawYaw += (rawYaw - this.smoothRawYaw) * 0.32
      this.smoothRawPitch += (rawPitch - this.smoothRawPitch) * 0.32
    }

    if (!this.state.headLookEnabled) {
      this.state.headTurnYaw = 0
      this.state.headTurnPitch = 0
      this.state.headLabel = 'Off'
      return
    }

    const relYaw = this.smoothRawYaw - this.baseHeadYaw
    const relPitch = this.smoothRawPitch - this.baseHeadPitch
    const turnYaw = applyDeadzone(relYaw, 0.14, 0.52)
    const turnPitch = applyDeadzone(relPitch, 0.13, 0.44)

    this.state.headTurnYaw = turnYaw
    this.state.headTurnPitch = turnPitch

    if (Math.abs(turnYaw) >= Math.abs(turnPitch) && Math.abs(turnYaw) > 0.08) {
      this.state.headLabel = turnYaw < 0 ? '◀ Turn Left' : 'Turn Right ▶'
    } else if (Math.abs(turnPitch) > 0.08) {
      this.state.headLabel = turnPitch < 0 ? '▲ Look Up' : '▼ Look Down'
    } else {
      this.state.headLabel = '● Center'
    }
  }

  private drawPreview(handLm: Landmark[] | null, faceLm: Landmark[] | null): void {
    const canvas = this.previewCanvas
    const ctx = this.previewCtx
    if (!canvas || !ctx) return
    const w = canvas.width
    const h = canvas.height

    ctx.save()
    ctx.clearRect(0, 0, w, h)

    if (this.video && this.video.readyState >= 2) {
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

    // Draw live Eyes (wink feedback), Mouth (tool use), and Nose (head aim) overlays!
    if (faceLm && faceLm.length >= 455) {
      const drawEye = (outer: Landmark, inner: Landmark, top: Landmark, bot: Landmark, closed: number, otherClosed: number) => {
        const ex = (1 - (outer.x + inner.x) * 0.5) * w
        const ey = ((top.y + bot.y) * 0.5) * h
        const erx = Math.max(6, Math.abs(outer.x - inner.x) * w * 0.55)
        const ery = Math.max(2.2, Math.abs(bot.y - top.y) * h * 0.75)
        const isWinking = closed >= 0.46 && otherClosed <= 0.30
        const isBoth = closed >= 0.42 && otherClosed >= 0.42
        ctx.strokeStyle = isWinking ? '#ffd464' : isBoth ? 'rgba(180, 180, 200, 0.45)' : 'rgba(94, 232, 222, 0.65)'
        ctx.lineWidth = isWinking ? 2.6 : 1.4
        ctx.beginPath()
        if (isWinking) {
          ctx.moveTo(ex - erx, ey)
          ctx.quadraticCurveTo(ex, ey + 4, ex + erx, ey)
        } else {
          ctx.ellipse(ex, ey, erx, ery, 0, 0, Math.PI * 2)
        }
        ctx.stroke()
      }
      // Left eye (user's left) and Right eye (user's right)
      drawEye(faceLm[263], faceLm[362], faceLm[386], faceLm[374], this.state.leftEyeClosed, this.state.rightEyeClosed)
      drawEye(faceLm[33], faceLm[133], faceLm[159], faceLm[145], this.state.rightEyeClosed, this.state.leftEyeClosed)

      const upper = faceLm[13]
      const lower = faceLm[14]
      const leftMouth = faceLm[61]
      const rightMouth = faceLm[291]
      const mx = (1 - (upper.x + lower.x) * 0.5) * w
      const my = ((upper.y + lower.y) * 0.5) * h
      const mrx = Math.max(7, Math.abs(rightMouth.x - leftMouth.x) * w * 0.55)
      const mry = Math.max(3.5, Math.abs(lower.y - upper.y) * h * 0.8 + (this.state.mouthOpen ? 4 : 1))
      ctx.strokeStyle = this.state.mouthOpen ? '#7ce696' : 'rgba(255, 247, 234, 0.45)'
      ctx.lineWidth = this.state.mouthOpen ? 2.5 : 1.5
      ctx.beginPath()
      ctx.ellipse(mx, my, mrx, mry, 0, 0, Math.PI * 2)
      ctx.stroke()

      const nose = faceLm[1]
      ctx.fillStyle = Math.abs(this.state.headTurnYaw) > 0.08 || Math.abs(this.state.headTurnPitch) > 0.08 ? '#ffd464' : '#5ee8de'
      ctx.beginPath()
      ctx.arc((1 - nose.x) * w, nose.y * h, 3.2, 0, Math.PI * 2)
      ctx.fill()
    }

    // Draw optional Hand skeleton in Finger Pop / Hybrid modes
    if (handLm && handLm.length >= 21) {
      ctx.strokeStyle = this.state.pinching ? '#ffd464' : this.state.scrubbing ? '#7ce696' : '#5ee8de'
      ctx.lineWidth = 2
      ctx.beginPath()
      for (const [a, b] of HAND_BONES) {
        ctx.moveTo((1 - handLm[a].x) * w, handLm[a].y * h)
        ctx.lineTo((1 - handLm[b].x) * w, handLm[b].y * h)
      }
      ctx.stroke()
      for (let i = 0; i < handLm.length; i += 1) {
        const px = (1 - handLm[i].x) * w
        const py = handLm[i].y * h
        ctx.fillStyle = i === 8 || i === 4 ? '#ffd464' : '#ffffff'
        ctx.beginPath()
        ctx.arc(px, py, i === 8 ? 3.8 : 2, 0, Math.PI * 2)
        ctx.fill()
      }
    } else if (this.syntheticOverride && this.state.handVisible) {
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

    // Crisp top corner overlays: Eye Wink badge (left) + Mouth Tool Use badge (right)
    if (this.state.faceVisible) {
      const winkActive = this.winkDisplayTimer > 0 && (this.winkDisplayText === 'Left ←' || this.winkDisplayText === 'Right →')
      ctx.fillStyle = winkActive ? 'rgba(94, 232, 222, 0.92)' : 'rgba(20, 14, 28, 0.74)'
      ctx.fillRect(5, 5, 62, 18)
      ctx.fillStyle = winkActive ? '#121a14' : '#5ee8de'
      ctx.font = 'bold 10px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(winkActive ? this.winkDisplayText.toUpperCase() : 'WINK OK', 36, 17.5)

      ctx.fillStyle = this.state.mouthOpen ? 'rgba(255, 212, 100, 0.92)' : 'rgba(20, 14, 28, 0.72)'
      ctx.fillRect(w - 60, 5, 55, 18)
      ctx.fillStyle = this.state.mouthOpen ? '#121a14' : '#fff7ea'
      ctx.font = 'bold 10px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(this.state.mouthOpen ? 'USE' : 'IDLE', w - 32.5, 17.5)
    }

    ctx.restore()
  }

  getLastLandmarks(): Landmark[] | null {
    return this.lastHandLandmarks
  }
}
