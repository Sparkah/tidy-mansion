import http from 'node:http'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { WebSocketServer, WebSocket } from 'ws'
import { CATEGORY_ZONES, ROOM_MANIFESTS } from './room_manifest.mjs'

const PROTOCOL_BUILD = 'tidy-mansion-v1'
const SEAT_IDS = ['p1', 'p2', 'p3', 'p4']
const VALID_TOOLS = new Set(['wipes', 'hoover', 'trash', 'hands'])
const MAX_ROOMS = 64
const MAX_SPECTATORS = 8
const RECONNECT_GRACE_MS = 60_000
const IDLE_TIMEOUT_MS = 90_000
const MAX_MSG_BYTES = 4096
const ALL_BUBBLES_MASK = 0x1ff // 9 bubbles (3x3)

function clamp(v, min, max, fallback = 0) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback
  return Math.max(min, Math.min(max, v))
}

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  const bytes = crypto.randomBytes(6)
  for (let i = 0; i < 6; i++) out += chars[bytes[i] % chars.length]
  return out
}

function makeToken() {
  return crypto.randomBytes(18).toString('hex')
}

function createRoomState(code) {
  const room = {
    code,
    roomIndex: 0,
    teamScore: 0,
    learnedRules: new Set(),
    stains: new Map(),
    dusts: new Map(),
    trashDone: new Set(),
    fixesDone: new Set(),
    poppables: new Map(),
    props: new Map(),
    seats: new Map(), // seat -> { ws, token, disconnectedAt, x, y, z, yaw, pitch, tool, acting, holding }
    spectators: new Set(),
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
  }
  loadRoomManifest(room, 0)
  return room
}

function loadRoomManifest(room, index) {
  const safe = Math.max(0, Math.min(ROOM_MANIFESTS.length - 1, index))
  const m = ROOM_MANIFESTS[safe]
  room.roomIndex = safe
  room.stains.clear()
  room.dusts.clear()
  room.trashDone.clear()
  room.fixesDone.clear()
  room.poppables.clear()
  room.props.clear()
  for (const id of m.stains) room.stains.set(id, 0)
  for (const id of m.dusts) room.dusts.set(id, 0)
  for (const p of m.poppables ?? []) {
    room.poppables.set(p.id, {
      mask: 0,
      state: 'unpopped',
      holder: null,
      kind: p.kind,
      target: p.target,
      x: p.x,
      z: p.z,
    })
  }
  for (const c of m.clutter) {
    room.props.set(c.id, { state: 'floor', holder: null, zone: null, category: c.category, x: c.x, z: c.z })
  }
  // Reset connected seats to the new room's spawn points
  SEAT_IDS.forEach((seat, i) => {
    const rec = room.seats.get(seat)
    if (!rec) return
    const sp = m.coopSpawns[i] ?? m.coopSpawns[0]
    rec.x = sp[0]
    rec.y = sp[1]
    rec.z = sp[2]
    rec.yaw = sp[3]
    rec.pitch = -0.1
    rec.acting = false
    rec.holding = null
  })
}

function isRoomFullyClean(room) {
  const m = ROOM_MANIFESTS[room.roomIndex]
  for (const v of room.stains.values()) if (v < 1) return false
  for (const v of room.dusts.values()) if (v < 1) return false
  if (room.trashDone.size < m.trash.length) return false
  if (room.fixesDone.size < m.fixes.length) return false
  for (const pop of room.poppables.values()) if (pop.state !== 'done') return false
  for (const p of room.props.values()) if (p.state !== 'placed') return false
  return true
}

function serializeSnapshot(room) {
  const stains = {}
  for (const [k, v] of room.stains) stains[k] = Number(v.toFixed(3))
  const dusts = {}
  for (const [k, v] of room.dusts) dusts[k] = Number(v.toFixed(3))
  const props = {}
  for (const [k, p] of room.props) {
    props[k] = { state: p.state, holder: p.holder, zone: p.zone, x: p.x, z: p.z }
  }
  const poppables = {}
  for (const [k, pop] of room.poppables) {
    poppables[k] = { mask: pop.mask, state: pop.state, holder: pop.holder, x: pop.x, z: pop.z }
  }
  const seats = []
  for (const seat of SEAT_IDS) {
    const rec = room.seats.get(seat)
    if (rec && rec.ws && rec.ws.readyState === WebSocket.OPEN) {
      seats.push({ seat, connected: true, x: rec.x, z: rec.z, yaw: rec.yaw, tool: rec.tool })
    }
  }
  return {
    roomIndex: room.roomIndex,
    teamScore: room.teamScore,
    learnedRules: [...room.learnedRules],
    stains,
    dusts,
    trashDone: [...room.trashDone],
    fixesDone: [...room.fixesDone],
    poppables,
    props,
    seats,
  }
}

export function createAuthoritativeServer(options = {}) {
  const allowedRaw = options.allowedOrigins ?? process.env.ALLOWED_ORIGINS ?? 'http://127.0.0.1:3000,http://localhost:3000'
  const allowedOrigins = new Set(
    allowedRaw
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
  )
  const allowAnyOrigin = allowedOrigins.has('*')

  const rooms = new Map()

  const sendJson = (ws, obj) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj))
    }
  }

  const broadcast = (room, obj, exceptWs = null) => {
    const raw = JSON.stringify(obj)
    for (const rec of room.seats.values()) {
      if (rec.ws && rec.ws !== exceptWs && rec.ws.readyState === WebSocket.OPEN) rec.ws.send(raw)
    }
    for (const ws of room.spectators) {
      if (ws !== exceptWs && ws.readyState === WebSocket.OPEN) ws.send(raw)
    }
  }

  const connectedSeats = room =>
    SEAT_IDS.filter(s => {
      const r = room.seats.get(s)
      return Boolean(r && r.ws && r.ws.readyState === WebSocket.OPEN)
    })

  const releaseHeldProps = (room, seat) => {
    const rec = room.seats.get(seat)
    for (const [id, p] of room.props) {
      if (p.state === 'held' && p.holder === seat) {
        p.state = 'floor'
        p.holder = null
        p.x = rec ? rec.x : p.x
        p.z = rec ? rec.z : p.z
        broadcast(room, { type: 'patch', patch: { kind: 'drop', id, x: p.x, z: p.z, by: seat } })
      }
    }
    for (const [id, pop] of room.poppables) {
      if (pop.state === 'held' && pop.holder === seat) {
        pop.state = 'ready'
        pop.holder = null
        pop.x = rec ? rec.x : pop.x
        pop.z = rec ? rec.z : pop.z
        broadcast(room, { type: 'patch', patch: { kind: 'drop_poppable', id, x: pop.x, z: pop.z, by: seat } })
      }
    }
  }

  const httpServer = http.createServer((req, res) => {
    if (req.url === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({ ok: true, build: PROTOCOL_BUILD, rooms: rooms.size }))
      return
    }
    res.writeHead(404)
    res.end('Not Found')
  })

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MSG_BYTES })

  httpServer.on('upgrade', (req, socket, head) => {
    const path = (req.url ?? '').split('?')[0]
    if (path !== '/ws') {
      socket.destroy()
      return
    }
    const origin = req.headers.origin ?? ''
    if (!allowAnyOrigin && origin && !allowedOrigins.has(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n')
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, ws => {
      wss.emit('connection', ws, req)
    })
  })

  wss.on('connection', ws => {
    let clientRoom = null
    let clientRole = null
    let lastMsgAt = Date.now()
    let msgWindowStart = Date.now()
    let msgWindowCount = 0

    ws.on('message', raw => {
      const now = Date.now()
      lastMsgAt = now
      if (now - msgWindowStart > 1000) {
        msgWindowStart = now
        msgWindowCount = 0
      }
      msgWindowCount += 1
      if (msgWindowCount > 90) {
        ws.close(4003, 'rate_limited')
        return
      }

      let msg
      try {
        msg = JSON.parse(raw.toString())
      } catch {
        sendJson(ws, { type: 'error', code: 'bad_json', message: 'Invalid JSON payload' })
        return
      }
      if (!msg || typeof msg !== 'object') return

      if (msg.type === 'ping') {
        sendJson(ws, { type: 'pong', t: typeof msg.t === 'number' ? msg.t : now, server_t: now })
        return
      }

      if (msg.type === 'join') {
        if (clientRoom) return
        if (msg.build !== PROTOCOL_BUILD) {
          sendJson(ws, { type: 'error', code: 'build_mismatch', message: 'Client version mismatch' })
          ws.close(4001, 'build_mismatch')
          return
        }

        const requested = typeof msg.room === 'string' ? msg.room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) : ''
        let room = requested ? rooms.get(requested) : null
        if (!room) {
          if (rooms.size >= MAX_ROOMS) {
            sendJson(ws, { type: 'error', code: 'server_full', message: 'Co-op server is full' })
            ws.close(4003, 'server_full')
            return
          }
          const code = requested && requested.length >= 4 ? requested : makeRoomCode()
          room = createRoomState(code)
          rooms.set(code, room)
        }
        room.lastActiveAt = now

        const token = typeof msg.resume_token === 'string' ? msg.resume_token : ''
        let assigned = null
        let resumeToken = makeToken()
        const m = ROOM_MANIFESTS[room.roomIndex]

        // 1. Check resume token match for disconnected seat
        if (token) {
          for (const [seat, rec] of room.seats) {
            if (rec.token === token && !rec.ws) {
              assigned = seat
              resumeToken = rec.token
              rec.ws = ws
              rec.disconnectedAt = 0
              break
            }
          }
        }

        // 2. Otherwise assign first open seat (p1..p4)
        if (!assigned) {
          for (let i = 0; i < SEAT_IDS.length; i++) {
            const seat = SEAT_IDS[i]
            const existing = room.seats.get(seat)
            const expired = existing && !existing.ws && now - existing.disconnectedAt > RECONNECT_GRACE_MS
            if (!existing || expired) {
              assigned = seat
              const sp = m.coopSpawns[i] ?? m.coopSpawns[0]
              room.seats.set(seat, {
                ws,
                token: resumeToken,
                disconnectedAt: 0,
                x: sp[0],
                y: sp[1],
                z: sp[2],
                yaw: sp[3],
                pitch: -0.1,
                tool: 'wipes',
                acting: false,
                holding: null,
              })
              break
            }
          }
        }

        // 3. Fallback to spectator if all 4 cleaner seats are occupied
        if (!assigned) {
          if (room.spectators.size >= MAX_SPECTATORS) {
            sendJson(ws, { type: 'error', code: 'room_full', message: 'Room is full (4 cleaners + spectators)' })
            ws.close(4003, 'room_full')
            return
          }
          assigned = 'spectator'
          room.spectators.add(ws)
        }

        clientRoom = room
        clientRole = assigned

        const seatIdx = SEAT_IDS.indexOf(assigned)
        const sp = seatIdx >= 0 ? m.coopSpawns[seatIdx] ?? m.coopSpawns[0] : m.coopSpawns[0]
        const rec = seatIdx >= 0 ? room.seats.get(assigned) : null

        sendJson(ws, {
          type: 'welcome',
          room: room.code,
          role: assigned,
          build: PROTOCOL_BUILD,
          resume_token: resumeToken,
          seats_connected: connectedSeats(room),
          spectators: room.spectators.size,
          spawn: rec ? [rec.x, rec.y, rec.z, rec.yaw] : sp,
          snapshot: serializeSnapshot(room),
        })

        broadcast(
          room,
          {
            type: 'roster',
            seats_connected: connectedSeats(room),
            spectators: room.spectators.size,
            joined: assigned,
          },
          ws,
        )
        return
      }

      if (!clientRoom || !clientRole || clientRole === 'spectator') return
      const room = clientRoom
      room.lastActiveAt = now
      const rec = room.seats.get(clientRole)
      if (!rec) return

      if (msg.type === 'pose' && msg.pose && typeof msg.pose === 'object') {
        const m = ROOM_MANIFESTS[room.roomIndex]
        const hw = m.width * 0.5
        const hd = m.depth * 0.5
        const p = msg.pose
        const cleanPose = {
          seq: Math.max(0, Math.floor(clamp(p.seq, 0, 1e9, 0))),
          x: clamp(p.x, -hw, hw, rec.x),
          y: clamp(p.y, 0, 2.2, 0),
          z: clamp(p.z, -hd, hd, rec.z),
          yaw: clamp(p.yaw, -100, 100, rec.yaw),
          pitch: clamp(p.pitch, -1.4, 1.4, rec.pitch),
          tool: VALID_TOOLS.has(p.tool) ? p.tool : rec.tool,
          acting: Boolean(p.acting),
          holding: typeof p.holding === 'string' && p.holding in CATEGORY_ZONES ? p.holding : null,
          lat: clamp(p.lat, 0, 0.25, 0),
        }
        rec.x = cleanPose.x
        rec.y = cleanPose.y
        rec.z = cleanPose.z
        rec.yaw = cleanPose.yaw
        rec.pitch = cleanPose.pitch
        rec.tool = cleanPose.tool
        rec.acting = cleanPose.acting
        rec.holding = cleanPose.holding
        broadcast(room, { type: 'pose', from: clientRole, pose: cleanPose }, ws)
        return
      }

      if (msg.type === 'action' && msg.action && typeof msg.action === 'object') {
        handleAction(room, clientRole, msg.action, broadcast)
      }
    })

    ws.on('close', () => {
      if (!clientRoom || !clientRole) return
      const room = clientRoom
      if (clientRole === 'spectator') {
        room.spectators.delete(ws)
      } else {
        const rec = room.seats.get(clientRole)
        if (rec && rec.ws === ws) {
          releaseHeldProps(room, clientRole)
          rec.ws = null
          rec.disconnectedAt = Date.now()
        }
      }
      broadcast(room, {
        type: 'roster',
        seats_connected: connectedSeats(room),
        spectators: room.spectators.size,
        left: clientRole,
      })
    })

    // Expose idle tracker on socket
    ws._getLastMsgAt = () => lastMsgAt
  })

  function handleAction(room, seat, act, emit) {
    const m = ROOM_MANIFESTS[room.roomIndex]
    switch (act.type) {
      case 'scrub': {
        if (typeof act.id !== 'string' || !room.stains.has(act.id)) return
        const prev = room.stains.get(act.id)
        if (prev >= 1) return
        const amount = clamp(act.amount, 0.01, 1.0, 0.08)
        const next = Math.min(1, prev + amount)
        const cleaned = next >= 0.999
        room.stains.set(act.id, cleaned ? 1 : next)
        if (cleaned) room.teamScore += 120
        emit(room, {
          type: 'patch',
          patch: {
            kind: 'scrub',
            id: act.id,
            progress: cleaned ? 1 : Number(next.toFixed(3)),
            u: clamp(act.u, 0, 1, 0.5),
            v: clamp(act.v, 0, 1, 0.5),
            cleaned,
            by: seat,
            teamScore: room.teamScore,
          },
        })
        break
      }
      case 'vacuum': {
        if (typeof act.id !== 'string' || !room.dusts.has(act.id)) return
        const prev = room.dusts.get(act.id)
        if (prev >= 1) return
        const amount = clamp(act.amount, 0.01, 1.0, 0.1)
        const next = Math.min(1, prev + amount)
        const cleaned = next >= 0.999
        room.dusts.set(act.id, cleaned ? 1 : next)
        if (cleaned) room.teamScore += 100
        emit(room, {
          type: 'patch',
          patch: {
            kind: 'vacuum',
            id: act.id,
            progress: cleaned ? 1 : Number(next.toFixed(3)),
            cleaned,
            by: seat,
            teamScore: room.teamScore,
          },
        })
        break
      }
      case 'trash': {
        if (typeof act.id !== 'string' || !m.trash.includes(act.id) || room.trashDone.has(act.id)) return
        room.trashDone.add(act.id)
        room.teamScore += 75
        emit(room, {
          type: 'patch',
          patch: { kind: 'trash', id: act.id, by: seat, teamScore: room.teamScore },
        })
        break
      }
      case 'fix': {
        if (typeof act.id !== 'string' || !m.fixes.includes(act.id) || room.fixesDone.has(act.id)) return
        room.fixesDone.add(act.id)
        room.teamScore += 90
        emit(room, {
          type: 'patch',
          patch: { kind: 'fix', id: act.id, by: seat, teamScore: room.teamScore },
        })
        break
      }
      case 'pick': {
        if (typeof act.id !== 'string') return
        const p = room.props.get(act.id)
        if (!p || p.state !== 'floor') return
        // Ensure seat drops any previously held prop first
        releaseHeldProps(room, seat)
        p.state = 'held'
        p.holder = seat
        emit(room, { type: 'patch', patch: { kind: 'pick', id: act.id, by: seat } })
        break
      }
      case 'drop': {
        if (typeof act.id !== 'string') return
        const p = room.props.get(act.id)
        if (!p || p.state !== 'held' || p.holder !== seat) return
        p.state = 'floor'
        p.holder = null
        p.x = clamp(act.x, -m.width * 0.48, m.width * 0.48, p.x)
        p.z = clamp(act.z, -m.depth * 0.48, m.depth * 0.48, p.z)
        emit(room, { type: 'patch', patch: { kind: 'drop', id: act.id, x: p.x, z: p.z, by: seat } })
        break
      }
      case 'place': {
        if (typeof act.id !== 'string' || typeof act.zone !== 'string') return
        const p = room.props.get(act.id)
        if (!p || p.state === 'placed') return
        if (p.state === 'held' && p.holder !== seat) return
        if (CATEGORY_ZONES[p.category] !== act.zone) return
        p.state = 'placed'
        p.holder = null
        p.zone = act.zone
        const taught = !room.learnedRules.has(p.category)
        if (taught) room.learnedRules.add(p.category)
        room.teamScore += taught ? 310 : 110
        emit(room, {
          type: 'patch',
          patch: {
            kind: 'place',
            id: act.id,
            zone: act.zone,
            category: p.category,
            taught,
            by: seat,
            teamScore: room.teamScore,
          },
        })
        break
      }
      case 'pop_bubble': {
        if (typeof act.id !== 'string') return
        const pop = room.poppables.get(act.id)
        if (!pop || pop.state === 'done' || pop.state === 'held') return
        const idx = Math.floor(clamp(act.bubbleIndex, 0, 8, 0))
        const bit = 1 << idx
        if (pop.mask & bit) return
        pop.mask |= bit
        const allPopped = (pop.mask & ALL_BUBBLES_MASK) === ALL_BUBBLES_MASK
        if (allPopped && pop.state === 'unpopped') pop.state = 'ready'
        room.teamScore += 15
        emit(room, {
          type: 'patch',
          patch: {
            kind: 'pop_bubble',
            id: act.id,
            bubbleIndex: idx,
            mask: pop.mask,
            allPopped,
            by: seat,
            teamScore: room.teamScore,
          },
        })
        break
      }
      case 'pick_poppable': {
        if (typeof act.id !== 'string') return
        const pop = room.poppables.get(act.id)
        if (!pop || pop.target === 'trash') return
        // Enforce popping all 9 bubbles before picking up the Pop-It!
        if ((pop.mask & ALL_BUBBLES_MASK) !== ALL_BUBBLES_MASK || pop.state !== 'ready') return
        releaseHeldProps(room, seat)
        pop.state = 'held'
        pop.holder = seat
        emit(room, { type: 'patch', patch: { kind: 'pick_poppable', id: act.id, by: seat } })
        break
      }
      case 'drop_poppable': {
        if (typeof act.id !== 'string') return
        const pop = room.poppables.get(act.id)
        if (!pop || pop.state !== 'held' || pop.holder !== seat) return
        pop.state = 'ready'
        pop.holder = null
        pop.x = clamp(act.x, -m.width * 0.48, m.width * 0.48, pop.x)
        pop.z = clamp(act.z, -m.depth * 0.48, m.depth * 0.48, pop.z)
        emit(room, { type: 'patch', patch: { kind: 'drop_poppable', id: act.id, x: pop.x, z: pop.z, by: seat } })
        break
      }
      case 'finish_poppable': {
        if (typeof act.id !== 'string') return
        const pop = room.poppables.get(act.id)
        if (!pop || pop.state === 'done') return
        // Strictly reject binning or shelving until ALL 9 bubbles are popped!
        if ((pop.mask & ALL_BUBBLES_MASK) !== ALL_BUBBLES_MASK) return
        if (pop.target === 'trash') {
          pop.state = 'done'
          pop.holder = null
          room.teamScore += 115
          emit(room, {
            type: 'patch',
            patch: { kind: 'finish_poppable', id: act.id, by: seat, teamScore: room.teamScore },
          })
        } else {
          if (pop.state === 'held' && pop.holder !== seat) return
          if (act.zone !== pop.target) return
          pop.state = 'done'
          pop.holder = null
          room.teamScore += 115
          emit(room, {
            type: 'patch',
            patch: { kind: 'finish_poppable', id: act.id, zone: act.zone, by: seat, teamScore: room.teamScore },
          })
        }
        break
      }
      case 'next_room': {
        if (!isRoomFullyClean(room)) return
        if (room.roomIndex < ROOM_MANIFESTS.length - 1) {
          loadRoomManifest(room, room.roomIndex + 1)
          emit(room, {
            type: 'patch',
            patch: { kind: 'room_change', snapshot: serializeSnapshot(room) },
          })
        }
        break
      }
      case 'restart_run': {
        room.teamScore = 0
        room.learnedRules.clear()
        loadRoomManifest(room, 0)
        emit(room, {
          type: 'patch',
          patch: { kind: 'room_change', snapshot: serializeSnapshot(room) },
        })
        break
      }
    }
  }

  // Periodic sweep for idle sockets & empty rooms
  const sweep = setInterval(() => {
    const now = Date.now()
    for (const ws of wss.clients) {
      if (ws.readyState === WebSocket.OPEN && typeof ws._getLastMsgAt === 'function') {
        if (now - ws._getLastMsgAt() > IDLE_TIMEOUT_MS) ws.close(4000, 'idle_timeout')
      }
    }
    for (const [code, room] of rooms) {
      let hasLive = room.spectators.size > 0
      for (const [seat, rec] of room.seats) {
        if (rec.ws && rec.ws.readyState === WebSocket.OPEN) {
          hasLive = true
        } else if (now - rec.disconnectedAt > RECONNECT_GRACE_MS) {
          room.seats.delete(seat)
        }
      }
      if (!hasLive && room.seats.size === 0 && now - room.lastActiveAt > RECONNECT_GRACE_MS) {
        rooms.delete(code)
      }
    }
  }, 10_000)

  httpServer.on('close', () => clearInterval(sweep))

  return {
    httpServer,
    wss,
    rooms,
    listen(port = Number(process.env.PORT ?? 8787), host = process.env.HOST ?? '127.0.0.1') {
      return new Promise(resolve => {
        httpServer.listen(port, host, () => resolve(httpServer.address()))
      })
    },
    close() {
      clearInterval(sweep)
      for (const ws of wss.clients) ws.close(1001, 'server_shutdown')
      return new Promise(resolve => httpServer.close(resolve))
    },
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  const srv = createAuthoritativeServer()
  const port = Number(process.env.PORT ?? 8787)
  const host = process.env.HOST ?? '127.0.0.1'
  srv.listen(port, host).then(() => {
    console.log(`Tidy Mansion co-op server listening on ws://${host}:${port}/ws`)
  })
}
