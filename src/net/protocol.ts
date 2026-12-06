import type { CleaningTool, ItemCategory, ZoneId } from '../game/rooms'

export const PROTOCOL_BUILD = 'tidy-mansion-v1'
export const MAX_PLAYERS = 4
export const POSE_HZ = 30
export const PING_INTERVAL_MS = 1000
export const SEAT_IDS = ['p1', 'p2', 'p3', 'p4'] as const

export type SeatId = (typeof SEAT_IDS)[number]
export type PlayerRole = SeatId | 'spectator'

export type CoopPose = {
  seq: number
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  tool: CleaningTool
  acting: boolean
  holding: ItemCategory | null
  lat: number
}

export type PropSyncState = {
  state: 'floor' | 'held' | 'placed'
  holder: SeatId | null
  zone: ZoneId | null
  x: number
  z: number
}

export type SeatSnapshot = {
  seat: SeatId
  connected: boolean
  x: number
  z: number
  yaw: number
  tool: CleaningTool
}

export type RoomSnapshot = {
  roomIndex: number
  teamScore: number
  learnedRules: ItemCategory[]
  stains: Record<string, number>
  dusts: Record<string, number>
  trashDone: string[]
  fixesDone: string[]
  poppables?: Record<string, { mask: number; state: 'unpopped' | 'ready' | 'held' | 'done'; holder: SeatId | null; x: number; z: number }>
  props: Record<string, PropSyncState>
  seats: SeatSnapshot[]
}

export type CoopAction =
  | { type: 'scrub'; id: string; amount: number; u: number; v: number }
  | { type: 'vacuum'; id: string; amount: number }
  | { type: 'trash'; id: string }
  | { type: 'fix'; id: string }
  | { type: 'pop_bubble'; id: string; bubbleIndex: number }
  | { type: 'pick_poppable'; id: string }
  | { type: 'drop_poppable'; id: string; x: number; z: number }
  | { type: 'finish_poppable'; id: string; zone?: ZoneId }
  | { type: 'pick'; id: string }
  | { type: 'drop'; id: string; x: number; z: number }
  | { type: 'place'; id: string; zone: ZoneId }
  | { type: 'next_room' }
  | { type: 'restart_run' }

export type CoopPatch =
  | { kind: 'scrub'; id: string; progress: number; u: number; v: number; cleaned: boolean; by: SeatId; teamScore: number }
  | { kind: 'vacuum'; id: string; progress: number; cleaned: boolean; by: SeatId; teamScore: number }
  | { kind: 'trash'; id: string; by: SeatId; teamScore: number }
  | { kind: 'fix'; id: string; by: SeatId; teamScore: number }
  | { kind: 'pop_bubble'; id: string; bubbleIndex: number; mask: number; allPopped: boolean; by: SeatId; teamScore: number }
  | { kind: 'pick_poppable'; id: string; by: SeatId }
  | { kind: 'drop_poppable'; id: string; x: number; z: number; by: SeatId }
  | { kind: 'finish_poppable'; id: string; zone?: ZoneId; by: SeatId; teamScore: number }
  | { kind: 'pick'; id: string; by: SeatId }
  | { kind: 'drop'; id: string; x: number; z: number; by: SeatId }
  | { kind: 'place'; id: string; zone: ZoneId; category: ItemCategory; taught: boolean; by: SeatId; teamScore: number }
  | { kind: 'room_change'; snapshot: RoomSnapshot }

export type ServerMessage =
  | {
      type: 'welcome'
      room: string
      role: PlayerRole
      build: string
      resume_token: string
      seats_connected: SeatId[]
      spectators: number
      spawn: [number, number, number, number]
      snapshot: RoomSnapshot
    }
  | {
      type: 'roster'
      seats_connected: SeatId[]
      spectators: number
      joined?: PlayerRole
      left?: PlayerRole
    }
  | {
      type: 'pose'
      from: SeatId
      pose: CoopPose
    }
  | {
      type: 'patch'
      patch: CoopPatch
    }
  | {
      type: 'pong'
      t: number
      server_t: number
    }
  | {
      type: 'error'
      code: string
      message: string
    }

export type ClientMessage =
  | { type: 'join'; room?: string; build: string; resume_token?: string }
  | { type: 'pose'; pose: CoopPose }
  | { type: 'action'; action: CoopAction }
  | { type: 'ping'; t: number }

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
}

export function isValidSeat(v: unknown): v is SeatId {
  return typeof v === 'string' && (SEAT_IDS as readonly string[]).includes(v)
}

export function isValidTool(v: unknown): v is CleaningTool {
  return v === 'wipes' || v === 'hoover' || v === 'trash' || v === 'hands'
}

export function clampFinite(n: unknown, min: number, max: number, fallback = 0): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

/**
 * Present-time dead-reckoning pose smoother for remote first-person co-op teammates.
 * Projects remote cleaner positions forward by bounded latency with exponential error decay
 * and hard snaps beyond `snapDistance` (on room changes / teleports).
 */
export class RemoteTrack {
  x = 0
  y = 0
  z = 0
  yaw = 0
  pitch = 0
  tool: CleaningTool = 'wipes'
  acting = false
  holding: ItemCategory | null = null
  initialized = false

  private targetX = 0
  private targetZ = 0
  private vx = 0
  private vz = 0
  private targetYaw = 0
  private targetPitch = 0
  private lastSampleMs = 0
  private lastSeq = -1

  constructor(
    private readonly smoothTime = 0.065,
    private readonly maxLeadSec = 0.2,
    private readonly snapDistance = 1.8,
  ) {}

  reset(x: number, z: number, yaw: number, tool: CleaningTool = 'wipes'): void {
    this.x = x
    this.z = z
    this.targetX = x
    this.targetZ = z
    this.vx = 0
    this.vz = 0
    this.yaw = yaw
    this.targetYaw = yaw
    this.pitch = 0
    this.targetPitch = 0
    this.tool = tool
    this.acting = false
    this.holding = null
    this.lastSeq = -1
    this.lastSampleMs = 0
    this.initialized = true
  }

  ingest(pose: CoopPose, nowMs: number, oneWayLatencySec: number): void {
    if (pose.seq <= this.lastSeq && this.initialized) return
    const lead = Math.max(0, Math.min(this.maxLeadSec, oneWayLatencySec + clampFinite(pose.lat, 0, 0.2, 0)))

    if (this.initialized && this.lastSampleMs > 0) {
      const dt = (nowMs - this.lastSampleMs) / 1000
      if (dt > 0.008 && dt < 0.6) {
        this.vx = clampFinite((pose.x - this.targetX) / dt, -8, 8, 0)
        this.vz = clampFinite((pose.z - this.targetZ) / dt, -8, 8, 0)
      } else {
        this.vx = 0
        this.vz = 0
      }
    }

    this.targetX = pose.x + this.vx * lead
    this.targetZ = pose.z + this.vz * lead
    this.y = pose.y
    this.targetYaw = pose.yaw
    this.targetPitch = pose.pitch
    this.tool = pose.tool
    this.acting = pose.acting
    this.holding = pose.holding
    this.lastSeq = pose.seq
    this.lastSampleMs = nowMs

    if (!this.initialized || Math.hypot(this.targetX - this.x, this.targetZ - this.z) > this.snapDistance) {
      this.x = this.targetX
      this.z = this.targetZ
      this.yaw = this.targetYaw
      this.pitch = this.targetPitch
      this.initialized = true
    }
  }

  step(dt: number): void {
    if (!this.initialized) return
    const alpha = 1 - Math.exp(-dt / Math.max(0.01, this.smoothTime))
    this.x += (this.targetX - this.x) * alpha
    this.z += (this.targetZ - this.z) * alpha
    let dyaw = this.targetYaw - this.yaw
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw))
    this.yaw += dyaw * alpha
    this.pitch += (this.targetPitch - this.pitch) * alpha
  }
}
