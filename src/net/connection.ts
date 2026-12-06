import { PING_INTERVAL_MS, PROTOCOL_BUILD, type ClientMessage, type ServerMessage } from './protocol'

export type BootstrapConfig = {
  version: number
  build: string
  signalingUrl: string
}

export type ConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed' | 'unavailable'

const ENDPOINT_RE = /^wss:\/\/[^/@?#:]+(:[0-9]+)?\/ws$|^ws:\/\/(127\.0\.0\.1|localhost|\[::1\])(:[0-9]+)?\/ws$/

export async function loadMultiplayerBootstrap(): Promise<{ ok: true; config: BootstrapConfig } | { ok: false; reason: string }> {
  try {
    const res = await fetch('./multiplayer/bootstrap.json', { cache: 'no-store' })
    if (!res.ok) {
      return { ok: false, reason: 'Multiplayer bootstrap configuration is unavailable.' }
    }
    const data = (await res.json()) as Partial<BootstrapConfig>
    const url = typeof data.signalingUrl === 'string' ? data.signalingUrl.trim() : ''
    if (!url || !ENDPOINT_RE.test(url)) {
      return {
        ok: false,
        reason:
          'Online Co-op server is not hosted yet. Provision a Manus Cloud Computer to deploy the Tidy Mansion co-op WebSocket server — Solo Play is ready right now!',
      }
    }
    return {
      ok: true,
      config: {
        version: data.version ?? 1,
        build: data.build ?? PROTOCOL_BUILD,
        signalingUrl: url,
      },
    }
  } catch {
    return {
      ok: false,
      reason: 'Could not load multiplayer configuration. Check network or play Solo!',
    }
  }
}

export type ConnectionHandlers = {
  onState(state: ConnectionState, detail?: string): void
  onMessage(msg: ServerMessage): void
}

/**
 * Resilient WebSocket connection with 1 Hz ping/pong RTT tracking and automatic resume reconnect.
 */
export class CoopConnection {
  private ws?: WebSocket
  private pingTimer = 0
  private reconnectTimer = 0
  private closedByUser = false
  private url = ''
  private roomCode = ''
  private resumeToken = ''
  rttMs = 60

  constructor(private readonly handlers: ConnectionHandlers) {}

  connect(url: string, roomCode: string, resumeToken = ''): void {
    this.close()
    this.closedByUser = false
    this.url = url
    this.roomCode = roomCode
    this.resumeToken = resumeToken
    this.openSocket(false)
  }

  setResumeToken(token: string, roomCode: string): void {
    this.resumeToken = token
    this.roomCode = roomCode
  }

  send(msg: ClientMessage): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false
    this.ws.send(JSON.stringify(msg))
    return true
  }

  close(): void {
    this.closedByUser = true
    window.clearInterval(this.pingTimer)
    window.clearTimeout(this.reconnectTimer)
    this.pingTimer = 0
    this.reconnectTimer = 0
    if (this.ws) {
      this.ws.onopen = null
      this.ws.onmessage = null
      this.ws.onerror = null
      this.ws.onclose = null
      try {
        this.ws.close(1000, 'client_leave')
      } catch {
        // Ignore already-closed sockets
      }
      this.ws = undefined
    }
  }

  private openSocket(isReconnect: boolean): void {
    this.handlers.onState(isReconnect ? 'reconnecting' : 'connecting')
    let ws: WebSocket
    try {
      ws = new WebSocket(this.url)
    } catch {
      this.handlers.onState('closed', 'Could not open co-op server connection.')
      return
    }
    this.ws = ws

    ws.onopen = () => {
      this.handlers.onState('connected')
      this.send({
        type: 'join',
        room: this.roomCode || undefined,
        build: PROTOCOL_BUILD,
        resume_token: this.resumeToken || undefined,
      })
      window.clearInterval(this.pingTimer)
      this.pingTimer = window.setInterval(() => {
        this.send({ type: 'ping', t: Date.now() })
      }, PING_INTERVAL_MS)
    }

    ws.onmessage = ev => {
      if (typeof ev.data !== 'string') return
      let msg: ServerMessage
      try {
        msg = JSON.parse(ev.data) as ServerMessage
      } catch {
        return
      }
      if (msg.type === 'pong' && typeof msg.t === 'number') {
        const sample = Math.max(4, Math.min(1000, Date.now() - msg.t))
        this.rttMs = this.rttMs * 0.7 + sample * 0.3
        return
      }
      this.handlers.onMessage(msg)
    }

    ws.onerror = () => {
      // Handled cleanly in onclose
    }

    ws.onclose = ev => {
      window.clearInterval(this.pingTimer)
      this.pingTimer = 0
      if (this.closedByUser) {
        this.handlers.onState('closed')
        return
      }
      if (ev.code === 4001 || ev.code === 4003) {
        this.handlers.onState('closed', ev.reason || 'Room rejected connection.')
        return
      }
      this.handlers.onState('reconnecting', 'Connection lost — rejoining room...')
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = window.setTimeout(() => {
        if (!this.closedByUser) this.openSocket(true)
      }, 1400)
    }
  }
}
