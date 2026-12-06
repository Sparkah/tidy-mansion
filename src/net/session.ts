import { CoopConnection, loadMultiplayerBootstrap, type ConnectionState } from './connection'
import {
  normalizeRoomCode,
  POSE_HZ,
  RemoteTrack,
  type CoopAction,
  type CoopPatch,
  type CoopPose,
  type PlayerRole,
  type RoomSnapshot,
  type SeatId,
} from './protocol'

export type CoopSessionStatus = {
  active: boolean
  state: ConnectionState
  roomCode: string
  role: PlayerRole | null
  seatsConnected: SeatId[]
  spectators: number
  rttMs: number
  error: string
}

export type CoopCallbacks = {
  onStatus(status: CoopSessionStatus): void
  onWelcome(roomCode: string, role: PlayerRole, spawn: [number, number, number, number], snapshot: RoomSnapshot): void
  onPatch(patch: CoopPatch): void
}

const TOKEN_STORAGE_PREFIX = 'tidymansion:resume:'

/**
 * High-level Co-op session manager:
 * - Parses `?room=XXXXXX` from URL for 1-click invite links
 * - Uses tab-scoped `sessionStorage` resume tokens so two tabs on the same device get distinct seats!
 * - Throttles outbound player poses to 30 Hz
 * - Maintains `RemoteTrack` dead-reckoning predictors for every connected teammate.
 */
export class CoopSession {
  private readonly conn: CoopConnection
  private poseSeq = 0
  private poseTimer = 0
  readonly remoteTracks = new Map<SeatId, RemoteTrack>()

  status: CoopSessionStatus = {
    active: false,
    state: 'idle',
    roomCode: '',
    role: null,
    seatsConnected: [],
    spectators: 0,
    rttMs: 0,
    error: '',
  }

  constructor(private readonly cb: CoopCallbacks) {
    this.conn = new CoopConnection({
      onState: (state, detail) => {
        this.status.state = state
        this.status.error = detail ?? ''
        this.status.rttMs = Math.round(this.conn.rttMs)
        this.cb.onStatus({ ...this.status })
      },
      onMessage: msg => {
        if (msg.type === 'welcome') {
          this.status.active = true
          this.status.state = 'connected'
          this.status.roomCode = msg.room
          this.status.role = msg.role
          this.status.seatsConnected = msg.seats_connected
          this.status.spectators = msg.spectators
          this.status.error = ''
          this.conn.setResumeToken(msg.resume_token, msg.room)
          this.saveResumeToken(msg.room, msg.resume_token)
          this.syncRemoteRoster(msg.snapshot.seats, msg.role)
          this.cb.onStatus({ ...this.status })
          this.cb.onWelcome(msg.room, msg.role, msg.spawn, msg.snapshot)
          return
        }
        if (msg.type === 'roster') {
          this.status.seatsConnected = msg.seats_connected
          this.status.spectators = msg.spectators
          this.status.rttMs = Math.round(this.conn.rttMs)
          for (const seat of [...this.remoteTracks.keys()]) {
            if (!msg.seats_connected.includes(seat)) this.remoteTracks.delete(seat)
          }
          this.cb.onStatus({ ...this.status })
          return
        }
        if (msg.type === 'pose') {
          if (msg.from === this.status.role) return
          let track = this.remoteTracks.get(msg.from)
          if (!track) {
            track = new RemoteTrack()
            this.remoteTracks.set(msg.from, track)
          }
          track.ingest(msg.pose, performance.now(), (this.conn.rttMs * 0.5) / 1000)
          return
        }
        if (msg.type === 'patch') {
          if (msg.patch.kind === 'room_change') {
            this.syncRemoteRoster(msg.patch.snapshot.seats, this.status.role)
          }
          this.cb.onPatch(msg.patch)
          return
        }
        if (msg.type === 'error') {
          this.status.error = msg.message
          this.cb.onStatus({ ...this.status })
        }
      },
    })
  }

  get isConnected(): boolean {
    return this.status.active && this.status.state === 'connected'
  }

  get isSpectator(): boolean {
    return this.status.active && this.status.role === 'spectator'
  }

  get mySeat(): SeatId | null {
    return this.status.role && this.status.role !== 'spectator' ? this.status.role : null
  }

  /** Read `?room=XXXXXX` from current URL if player arrived via an invite link. */
  static readInviteRoomFromUrl(): string {
    try {
      const params = new URLSearchParams(window.location.search)
      return normalizeRoomCode(params.get('room') ?? '')
    } catch {
      return ''
    }
  }

  buildInviteUrl(): string {
    if (!this.status.roomCode) return window.location.href
    const u = new URL(window.location.href)
    u.searchParams.set('room', this.status.roomCode)
    return u.toString()
  }

  async joinRoom(rawCode = ''): Promise<{ ok: boolean; error?: string }> {
    const boot = await loadMultiplayerBootstrap()
    if (!boot.ok) {
      this.status = {
        active: false,
        state: 'unavailable',
        roomCode: '',
        role: null,
        seatsConnected: [],
        spectators: 0,
        rttMs: 0,
        error: boot.reason,
      }
      this.cb.onStatus({ ...this.status })
      return { ok: false, error: boot.reason }
    }

    const code = normalizeRoomCode(rawCode)
    const savedToken = code ? this.readResumeToken(code) : ''
    this.status = {
      active: true,
      state: 'connecting',
      roomCode: code,
      role: null,
      seatsConnected: [],
      spectators: 0,
      rttMs: 0,
      error: '',
    }
    this.cb.onStatus({ ...this.status })
    this.conn.connect(boot.config.signalingUrl, code, savedToken)
    return { ok: true }
  }

  leave(): void {
    this.conn.close()
    this.remoteTracks.clear()
    this.status = {
      active: false,
      state: 'idle',
      roomCode: '',
      role: null,
      seatsConnected: [],
      spectators: 0,
      rttMs: 0,
      error: '',
    }
    this.cb.onStatus({ ...this.status })
  }

  sendAction(action: CoopAction): void {
    if (!this.isConnected || this.isSpectator) return
    this.conn.send({ type: 'action', action })
  }

  step(dt: number, localPose?: Omit<CoopPose, 'seq' | 'lat'>): void {
    for (const track of this.remoteTracks.values()) {
      track.step(dt)
    }
    if (!this.isConnected || this.isSpectator || !localPose) return
    this.poseTimer += dt
    if (this.poseTimer >= 1 / POSE_HZ) {
      this.poseTimer = 0
      this.poseSeq += 1
      this.conn.send({
        type: 'pose',
        pose: {
          ...localPose,
          seq: this.poseSeq,
          lat: Number(((this.conn.rttMs * 0.5) / 1000).toFixed(3)),
        },
      })
    }
  }

  private syncRemoteRoster(seats: RoomSnapshot['seats'], myRole: PlayerRole | null): void {
    const activeSet = new Set<SeatId>()
    for (const s of seats) {
      if (!s.connected || s.seat === myRole) continue
      activeSet.add(s.seat)
      let track = this.remoteTracks.get(s.seat)
      if (!track) {
        track = new RemoteTrack()
        this.remoteTracks.set(s.seat, track)
      }
      if (!track.initialized) track.reset(s.x, s.z, s.yaw, s.tool)
    }
    for (const seat of [...this.remoteTracks.keys()]) {
      if (!activeSet.has(seat)) this.remoteTracks.delete(seat)
    }
  }

  private readResumeToken(room: string): string {
    try {
      return window.sessionStorage.getItem(TOKEN_STORAGE_PREFIX + room) ?? ''
    } catch {
      return ''
    }
  }

  private saveResumeToken(room: string, token: string): void {
    try {
      window.sessionStorage.setItem(TOKEN_STORAGE_PREFIX + room, token)
    } catch {
      // Ignore storage quota / privacy restrictions
    }
  }
}
