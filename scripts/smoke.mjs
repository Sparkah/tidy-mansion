// End-to-end smoke test for Tidy Mansion: builds must already exist in dist/ (`pnpm build`).
// Serves dist/ via the managed Vite asset config so /manus-storage/... assets resolve cleanly,
// verifies Title, Room 1 Tutorial, Pip autonomous rule learning, Room 1 -> 2 -> 3 progression,
// Pause/Settings, Results + Robot Training Log, and mobile layout with zero errors.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4300 + Math.floor(Math.random() * 500)
const url = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })

const server = spawn(
  process.execPath,
  [
    'node_modules/vite/bin/vite.js',
    'preview',
    '--config',
    'scripts/manus-game-assets/vite.config.mjs',
    '--port',
    String(port),
    '--strictPort',
    '--host',
    '127.0.0.1',
  ],
  { stdio: 'ignore', detached: false },
)

let browser
const guard = setTimeout(() => fail('timed out'), 140_000)

function cleanup() {
  clearTimeout(guard)
  try {
    server.kill('SIGTERM')
  } catch {}
}

async function fail(msg) {
  console.error(`smoke: FAIL — ${msg}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}

async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(url)).ok) return
    } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error('preview server did not start')
}

async function openGame(context, errors) {
  const page = await context.newPage()
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`))
  await page.goto(url)
  await page.waitForSelector('[data-screen="title"].is-active', { timeout: 35_000 })
  await page.evaluate(async () => {
    await document.fonts.ready
    const expected = 'ManusCC0'
    for (const selector of ['.logo-text', '.tagline']) {
      const el = document.querySelector(selector)
      const family = getComputedStyle(el).fontFamily
      if (!family.startsWith(`"${expected}"`) && !family.startsWith(expected + ',')) {
        throw new Error(`Unexpected game font: ${family}`)
      }
    }
    if (
      ![...document.fonts].some(
        face => face.family.replaceAll('"', '').replaceAll("'", '') === expected && face.status === 'loaded',
      )
    ) {
      throw new Error(`Bundled font did not load: ${expected}`)
    }
  })
  await page.waitForTimeout(900)
  return page
}

const state = page =>
  page.evaluate(() => {
    const { game } = window.__game
    return {
      mode: game.mode,
      run: game.run,
      robotState: game.robot.state,
      robotPos: {
        x: game.robot.root.position.x,
        y: game.robot.root.position.y,
        z: game.robot.root.position.z,
      },
    }
  })

async function clearRemainingRoomItems(page) {
  await page.evaluate(() => {
    const { game } = window.__game
    const built = game['builtRoom']
    const items = game['items']
    if (game.robot.carryingItemId) {
      const carried = items.find(i => i.def.id === game.robot.carryingItemId)
      if (carried) {
        const zone = built.zoneByCategory.get(carried.def.category)
        game.robot.cancelTask('Finishing up!')
        carried.state = 'floor'
        if (zone && game.pickUpItem(carried.def.id)) {
          game.tryPlaceHeldInZone(zone.def.id)
        }
      }
    }
    for (const item of items) {
      if (item.state === 'floor') {
        const zone = built.zoneByCategory.get(item.def.category)
        if (zone && game.pickUpItem(item.def.id)) {
          game.tryPlaceHeldInZone(zone.def.id)
        }
      }
    }
  })
}

try {
  await waitForServer()
  const args = ['--ignore-gpu-blocklist']
  browser = await chromium
    .launch({ args })
    .catch(() => chromium.launch({ args, executablePath: '/usr/bin/chromium' }))
    .catch(() => chromium.launch({ args, channel: 'chrome' }))
  const errors = []

  const en = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'en-US' })
  const page = await openGame(en, errors)
  await page.screenshot({ path: `${out}/01-title-en.png` })

  // Start Room 1 (Cozy Study Nook Tutorial)
  await page.click('[data-action="play"]')
  await page.waitForSelector('[data-screen="hud"].is-active')
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${out}/02-room1-tutorial.png` })

  // Teach Pip the "book" rule by placing r1-book-1 onto r1-bookshelf, then watch Pip help!
  const before = await state(page)
  const taught = await page.evaluate(() => {
    const { game } = window.__game
    return game.pickUpItem('r1-book-1') && game.tryPlaceHeldInZone('r1-bookshelf')
  })
  if (!taught) throw new Error('Failed to pick up and place tutorial book')

  // Let Pip celebrate and autonomously walk toward r1-book-2!
  await page.waitForTimeout(2600)
  await page.screenshot({ path: `${out}/03-room1-pip-helping.png` })
  const mid = await state(page)
  if (mid.mode !== 'playing') throw new Error(`expected playing, got ${mid.mode}`)
  if (!mid.run.learnedRules.includes('book')) throw new Error('Pip did not learn the book rule')
  if (!(mid.run.elapsed > before.run.elapsed)) throw new Error('run clock did not advance')
  console.log(
    `smoke: Room 1 Pip learned=[${mid.run.learnedRules.join(',')}] robotState=${mid.robotState} score=${mid.run.score}`,
  )

  // Clear remaining Room 1 items -> Room Cleared modal & Mansion Door unlocked
  await clearRemainingRoomItems(page)
  await page.waitForSelector('[data-screen="room_clear"].is-active', { timeout: 10_000 })
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${out}/04-room-cleared.png` })

  // Advance into Room 2 (Sunlit Living Parlor)
  await page.click('[data-screen="room_clear"] [data-action="next-room"]')
  await page.waitForSelector('[data-screen="hud"].is-active', { timeout: 15_000 })
  await page.waitForTimeout(1800)
  const r2 = await state(page)
  if (r2.run.roomIndex !== 1) throw new Error(`expected roomIndex 1, got ${r2.run.roomIndex}`)
  if (r2.run.learnedRules.length < 4) throw new Error('Pip lost learned rules across room transition')
  await page.screenshot({ path: `${out}/05-room2-parlor.png` })
  console.log(`smoke: Room 2 entered, carried over ${r2.run.learnedRules.length} rules`)

  // Pause & Settings roundtrip
  await page.keyboard.press('Escape')
  await page.waitForSelector('[data-screen="pause"].is-active')
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${out}/06-pause.png` })
  await page.click('[data-screen="pause"] [data-action="settings"]')
  await page.waitForSelector('[data-screen="settings"].is-active')
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${out}/07-settings.png` })
  await page.keyboard.press('Escape')
  await page.waitForSelector('[data-screen="pause"].is-active')
  await page.waitForTimeout(300)
  if ((await state(page)).mode !== 'paused') throw new Error('leaving Settings with Escape resumed the run')

  // Resume, finish Room 2, enter Room 3 (Grand Mansion Hall)
  await page.click('[data-screen="pause"] [data-action="resume"]')
  await page.waitForSelector('[data-screen="hud"].is-active')
  await clearRemainingRoomItems(page)
  await page.waitForSelector('[data-screen="room_clear"].is-active', { timeout: 10_000 })
  await page.click('[data-screen="room_clear"] [data-action="next-room"]')
  await page.waitForSelector('[data-screen="hud"].is-active', { timeout: 15_000 })
  await page.waitForTimeout(1400)
  const r3 = await state(page)
  if (r3.run.roomIndex !== 2) throw new Error(`expected roomIndex 2, got ${r3.run.roomIndex}`)
  await page.screenshot({ path: `${out}/08-room3-grand-hall.png` })

  // Finish Room 3 -> Mansion Won Results & Robot Training Log
  await clearRemainingRoomItems(page)
  await page.waitForSelector('[data-screen="results"].is-active', { timeout: 10_000 })
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${out}/09-results.png` })
  const done = await state(page)
  if (done.run.phase !== 'won') throw new Error(`expected won run, got ${done.run.phase}`)
  if (done.run.trainingLog.length < 15) throw new Error(`training log too small: ${done.run.trainingLog.length}`)
  console.log(`smoke: Mansion Won! score=${done.run.score} trainingLog=${done.run.trainingLog.length} entries`)
  await en.close()

  // Mobile landscape layout check
  const phone = await browser.newContext({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: 'en-US',
  })
  const phonePage = await openGame(phone, errors)
  await phonePage.tap('[data-action="play"]')
  await phonePage.waitForSelector('[data-screen="hud"].is-active')
  await phonePage.waitForTimeout(1000)
  await phonePage.screenshot({ path: `${out}/10-phone-hud.png` })
  await phone.close()

  if (errors.length) throw new Error(`console errors:\n  ${errors.join('\n  ')}`)
  await browser.close()
  cleanup()
  console.log(`smoke: OK — screenshots in ${out}/`)
} catch (err) {
  await fail(err?.message ?? String(err))
}
