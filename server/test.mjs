import assert from 'node:assert/strict'
import WebSocket from 'ws'
import { createAuthoritativeServer } from './authoritative_server.mjs'

function connectClient(url, origin = 'http://127.0.0.1:3000') {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { origin } })
    const queue = []
    const waiters = []
    ws.on('message', raw => {
      const msg = JSON.parse(raw.toString())
      if (waiters.length > 0) waiters.shift()(msg)
      else queue.push(msg)
    })
    ws.on('open', () =>
      resolve({
        ws,
        send: obj => ws.send(JSON.stringify(obj)),
        next: (predicate = () => true, timeoutMs = 2000) =>
          new Promise((res, rej) => {
            const idx = queue.findIndex(predicate)
            if (idx >= 0) return res(queue.splice(idx, 1)[0])
            const timer = setTimeout(() => rej(new Error('Timed out waiting for message')), timeoutMs)
            const check = msg => {
              if (predicate(msg)) {
                clearTimeout(timer)
                res(msg)
              } else {
                queue.push(msg)
                waiters.push(check)
              }
            }
            waiters.push(check)
          }),
        close: () => new Promise(r => (ws.readyState === WebSocket.CLOSED ? r() : (ws.once('close', r), ws.close()))),
      }),
    )
    ws.on('error', reject)
  })
}

async function run() {
  const srv = createAuthoritativeServer({ allowedOrigins: 'http://127.0.0.1:3000' })
  const addr = await srv.listen(0, '127.0.0.1')
  const baseHttp = `http://127.0.0.1:${addr.port}`
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`

  try {
    // 1. Health check
    const health = await fetch(`${baseHttp}/healthz`).then(r => r.json())
    assert.equal(health.ok, true)
    assert.equal(health.build, 'tidy-mansion-v1')

    // 2. Two players join the same room and get distinct seats (p1 & p2)
    const c1 = await connectClient(wsUrl)
    c1.send({ type: 'join', build: 'tidy-mansion-v1' })
    const w1 = await c1.next(m => m.type === 'welcome')
    assert.equal(w1.role, 'p1')
    assert.ok(w1.room.length === 6)
    assert.ok(w1.resume_token.length > 10)

    const c2 = await connectClient(wsUrl)
    c2.send({ type: 'join', room: w1.room, build: 'tidy-mansion-v1' })
    const w2 = await c2.next(m => m.type === 'welcome')
    assert.equal(w2.role, 'p2')
    assert.equal(w2.room, w1.room)
    assert.deepEqual(w2.seats_connected, ['p1', 'p2'])

    // 3. Pose relay from p1 reaches p2 immediately
    c1.send({
      type: 'pose',
      pose: { seq: 1, x: 1.2, y: 0, z: -0.5, yaw: 0.4, pitch: -0.1, tool: 'hoover', acting: true, holding: null, lat: 0.02 },
    })
    const poseMsg = await c2.next(m => m.type === 'pose')
    assert.equal(poseMsg.from, 'p1')
    assert.equal(poseMsg.pose.tool, 'hoover')
    assert.equal(poseMsg.pose.acting, true)

    // 4. Both players scrub the same muddy stain together until spotless
    c1.send({ type: 'action', action: { type: 'scrub', id: 's_stain_mud', amount: 0.45, u: 0.4, v: 0.5 } })
    const p1Scrub = await c2.next(m => m.type === 'patch' && m.patch.kind === 'scrub')
    assert.equal(p1Scrub.patch.cleaned, false)
    assert.ok(p1Scrub.patch.progress >= 0.44)

    c2.send({ type: 'action', action: { type: 'scrub', id: 's_stain_mud', amount: 0.45, u: 0.5, v: 0.6 } })
    await c1.next(m => m.type === 'patch' && m.patch.kind === 'scrub' && m.patch.by === 'p2')
    c2.send({ type: 'action', action: { type: 'scrub', id: 's_stain_mud', amount: 0.45, u: 0.6, v: 0.6 } })
    const finishPatch = await c1.next(m => m.type === 'patch' && m.patch.kind === 'scrub' && m.patch.cleaned)
    assert.equal(finishPatch.patch.cleaned, true)
    assert.equal(finishPatch.patch.teamScore, 120)

    // 5. Contested prop pickup — only p1 gets s_book_1, p2's pick is ignored until dropped/placed
    c1.send({ type: 'action', action: { type: 'pick', id: 's_book_1' } })
    const picked = await c2.next(m => m.type === 'patch' && m.patch.kind === 'pick')
    assert.equal(picked.patch.by, 'p1')
    c1.send({ type: 'action', action: { type: 'place', id: 's_book_1', zone: 'bookshelf' } })
    const placed = await c2.next(m => m.type === 'patch' && m.patch.kind === 'place')
    assert.equal(placed.patch.taught, true)
    assert.equal(placed.patch.zone, 'bookshelf')

    // 5b. Bubble Wrap & Pop-It authoritative gate: binning before 9/9 bubbles popped is rejected!
    c1.send({ type: 'action', action: { type: 'pop_bubble', id: 's_wrap_1', bubbleIndex: 0 } })
    const pop0 = await c2.next(m => m.type === 'patch' && m.patch.kind === 'pop_bubble')
    assert.equal(pop0.patch.mask, 1)
    assert.equal(pop0.patch.allPopped, false)

    // Attempt to bin early — server MUST reject (no finish_poppable patch emitted)
    c1.send({ type: 'action', action: { type: 'finish_poppable', id: 's_wrap_1' } })
    // Pop remaining 8 bubbles collaboratively between p1 & p2
    for (let i = 1; i < 9; i += 1) {
      const sender = i % 2 === 0 ? c1 : c2
      sender.send({ type: 'action', action: { type: 'pop_bubble', id: 's_wrap_1', bubbleIndex: i } })
    }
    const popLast = await c1.next(m => m.type === 'patch' && m.patch.kind === 'pop_bubble' && m.patch.allPopped)
    assert.equal(popLast.patch.mask, 0x1ff)

    // Now binning succeeds!
    c2.send({ type: 'action', action: { type: 'finish_poppable', id: 's_wrap_1' } })
    const wrapDone = await c1.next(m => m.type === 'patch' && m.patch.kind === 'finish_poppable')
    assert.equal(wrapDone.patch.id, 's_wrap_1')

    // 6. Reconnect resume token restores p2 seat seamlessly
    await c2.close()
    const c2Re = await connectClient(wsUrl)
    c2Re.send({ type: 'join', room: w1.room, build: 'tidy-mansion-v1', resume_token: w2.resume_token })
    const w2Re = await c2Re.next(m => m.type === 'welcome')
    assert.equal(w2Re.role, 'p2')
    assert.equal(w2Re.snapshot.stains.s_stain_mud, 1)
    assert.equal(w2Re.snapshot.props.s_book_1.state, 'placed')
    assert.equal(w2Re.snapshot.poppables.s_wrap_1.state, 'done')

    // 7. Reject disallowed Origin cleanly
    await assert.rejects(() => connectClient(wsUrl, 'https://evil.example'))

    await c1.close()
    await c2Re.close()
    console.log('All Tidy Mansion authoritative co-op server tests passed!')
  } finally {
    await srv.close()
  }
}

run().catch(err => {
  console.error(err)
  process.exit(1)
})
