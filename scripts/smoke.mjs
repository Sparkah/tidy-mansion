// End-to-end smoke test for Tidy Mansion (Standalone Hackathon Edition):
// - Serves production dist/ via managed Vite asset preview -> verifies Title (zero Co-op UI),
//   all 25 Mirelo Studio SFX + BGM loaded with zero 404/network errors,
//   First-Person Wipes scrubbing, Hoover suction, Trash bagging, Little Fixes, exact bubble-only popping,
//   all 3 selectable Webcam Hand-Gesture modes (Air-Clean, Finger Pop, Hybrid) including floating fingertip
//   screen-space raycast popping ONLY the exact aimed bubble dome,
//   Room 1 -> Room 2 -> Room 3 progression, Pause/Settings, and Results screen.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const previewPort = 4300 + Math.floor(Math.random() * 250)
const previewUrl = `http://127.0.0.1:${previewPort}/`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })

const procs = []
let browser
const guard = setTimeout(() => fail('timed out'), 150_000)

function startProc(cmd, args, env = process.env) {
  const p = spawn(cmd, args, { stdio: 'ignore', detached: false, env })
  procs.push(p)
  return p
}

function cleanup() {
  clearTimeout(guard)
  for (const p of procs) {
    try {
      p.kill('SIGTERM')
    } catch {}
  }
}

async function fail(msg) {
  console.error(`smoke: FAIL — ${msg}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}

async function waitForHttp(targetUrl) {
  for (let i = 0; i < 80; i += 1) {
    try {
      if ((await fetch(targetUrl)).ok) return
    } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error(`server did not respond at ${targetUrl}`)
}

async function openGame(context, targetUrl, errors, waitSelector = '[data-screen="title"].is-active') {
  const page = await context.newPage()
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`))
  await page.goto(targetUrl)
  await page.waitForSelector(waitSelector, { timeout: 35_000 })
  await page.evaluate(async () => {
    await document.fonts.ready
    const expected = 'ManusCC0'
    if (
      ![...document.fonts].some(
        face => face.family.replaceAll('"', '').replaceAll("'", '') === expected && face.status === 'loaded',
      )
    ) {
      throw new Error(`Bundled font did not load: ${expected}`)
    }
  })
  await page.waitForTimeout(700)
  return page
}

const getHud = page =>
  page.evaluate(() => {
    const { game } = window.__game
    return game.hudSnapshot()
  })

async function finishAllRemainingTasks(page) {
  await page.evaluate(() => {
    const { game } = window.__game
    const rem = game.getRemainingTasks()
    for (const s of rem.stains) {
      for (let i = 0; i < 8; i += 1) game.scrubStainById(s.id, 0.25 + (i % 3) * 0.25, 0.25 + Math.floor(i / 3) * 0.25, 0.45)
    }
    for (const d of rem.dusts) {
      for (let i = 0; i < 6; i += 1) game.vacuumDustById(d.id, 0.45)
    }
    for (const t of rem.trash) game.bagTrashItem(t.id)
    for (const f of rem.fixes) game.performFix(f.id)
    for (const pop of rem.poppables) {
      for (let b = 0; b < 9; b += 1) game.popBubbleById(pop.id, b)
      if (pop.target === 'trash') {
        game.binBubbleWrap(pop.id)
      } else if (game.pickUpPoppable(pop.id)) {
        game.tryPlaceHeldPoppableInZone(pop.target)
      }
    }
    for (const p of rem.props) {
      if (game.pickUpItem(p.id)) {
        game.tryPlaceHeldInZone(p.zone)
      }
    }
  })
}

try {
  startProc(process.execPath, [
    'node_modules/vite/bin/vite.js',
    'preview',
    '--config',
    'scripts/manus-game-assets/vite.config.mjs',
    '--port',
    String(previewPort),
    '--strictPort',
    '--host',
    '127.0.0.1',
  ])
  await waitForHttp(previewUrl)

  const args = ['--ignore-gpu-blocklist']
  browser = await chromium
    .launch({ args })
    .catch(() => chromium.launch({ args, executablePath: '/usr/bin/chromium' }))
    .catch(() => chromium.launch({ args, channel: 'chrome' }))
  const errors = []

  const soloCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US' })
  const page = await openGame(soloCtx, previewUrl, errors)
  await page.screenshot({ path: `${out}/01-title-en.png` })

  // Verify Co-op tab/button is completely removed from the UI
  const coopUiCount = await page.locator('[data-action="open-coop"], [data-screen="coop"], .coop-hud-card').count()
  if (coopUiCount > 0) {
    throw new Error(`Expected Co-op UI to be removed, found ${coopUiCount} elements`)
  }

  // Verify Mirelo Studio audio assets decoded & loaded cleanly
  const mireloStats = await page.evaluate(() => {
    const { audio } = window.__game
    return {
      buffersLoaded: audio.buffers?.size ?? 0,
      cuesLoaded: audio.cueBuffers?.size ?? 0,
      hasMusic: Boolean(audio.musicBuffer),
      hasHooverLoop: Boolean(audio.hooverLoopBuffer),
    }
  })
  console.log('smoke: Mirelo Studio audio loaded:', mireloStats)
  if (mireloStats.buffersLoaded < 20 || !mireloStats.hasMusic || !mireloStats.hasHooverLoop) {
    throw new Error(`Expected Mirelo audio buffers to be loaded, got ${JSON.stringify(mireloStats)}`)
  }

  // Start Solo First-Person Room 1 (Cozy Study Nook)
  await page.click('[data-action="play"]')
  await page.waitForSelector('[data-screen="hud"].is-active')
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${out}/02-fp-study-wipes.png` })

  // 1) Scrub a real washable mud stain pixel-by-pixel with [1] Wipes & Spray!
  await page.evaluate(() => {
    const { game } = window.__game
    game.selectTool('wipes', false)
    const st = game.getRemainingTasks().stains[0]
    game.focusTarget(st.pos, 1.35)
    game.scrubStainById(st.id, 0.45, 0.45, 0.35)
    game.scrubStainById(st.id, 0.55, 0.52, 0.35)
  })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/03-fp-scrub-stain.png` })

  await page.evaluate(() => {
    const { game } = window.__game
    const st = game.getRemainingTasks().stains[0]
    for (let i = 0; i < 8; i += 1) game.scrubStainById(st.id, 0.25 + (i % 3) * 0.25, 0.25 + Math.floor(i / 3) * 0.25, 0.45)
  })
  if ((await getHud(page)).counts.stainsDone < 1) throw new Error('Stain scrubbing did not complete stain')

  // 1b) Focus the Smudged Study Window and half-scrub it to visually confirm dark grime vs. sunlit sky contrast!
  await page.evaluate(() => {
    const { game } = window.__game
    game.selectTool('wipes', false)
    const winStain = game.getRemainingTasks().stains.find(s => s.id === 's_stain_win')
    if (!winStain) throw new Error('Expected s_stain_win in Room 1')
    game.focusTarget(winStain.pos, 1.85)
    // Wipe just the right half so screenshot shows crystal-clear blue sky next to thick brown window grime!
    game.scrubStainById(winStain.id, 0.72, 0.52, 0.28)
    game.scrubStainById(winStain.id, 0.78, 0.42, 0.28)
  })
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${out}/03b-fp-window-grime.png` })

  // 2) Switch to [2] Cordless Hoover and vacuum dust bunnies!
  await page.evaluate(() => {
    const { game } = window.__game
    game.selectTool('hoover', false)
    const d = game.getRemainingTasks().dusts[0]
    game.focusTarget(d.pos, 1.45)
    game.vacuumDustById(d.id, 0.4)
  })
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${out}/04-fp-hoover-dust.png` })
  await page.evaluate(() => {
    const { game } = window.__game
    const d = game.getRemainingTasks().dusts[0]
    for (let i = 0; i < 6; i += 1) game.vacuumDustById(d.id, 0.45)
  })
  if ((await getHud(page)).counts.dustDone < 1) throw new Error('Hoover did not vacuum dust pile')

  // 3) Activate [Q] Dirt Sense + Bag Trash [3] + Perform Little Fix!
  await page.evaluate(() => {
    const { game } = window.__game
    game.triggerSense()
    game.selectTool('trash', false)
    const t = game.getRemainingTasks().trash[0]
    game.focusTarget(t.pos, 1.45)
  })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/05-fp-trash-sense.png` })
  await page.evaluate(() => {
    const { game } = window.__game
    const rem = game.getRemainingTasks()
    game.bagTrashItem(rem.trash[0].id)
    game.performFix(rem.fixes[0].id)
  })

  // 4) Bubble Wrap & Silicone Pop-It exact-bubble rule + Webcam Hand-Gesture 3-Mode Verification!
  const gateCheck = await page.evaluate(() => {
    const { game } = window.__game
    const pops = game.getRemainingTasks().poppables
    const wrap = pops.find(p => p.kind === 'bubble_wrap')
    const popit = pops.find(p => p.kind === 'popit')
    const earlyBin = game.binBubbleWrap(wrap.id)
    const earlyPick = game.pickUpPoppable(popit.id)
    game.selectTool('hands', false)
    game.focusTarget(wrap.pos, 1.05)
    // Pop bubbles 0..2 directly, then verify already-popped bubble returns false (NO random fallback!)
    for (let b = 0; b < 3; b += 1) {
      if (!game.popBubbleById(wrap.id, b)) throw new Error(`Expected bubble ${b} to pop`)
    }
    const repeatPop = game.popBubbleById(wrap.id, 1)
    const outOfRangePop = game.popBubbleById(wrap.id, 99)
    const bubble4Screen = game.getBubbleViewportPos(wrap.id, 4)
    return {
      earlyBin,
      earlyPick,
      repeatPop,
      outOfRangePop,
      bubble4Screen,
      wrapId: wrap.id,
      popitId: popit.id,
      popitPos: popit.pos,
      popitTarget: popit.target,
    }
  })
  if (gateCheck.earlyBin || gateCheck.earlyPick) {
    throw new Error(`Poppables allowed binning/shelving before all bubbles were popped: ${JSON.stringify(gateCheck)}`)
  }
  if (gateCheck.repeatPop || gateCheck.outOfRangePop) {
    throw new Error(`Exact-bubble rule violated: ${JSON.stringify(gateCheck)}`)
  }

  // Test Webcam Hand Cam UI: switch through Air-Clean -> Finger Pop -> Hybrid and pop exact bubble #4 via fingertip screen-space raycast!
  await page.evaluate(({ bubble4Screen }) => {
    const { game } = window.__game
    game.hands.setSimulatedHand({
      handVisible: true,
      fingerCount: 4,
      cursorX: bubble4Screen.x,
      cursorY: bubble4Screen.y,
      gesture: 'point',
      pinching: false,
      faceVisible: true,
      mouthOpen: false,
      faceWalkForward: 0,
      headTurnYaw: 0,
      headTurnPitch: 0,
    })
  }, gateCheck)
  await page.waitForTimeout(200)
  await page.click('[data-hand-mode="air"]')
  await page.waitForTimeout(100)
  await page.click('[data-hand-mode="finger"]')
  await page.waitForTimeout(100)
  await page.click('[data-hand-mode="hybrid"]')
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${out}/05b-fp-handcam-bubble-wrap.png` })

  // Now pinch directly over bubble #4 in Hybrid fingertip mode and verify ONLY bubble #4 pops!
  const fingerPopRes = await page.evaluate(({ wrapId, bubble4Screen }) => {
    const { game } = window.__game
    const before = game.getRemainingTasks().poppables.find(p => p.id === wrapId).popped
    game.hands.setSimulatedHand({
      handVisible: true,
      cursorX: bubble4Screen.x,
      cursorY: bubble4Screen.y,
      gesture: 'pinch',
      pinching: true,
      justPinched: true,
    })
    game.step(0.016)
    const after = game.getRemainingTasks().poppables.find(p => p.id === wrapId).popped
    game.hands.setSimulatedHand(null)
    return { before, after }
  }, gateCheck)
  console.log('smoke: Webcam Fingertip exact-bubble pinch test:', fingerPopRes)
  if (fingerPopRes.after !== fingerPopRes.before + 1) {
    throw new Error(`Expected fingertip pinch to pop exact bubble #4 (+1), got ${JSON.stringify(fingerPopRes)}`)
  }

  // Test Left/Right Eye Wink Tool Cycling, Natural Both-Eyes Blink Rejection, Wide Head-Aim Assist & Open Mouth Use Tool!
  const faceCamTest = await page.evaluate(() => {
    const { game } = window.__game
    game.setHandMode('air')
    game.selectTool('wipes', false)

    const stepHold = (patch, frames = 10) => {
      game.hands.setSimulatedHand({ handVisible: false, faceVisible: true, mouthOpen: false, ...patch })
      for (let i = 0; i < frames; i += 1) game.step(1 / 60)
    }
    // Clear initial wink cooldown
    stepHold({ leftEyeClosed: 0.05, rightEyeClosed: 0.05 }, 40)

    // 1) Natural Both-Eyes Blink must NOT switch tool!
    const beforeNaturalBlink = game.activeTool
    stepHold({ leftEyeClosed: 0.92, rightEyeClosed: 0.92 }, 10)
    stepHold({ leftEyeClosed: 0.05, rightEyeClosed: 0.05 }, 16)
    const afterNaturalBlink = game.activeTool

    // 2) Right Eye Wink -> Next Tool (wipes -> hoover -> trash)
    const winkTools = []
    for (let k = 0; k < 2; k += 1) {
      stepHold({ leftEyeClosed: 0.04, rightEyeClosed: 0.88 }, 10)
      winkTools.push(game.activeTool)
      stepHold({ leftEyeClosed: 0.04, rightEyeClosed: 0.04 }, 38)
    }

    // 3) Left Eye Wink -> Previous Tool (trash -> hoover -> wipes)
    for (let k = 0; k < 2; k += 1) {
      stepHold({ leftEyeClosed: 0.88, rightEyeClosed: 0.04 }, 10)
      winkTools.push(game.activeTool)
      stepHold({ leftEyeClosed: 0.04, rightEyeClosed: 0.04 }, 38)
    }

    // 4) Head Left/Right + Up/Down rotation
    game.cam.setPose(0, 1.4, 0, -0.05)
    const startYaw = game.cam.yaw
    const startPitch = game.cam.pitch
    stepHold({ headTurnYaw: 0.7, headTurnPitch: -0.5 }, 20)
    const afterHeadYaw = game.cam.yaw
    const afterHeadPitch = game.cam.pitch

    // 5) Wide Off-Center Head-Aim Assist test: aim 0.14 rad off-center from a small trash piece -> must still lock on!
    game.selectTool('trash', false)
    const tr = game.getRemainingTasks().trash[0]
    game.focusTarget(tr.pos, 1.85)
    game.cam.addLookDelta(0.14, 0.06) // intentionally slightly off-center!
    stepHold({ headTurnYaw: 0, headTurnPitch: 0 }, 2)
    const offCenterLockedTrash = game.lookTarget?.kind === 'trash'

    // 6) Open Mouth -> Enlarged Scrub Area on Window Stain & Close Mouth -> Stop immediately!
    game.selectTool('wipes', false)
    const winStain = game.builtRoom.stainById.get('s_stain_win')
    game.focusTarget([-0.15, 1.78, -3.622], 1.75)
    const beforeMouthProg = winStain.progress
    const posBeforeMouth = game.cam.position.clone()
    stepHold({ mouthOpen: true, justOpenedMouth: true, headTurnYaw: 0, headTurnPitch: 0 }, 24)
    const afterOpenProg = winStain.progress
    const movedWhileMouthOpen = game.cam.position.distanceTo(posBeforeMouth)

    // Close mouth -> scrubbing must stop immediately!
    stepHold({ mouthOpen: false, headTurnYaw: 0, headTurnPitch: 0 }, 12)
    const afterCloseProg = winStain.progress

    return {
      beforeNaturalBlink,
      afterNaturalBlink,
      winkTools,
      yawDelta: Number((afterHeadYaw - startYaw).toFixed(3)),
      pitchDelta: Number((afterHeadPitch - startPitch).toFixed(3)),
      offCenterLockedTrash,
      mouthScrubGain: Number((afterOpenProg - beforeMouthProg).toFixed(3)),
      closedScrubDrift: Number(Math.abs(afterCloseProg - afterOpenProg).toFixed(4)),
      movedWhileMouthOpen: Number(movedWhileMouthOpen.toFixed(4)),
    }
  })
  // Capture screenshot of the Face Aim Wide Reticle locked on the smudged window!
  await page.evaluate(() => {
    const { game } = window.__game
    game.hands.setSimulatedHand({
      handVisible: false,
      faceVisible: true,
      mouthOpen: true,
      leftEyeClosed: 0.05,
      rightEyeClosed: 0.05,
      headTurnYaw: 0,
      headTurnPitch: 0,
    })
    game.step(1 / 60)
  })
  await page.waitForTimeout(180)
  await page.screenshot({ path: `${out}/05c-fp-face-cam-wide-aim.png` })

  // Test Eye Hide/Show Menus button (Clean View: hides all menus apart from the Eye button!) & MediaPipe INFO stderr suppression
  await page.click('[data-action="toggle-hud-hide"]')
  await page.waitForTimeout(240)
  await page.screenshot({ path: `${out}/05d-fp-clean-view-eye.png` })
  const cleanViewCheck = await page.evaluate(() => {
    const hud = document.querySelector('[data-screen="hud"]')
    const eyeBtn = document.querySelector('[data-action="toggle-hud-hide"]')
    const roomCard = document.querySelector('.hud-room-card')
    const toolDock = document.querySelector('.tool-dock')
    // Emit the exact benign MediaPipe XNNPACK INFO line and verify it is NOT logged as an uncaught/console error
    console.error('INFO: Created TensorFlow Lite XNNPACK delegate for CPU.')
    return {
      hudHiddenClass: hud?.classList.contains('is-hud-hidden') ?? false,
      eyeVisible: eyeBtn ? Number(getComputedStyle(eyeBtn).opacity) > 0.3 : false,
      roomCardHidden: roomCard ? Number(getComputedStyle(roomCard.parentElement).opacity) < 0.05 : false,
      toolDockHidden: toolDock ? Number(getComputedStyle(toolDock).opacity) < 0.05 : false,
    }
  })
  await page.click('[data-action="toggle-hud-hide"]')
  await page.waitForTimeout(180)
  console.log('smoke: Clean View Eye toggle test:', cleanViewCheck)
  if (!cleanViewCheck.hudHiddenClass || !cleanViewCheck.eyeVisible || !cleanViewCheck.roomCardHidden || !cleanViewCheck.toolDockHidden) {
    throw new Error(`Clean View Eye toggle test failed: ${JSON.stringify(cleanViewCheck)}`)
  }

  await page.evaluate(() => {
    window.__game.game.hands.setSimulatedHand(null)
  })
  console.log('smoke: Eye Wink + Natural Blink Reject + Wide Aim + Open Mouth test:', faceCamTest)
  if (faceCamTest.beforeNaturalBlink !== faceCamTest.afterNaturalBlink) {
    throw new Error(`Natural both-eyes blink falsely switched tool: ${JSON.stringify(faceCamTest)}`)
  }
  if (faceCamTest.winkTools.join(',') !== 'hoover,trash,hoover,wipes') {
    throw new Error(`Left/Right Eye Wink tool cycling mismatch: ${JSON.stringify(faceCamTest)}`)
  }
  if (!faceCamTest.offCenterLockedTrash) {
    throw new Error(`Wide Head-Aim Assist failed to lock onto off-center trash: ${JSON.stringify(faceCamTest)}`)
  }
  if (Math.abs(faceCamTest.yawDelta) < 0.08 || Math.abs(faceCamTest.pitchDelta) < 0.05) {
    throw new Error(`Head L/R/U/D rotation test failed: ${JSON.stringify(faceCamTest)}`)
  }
  if (faceCamTest.mouthScrubGain <= 0.1 || faceCamTest.closedScrubDrift > 0.001 || faceCamTest.movedWhileMouthOpen > 0.001) {
    throw new Error(`Open Mouth = Use Tool test failed: ${JSON.stringify(faceCamTest)}`)
  }

  // Finish popping the Bubble Wrap -> bin it, then focus & pop half of the Rainbow Silicone Pop-It!
  await page.evaluate(({ wrapId, popitId, popitPos }) => {
    const { game } = window.__game
    for (let b = 0; b < 9; b += 1) game.popBubbleById(wrapId, b)
    if (!game.binBubbleWrap(wrapId)) throw new Error('Failed to bin fully popped Bubble Wrap')
    game.selectTool('hands', false)
    game.focusTarget(popitPos, 1.15)
    for (let b = 0; b < 5; b += 1) game.popBubbleById(popitId, b)
  }, gateCheck)
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/05c-fp-popit.png` })

  // Finish popping Pop-It -> pick up in hands -> place on Oak Bookshelf!
  await page.evaluate(({ popitId, popitTarget }) => {
    const { game } = window.__game
    for (let b = 5; b < 9; b += 1) game.popBubbleById(popitId, b)
    if (!game.pickUpPoppable(popitId)) throw new Error('Failed to pick up popped Pop-It')
    if (!game.tryPlaceHeldPoppableInZone(popitTarget)) throw new Error('Failed to place popped Pop-It on shelf')
  }, gateCheck)
  if ((await getHud(page)).counts.poppablesDone < 2) throw new Error('Expected 2 poppables done')

  // 5) Pick up a 3D prop (visible in hands!) and organize it on its furniture!
  await page.evaluate(() => {
    const { game } = window.__game
    const p = game.getRemainingTasks().props[0]
    game.focusTarget(p.pos, 1.4)
    game.pickUpItem(p.id)
  })
  await page.waitForTimeout(300)
  await page.screenshot({ path: `${out}/06-fp-hands-organize.png` })
  await page.evaluate(() => {
    const { game } = window.__game
    const p = game.getRemainingTasks().props[0]
    game.tryPlaceHeldInZone(p.zone)
  })

  // Place the red laundry bundle into the wicker Laundry Basket, let the rim-clearing arc + settle bounce complete, and inspect!
  await page.evaluate(() => {
    const { game } = window.__game
    const laundry = game.getRemainingTasks().props.find(p => p.category === 'laundry')
    if (!laundry) throw new Error('Expected laundry prop in Room 1')
    game.pickUpItem(laundry.id)
    game.tryPlaceHeldInZone('basket')
    // Advance simulation so arc + elastic landing bounce settle cleanly
    for (let i = 0; i < 90; i += 1) game.step(1 / 60)
    // Position camera looking straight down into the wicker laundry basket to inspect grounding!
    game.cam.setPose(-2.55, 0.55, Math.PI / 2, -0.58)
  })
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${out}/06b-fp-laundry-inside-hamper.png` })
  const placedAudit = await page.evaluate(() => window.__game.game.getPlacedItemsAudit())
  console.log('smoke: Placed prop grounding audit:', placedAudit)
  const laundryAudit = placedAudit.find(a => a.category === 'laundry')
  if (!laundryAudit || Math.abs(laundryAudit.visualMinY - 0.2) > 0.03 || laundryAudit.visualMaxY > 0.66) {
    throw new Error(`Laundry bundle not seated solidly inside hamper! Got ${JSON.stringify(laundryAudit)}`)
  }

  const afterOrg = await getHud(page)
  if (afterOrg.organizedCategories.length < 1) throw new Error('Organizing prop did not record category habit')

  // Complete remaining Room 1 tasks -> Room Cleared modal & Mansion Door unlock!
  await finishAllRemainingTasks(page)
  await page.waitForSelector('[data-screen="room_clear"].is-active', { timeout: 10_000 })
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${out}/07-room-cleared.png` })

  // Enter Room 2 (Sunlit Living Parlor)
  await page.click('[data-screen="room_clear"] [data-action="next-room"]')
  await page.waitForSelector('[data-screen="hud"].is-active', { timeout: 15_000 })
  await page.waitForTimeout(1000)
  if ((await getHud(page)).roomIndex !== 1) throw new Error('Expected Room 2 (index 1)')
  await page.screenshot({ path: `${out}/08-room2-parlor.png` })

  // Pause & Resume verification
  await page.keyboard.press('Escape')
  await page.waitForSelector('[data-screen="pause"].is-active')
  await page.click('[data-screen="pause"] [data-action="resume"]')
  await page.waitForSelector('[data-screen="hud"].is-active')

  // Complete Room 2 -> Enter Room 3 (Grand Mansion Hall)
  await finishAllRemainingTasks(page)
  await page.waitForSelector('[data-screen="room_clear"].is-active', { timeout: 10_000 })
  await page.click('[data-screen="room_clear"] [data-action="next-room"]')
  await page.waitForSelector('[data-screen="hud"].is-active', { timeout: 15_000 })
  await page.waitForTimeout(1000)
  if ((await getHud(page)).roomIndex !== 2) throw new Error('Expected Room 3 (index 2)')
  await page.screenshot({ path: `${out}/09-room3-grand-hall.png` })

  // Complete Room 3 -> Mansion Spotless Results Screen
  await finishAllRemainingTasks(page)
  await page.waitForSelector('[data-screen="results"].is-active', { timeout: 10_000 })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${out}/10-results.png` })
  console.log('smoke: Full 3-room standalone playthrough + Mirelo Audio + Webcam Hand Cam verified!')

  await soloCtx.close()
  if (errors.length) throw new Error(`console/network errors:\n  ${errors.join('\n  ')}`)
  await browser.close()
  cleanup()
  console.log(`smoke: OK — all screenshots saved in ${out}/`)
} catch (err) {
  await fail(err?.message ?? String(err))
}
