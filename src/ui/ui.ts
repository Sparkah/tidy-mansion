import type { Audio } from '../engine/audio'
import type { I18n } from '../engine/i18n'
import type { Input } from '../engine/input'
import { insertScore, type Quality, type SaveData, type SaveStore } from '../engine/save'
import { ASSET_URLS } from '../game/assetManifest'
import type { HudSnapshot } from '../game/game'
import { ALL_CATEGORIES, CATEGORIES } from '../game/rooms'
import { formatClock, stars, tidyPercent, type RunState } from '../game/rules'

export type Screen = 'boot' | 'title' | 'hud' | 'room_clear' | 'pause' | 'settings' | 'leaderboard' | 'results'

export type UiActions = {
  play(): void
  resume(): void
  restart(): void
  quit(): void
  retryBoot(): void
  toggleRobotAssist(): void
  nextRoom(): void
  settings(patch: Partial<SaveData>): void
}

const ICON = {
  sparkle:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 14.8 9.2 22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8Z" fill="currentColor"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8 5.7 21.4l1.5-7.1L1.8 9.4 9 8.6Z" fill="currentColor"/></svg>',
  pause:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.5" fill="currentColor"/><rect x="14" y="4" width="5" height="16" rx="1.5" fill="currentColor"/></svg>',
  robot:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="7" width="16" height="12" rx="4" fill="currentColor"/><circle cx="9.5" cy="13" r="1.8" fill="#1f1722"/><circle cx="14.5" cy="13" r="1.8" fill="#1f1722"/><rect x="11" y="2.5" width="2" height="4.5" rx="1" fill="currentColor"/><circle cx="12" cy="2.5" r="1.5" fill="#ffd35c"/></svg>',
}

export class Ui {
  screen: Screen = 'boot'
  private readonly root: HTMLElement
  private readonly stack: Screen[] = []
  private hudCache = new Map<string, string>()
  private lastRun?: RunState
  private savedRank = -1
  private navRepeat = 0
  private lastLearnedKey = '__init__'

  constructor(
    private readonly i18n: I18n,
    private readonly save: SaveStore,
    private readonly audio: Audio,
    private readonly input: Input,
    private readonly actions: UiActions,
  ) {
    this.root = document.getElementById('ui')!
    this.root.innerHTML = this.template()
    this.root.addEventListener('click', e => this.onClick(e))
    this.root.addEventListener('input', e => this.onInput(e))
    this.root.addEventListener('focusin', e => {
      if ((e.target as HTMLElement).matches('.btn, .seg button, .toggle')) this.audio.play('ui')
    })
    window.addEventListener('keydown', e => this.onKey(e))
    this.translate()
    this.refreshSettings()
  }

  show(screen: Screen): void {
    this.stack.length = 0
    this.setScreen(screen)
  }

  push(screen: Screen): void {
    this.stack.push(this.screen)
    this.setScreen(screen)
  }

  back(): void {
    const prev = this.stack.pop()
    if (prev) this.setScreen(prev)
    else if (this.screen === 'pause') this.actions.resume()
  }

  private setScreen(screen: Screen): void {
    this.screen = screen
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-screen]')) {
      const keepHud =
        el.dataset.screen === 'hud' &&
        (screen === 'pause' ||
          screen === 'room_clear' ||
          screen === 'results' ||
          (screen === 'settings' && this.stack.includes('pause')))
      const active = el.dataset.screen === screen || keepHud
      el.classList.toggle('is-active', active)
      el.setAttribute('aria-hidden', String(!active))
    }
    this.root.dataset.activeScreen = screen
    if (screen === 'title') this.renderBest()
    if (screen === 'leaderboard') this.renderLeaderboard()
    requestAnimationFrame(() => {
      const first = this.navItems()[0]
      if (first && this.input.method !== 'touch') first.focus({ preventScroll: true })
      else (document.activeElement as HTMLElement | null)?.blur?.()
    })
  }

  setBootProgress(progress: number, status?: string): void {
    const bar = this.q<HTMLElement>('.boot-bar i')
    bar.style.transform = `scaleX(${Math.max(0.05, Math.min(1, progress))})`
    if (status) this.q('.boot-label').textContent = status
    this.q('.boot-retry').classList.add('is-hidden')
  }

  showBootError(message: string): void {
    this.q('.boot-label').textContent = message
    this.q('.boot-retry').classList.remove('is-hidden')
  }

  // ─── HUD Updates ──────────────────────────────────────────────────────────

  updateHud(snap: HudSnapshot): void {
    const { run } = snap
    const pct = tidyPercent(run)
    this.set('roomBadge', `Room ${run.roomIndex + 1} / ${run.totalRooms} • ${snap.roomSizeLabel}`)
    this.set('roomName', snap.roomName)
    this.set('tidyText', `${pct}% (${run.roomTidied}/${run.roomTotal})`)
    this.q<HTMLElement>('.tidy-bar i').style.transform = `scaleX(${Math.max(0.02, pct / 100)})`
    this.set('score', run.score.toLocaleString('en-US'))
    this.set('clock', formatClock(run.elapsed))

    const combo = this.q('.hud-combo')
    combo.classList.toggle('is-active', run.combo > 1)
    if (run.combo > 1) {
      if (this.set('combo', `×${run.combo}`)) {
        combo.classList.remove('pop')
        void combo.offsetWidth
        combo.classList.add('pop')
      }
      this.q<HTMLElement>('.hud-combo-bar i').style.transform = `scaleX(${Math.max(0, Math.min(1, run.comboTimer / 8))})`
    }

    // Robot Brain checklist (only re-render when learned rule list changes)
    const learnedKey = run.learnedRules.join(',')
    if (learnedKey !== this.lastLearnedKey) {
      this.lastLearnedKey = learnedKey
      this.renderRobotMemory(run.learnedRules)
    }
    this.set('robotSkills', this.i18n.t('hud.robotSkills', { count: run.learnedRules.length, total: ALL_CATEGORIES.length }))

    const assistBtn = this.q<HTMLButtonElement>('[data-action="toggle-robot"]')
    assistBtn.classList.toggle('is-on', snap.robotAssistEnabled)
    assistBtn.textContent = this.i18n.t(snap.robotAssistEnabled ? 'hud.robotAssistOn' : 'hud.robotAssistOff')

    // Continue-to-next-room CTA button in HUD when room is cleared
    const nextBtn = this.q<HTMLButtonElement>('.hud-next-room')
    const showNext = run.phase === 'room_complete' && Boolean(snap.nextRoomName)
    nextBtn.classList.toggle('is-hidden', !showNext)
    if (showNext && snap.nextRoomName) {
      nextBtn.textContent = this.i18n.t('hud.nextRoomBtn', { room: snap.nextRoomName })
    }

    // Held item / Hover tooltip bar
    const actionBar = this.q('.hud-action-pill')
    let pillText = ''
    if (snap.heldLabel) {
      pillText = snap.hoverHint ?? this.i18n.t('hud.holding', { item: snap.heldLabel })
    } else if (snap.hoverHint) {
      pillText = snap.hoverHint
    }
    actionBar.classList.toggle('is-active', Boolean(pillText))
    if (pillText) this.set('actionPill', pillText)

    // Tutorial step guide in Room 1
    const tut = this.q('.hint')
    tut.classList.toggle('is-active', Boolean(snap.tutorialMessage))
    if (snap.tutorialMessage) this.set('tutorial', snap.tutorialMessage)

    // Floating 3D-anchored speech bubble above Pip
    const bubble = this.q<HTMLElement>('.robot-bubble')
    if (snap.robotScreenPos && this.screen === 'hud') {
      const clampedX = Math.max(120, Math.min(window.innerWidth - 140, snap.robotScreenPos.x))
      const clampedY = Math.max(88, Math.min(window.innerHeight - 130, snap.robotScreenPos.y))
      bubble.style.transform = `translate(${clampedX}px, ${clampedY}px) translate(-50%, -100%)`
      bubble.classList.add('is-active')
      this.set('robotBubble', snap.robotBubble)
    } else {
      bubble.classList.remove('is-active')
    }
  }

  private renderRobotMemory(learned: readonly string[]): void {
    const set = new Set(learned)
    const list = this.q('.robot-rules-list')
    list.innerHTML = ALL_CATEGORIES.map(cat => {
      const meta = CATEGORIES[cat]
      const on = set.has(cat)
      return `<li class="${on ? 'is-learned' : ''}"><i style="--dot:${meta.accentHex}"></i><span>${meta.ruleText}</span><b>${on ? '✓' : '—'}</b></li>`
    }).join('')
  }

  popup(text: string, at: { x: number; y: number }, kind: 'score' | 'teach' | 'robot' | 'wrong'): void {
    const el = document.createElement('div')
    el.className = `popup popup-${kind}`
    el.textContent = text
    el.style.left = `${Math.max(80, Math.min(window.innerWidth - 80, at.x))}px`
    el.style.top = `${Math.max(70, Math.min(window.innerHeight - 70, at.y))}px`
    this.q('.popups').append(el)
    el.addEventListener('animationend', () => el.remove())
  }

  banner(text: string): void {
    const el = this.q('.banner')
    el.textContent = text
    el.classList.remove('show')
    void (el as HTMLElement).offsetWidth
    el.classList.add('show')
  }

  showRoomCleared(run: RunState, currentRoomName: string, nextRoomName: string): void {
    this.q('.rc-title').textContent = this.i18n.t('room.clearedBanner', { room: currentRoomName })
    this.q('.rc-sub').textContent = this.i18n.t('room.unlockedSub', { count: run.learnedRules.length })
    this.q('.rc-cta-text').textContent = this.i18n.t('room.continueCta', { room: nextRoomName })
    this.q('.rc-stats').textContent = `${run.roomTidied}/${run.roomTotal} items tidy • ${run.learnedRules.length} rules learned by Pip`
    this.show('room_clear')
  }

  // ─── Results Screen ───────────────────────────────────────────────────────

  showResults(run: RunState): void {
    this.lastRun = run
    this.savedRank = -1
    const el = this.q('[data-screen="results"]')
    el.classList.add('is-won')

    const n = stars(run)
    for (const [i, s] of this.qa('.results-stars .star').entries()) {
      s.classList.toggle('is-on', i < n)
      ;(s as HTMLElement).style.animationDelay = `${0.25 + i * 0.2}s`
    }

    const fmt = (v: number) => v.toLocaleString('en-US')
    this.q('.r-items').textContent = `${run.totalTidied} / ${run.grandTotalItems}`
    this.q('.r-rules').textContent = `${run.learnedRules.length} / ${ALL_CATEGORIES.length}`
    this.q('.r-robot').textContent = `${run.robotPlacements}`
    this.q('.r-time').textContent = formatClock(run.elapsed)
    this.q('.r-speed-bonus').textContent = `+${fmt(run.speedBonus)}`
    this.q('.r-mansion-bonus').textContent = `+${fmt(run.mansionBonus)}`
    this.q('.r-total').textContent = fmt(run.score)

    // Populate Robot Training Dataset preview (JSON) for Play with Purposes demo
    const logPre = this.q<HTMLPreElement>('.training-log-pre')
    logPre.textContent = JSON.stringify(
      {
        game: 'Tidy Mansion',
        purpose: 'Teach a virtual household robot where everyday objects belong through play',
        learnedRules: run.learnedRules.map(cat => ({
          category: cat,
          object: CATEGORIES[cat].label,
          destination: CATEGORIES[cat].zoneLabel,
        })),
        demonstrations: run.trainingLog,
      },
      null,
      2,
    )
    logPre.classList.add('is-hidden')
    this.q('[data-action="toggle-log"] span').textContent = this.i18n.t('results.exportLog')

    const best = this.save.data.leaderboard[0]?.score ?? 0
    this.q('.results-best').classList.toggle('is-active', !run.unranked && run.score > best && run.score > 0)
    const form = this.q('.results-save')
    form.classList.toggle(
      'is-hidden',
      run.unranked || run.score <= 0 || insertScore(this.save.data.leaderboard, this.entry(run)).rank < 0,
    )
    form.classList.remove('is-saved')
    this.q<HTMLInputElement>('.results-name').value = this.save.data.playerName
    this.q('.results-rank').textContent = ''
    this.translate()
    this.show('results')
  }

  private entry(run: RunState) {
    return {
      name: this.q<HTMLInputElement>('.results-name')?.value.trim().slice(0, 16) || this.save.data.playerName,
      score: run.score,
      seconds: Math.round(run.elapsed),
      at: Date.now(),
    }
  }

  private saveScore(): void {
    if (!this.lastRun || this.lastRun.unranked || this.savedRank >= 0) return
    const entry = this.entry(this.lastRun)
    const { board, rank } = insertScore(this.save.data.leaderboard, entry)
    this.save.update({ leaderboard: board, playerName: entry.name })
    this.savedRank = rank
    this.q('.results-save').classList.add('is-saved')
    this.q('.results-rank').textContent = rank >= 0 ? this.i18n.t('results.rank', { rank: rank + 1 }) : ''
    this.audio.play('ui')
  }

  private renderLeaderboard(): void {
    const list = this.q('.board')
    const board = this.save.data.leaderboard
    if (board.length === 0) {
      list.innerHTML = `<li class="board-empty">${this.i18n.t('leaderboard.empty')}</li>`
      return
    }
    list.innerHTML = board
      .map(
        (e, i) =>
          `<li class="${i === this.savedRank ? 'is-me' : ''}"><b>${i + 1}</b><span class="board-name"></span><span>${formatClock(e.seconds)}</span><em>${e.score.toLocaleString('en-US')}</em></li>`,
      )
      .join('')
    list.querySelectorAll('.board-name').forEach((el, i) => (el.textContent = board[i].name))
  }

  private renderBest(): void {
    const best = this.save.data.leaderboard[0]?.score ?? 0
    const el = this.q('.title-best')
    el.classList.toggle('is-hidden', best <= 0)
    el.textContent = this.i18n.t('menu.best', { score: best.toLocaleString('en-US') })
  }

  refreshSettings(): void {
    const d = this.save.data
    this.q<HTMLInputElement>('[name="musicVolume"]').value = String(d.musicVolume)
    this.q<HTMLInputElement>('[name="sfxVolume"]').value = String(d.sfxVolume)
    this.q<HTMLInputElement>('[name="sensitivity"]').value = String(d.sensitivity)
    for (const t of this.qa<HTMLButtonElement>('.toggle')) {
      const on = d[t.dataset.setting as 'muted' | 'invertY' | 'reducedMotion'] === true
      t.setAttribute('aria-pressed', String(on))
      t.querySelector('span')!.setAttribute('data-i18n', on ? 'settings.on' : 'settings.off')
    }
    for (const b of this.qa<HTMLButtonElement>('.seg button')) {
      const key = b.parentElement!.dataset.setting as 'quality'
      if (key === 'quality') b.setAttribute('aria-pressed', String(b.dataset.value === d.quality))
    }
    for (const r of this.qa<HTMLInputElement>('input[type="range"]')) {
      r.style.setProperty('--fill', `${((Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min))) * 100}%`)
    }
    this.translate()
  }

  // ─── Events ───────────────────────────────────────────────────────────────

  private onClick(e: MouseEvent): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action], .toggle, .seg button')
    if (!target) return
    this.audio.unlock()
    if (target.matches('.toggle')) {
      const key = target.dataset.setting as 'muted' | 'invertY' | 'reducedMotion'
      this.actions.settings({ [key]: !this.save.data[key] })
      this.refreshSettings()
      this.audio.play('ui')
      return
    }
    if (target.matches('.seg button')) {
      const key = target.parentElement!.dataset.setting
      if (key === 'quality') this.actions.settings({ quality: target.dataset.value as Quality })
      this.refreshSettings()
      this.audio.play('ui')
      return
    }
    switch (target.dataset.action) {
      case 'play':
        this.actions.play()
        break
      case 'resume':
        this.actions.resume()
        break
      case 'restart':
        this.actions.restart()
        break
      case 'quit':
        this.actions.quit()
        break
      case 'retry-boot':
        this.actions.retryBoot()
        break
      case 'toggle-robot':
        this.actions.toggleRobotAssist()
        break
      case 'next-room':
        this.show('hud')
        this.actions.nextRoom()
        break
      case 'stay-room':
        this.show('hud')
        break
      case 'toggle-log': {
        const pre = this.q('.training-log-pre')
        const hidden = pre.classList.toggle('is-hidden')
        target.querySelector('span')!.textContent = this.i18n.t(hidden ? 'results.exportLog' : 'results.hideLog')
        this.audio.play('ui')
        break
      }
      case 'settings':
        this.push('settings')
        break
      case 'leaderboard':
        this.push('leaderboard')
        break
      case 'back':
        this.back()
        break
      case 'save-score':
        this.saveScore()
        break
      case 'pause':
        window.dispatchEvent(new CustomEvent('game:pause'))
        break
    }
  }

  private onInput(e: Event): void {
    const el = e.target as HTMLInputElement
    if (el.type !== 'range') return
    el.style.setProperty('--fill', `${((Number(el.value) - Number(el.min)) / (Number(el.max) - Number(el.min))) * 100}%`)
    this.actions.settings({ [el.name]: Number(el.value) } as Partial<SaveData>)
  }

  private onKey(e: KeyboardEvent): void {
    if (this.screen === 'hud' || this.screen === 'boot') return
    const typing = (e.target as HTMLElement).matches?.('input[type="text"]')
    if ((e.code === 'Escape' || (e.code === 'Backspace' && !typing)) && this.screen !== 'title') {
      if (this.screen !== 'pause' && this.screen !== 'results') {
        e.preventDefault()
        this.input.consume('pause')
        if (this.screen === 'room_clear') this.show('hud')
        else this.back()
      }
      return
    }
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      e.preventDefault()
      this.moveFocus(e.code === 'ArrowDown' ? 1 : -1)
    }
  }

  frame(frameSeconds: number): void {
    if (this.screen === 'hud' || this.screen === 'boot') return
    if (this.input.method !== 'gamepad') {
      this.input.consume('confirm')
      this.input.consume('back')
      return
    }
    const y = this.input.move.y
    this.navRepeat = Math.max(0, this.navRepeat - frameSeconds)
    if (Math.abs(y) > 0.6 && this.navRepeat <= 0) {
      this.moveFocus(y < 0 ? 1 : -1)
      this.navRepeat = 0.22
    } else if (Math.abs(y) < 0.3) {
      this.navRepeat = 0
    }
    if (this.input.consume('confirm')) (document.activeElement as HTMLElement | null)?.click()
    if (this.input.consume('back') && this.screen !== 'title') this.back()
  }

  private navItems(): HTMLElement[] {
    const screen = this.q(`[data-screen="${this.screen}"]`)
    return [...screen.querySelectorAll<HTMLElement>('[data-nav]')].filter(
      el => el.offsetParent !== null && !el.closest('.is-hidden'),
    )
  }

  private moveFocus(dir: 1 | -1): void {
    const items = this.navItems()
    if (items.length === 0) return
    const current = items.indexOf(document.activeElement as HTMLElement)
    items[(current + dir + items.length) % items.length].focus()
  }

  private translate(): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n]')) {
      el.textContent = this.i18n.t(el.dataset.i18n!)
    }
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n-label]')) {
      el.setAttribute('aria-label', this.i18n.t(el.dataset.i18nLabel!))
    }
    for (const el of this.root.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) {
      el.placeholder = this.i18n.t(el.dataset.i18nPlaceholder!)
    }
    if (this.screen === 'title') this.renderBest()
    if (this.screen === 'leaderboard') this.renderLeaderboard()
    this.hudCache.clear()
    document.title = 'Tidy Mansion'
  }

  private set(slot: string, text: string): boolean {
    if (this.hudCache.get(slot) === text) return false
    this.hudCache.set(slot, text)
    this.q(`[data-slot="${slot}"]`).textContent = text
    return true
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.root.querySelector<T>(sel)!
  }

  private qa<T extends HTMLElement = HTMLElement>(sel: string): T[] {
    return [...this.root.querySelectorAll<T>(sel)]
  }

  private template(): string {
    const range = (name: string, label: string, min: number, max: number, step: number) =>
      `<label class="row"><span data-i18n="${label}"></span><input data-nav type="range" name="${name}" min="${min}" max="${max}" step="${step}"></label>`
    const toggle = (setting: string, label: string) =>
      `<div class="row"><span data-i18n="${label}"></span><button data-nav class="toggle" data-setting="${setting}" aria-pressed="false"><i></i><span></span></button></div>`
    return /* html */ `
<section class="screen screen-boot is-active" data-screen="boot">
  <img class="boot-crest" src="${ASSET_URLS.favicon}" alt="Tidy Mansion crest" width="112" height="112" />
  <div class="boot-logo" data-i18n="game.title"></div>
  <div class="boot-bar"><i></i></div>
  <div class="boot-label" data-i18n="boot.loading"></div>
  <button class="btn btn-small boot-retry is-hidden" data-action="retry-boot"><span data-i18n="boot.retry"></span></button>
</section>

<section class="screen screen-title" data-screen="title">
  <div class="title-vignette"></div>
  <div class="title-best is-hidden"></div>
  <div class="title-block">
    <div class="logo">
      <img class="logo-crest" src="${ASSET_URLS.favicon}" alt="" width="76" height="76" />
      <h1 class="logo-text" data-i18n="game.title"></h1>
    </div>
    <p class="tagline" data-i18n="game.tagline"></p>
    <div class="title-pill">3 Mansion Rooms • Teach Virtual Robot Pip • Play with Purposes</div>
    <nav class="menu">
      <button data-nav class="btn btn-primary" data-action="play"><span data-i18n="menu.play"></span></button>
      <button data-nav class="btn" data-action="leaderboard"><span data-i18n="menu.leaderboard"></span></button>
      <button data-nav class="btn" data-action="settings"><span data-i18n="menu.settings"></span></button>
    </nav>
  </div>
  <footer class="bottom-bar"><div class="prompts"><span><kbd>Click</kbd> Pick up &amp; place</span><span><kbd>Drag</kbd> Orbit 3D room</span></div><small data-i18n="credits.fonts"></small></footer>
</section>

<section class="screen screen-hud" data-screen="hud">
  <div class="popups"></div>
  <div class="robot-bubble"><span class="robot-bubble-icon">${ICON.robot}</span><span data-slot="robotBubble"></span></div>

  <div class="hud-top-left">
    <div class="hud-room-card">
      <div class="hud-room-badge" data-slot="roomBadge"></div>
      <div class="hud-room-name" data-slot="roomName"></div>
      <div class="tidy-row">
        <span data-i18n="hud.tidy"></span>
        <b data-slot="tidyText">0%</b>
      </div>
      <div class="tidy-bar"><i></i></div>
    </div>
    <div class="hud-score"><span data-i18n="hud.score"></span><b data-slot="score">0</b></div>
  </div>

  <div class="hud-top-center">
    <div class="hud-clock"><b data-slot="clock">0:00</b></div>
    <button class="btn btn-primary btn-small hud-next-room is-hidden" data-action="next-room"></button>
  </div>

  <div class="hud-top-right">
    <div class="robot-card">
      <div class="robot-card-head">
        <span class="robot-card-icon">${ICON.robot}</span>
        <div>
          <div class="robot-card-title" data-i18n="hud.robotBrain"></div>
          <div class="robot-card-sub" data-slot="robotSkills">0 / 8 rules learned</div>
        </div>
      </div>
      <ul class="robot-rules-list"></ul>
      <button class="robot-toggle-btn is-on" data-action="toggle-robot"></button>
    </div>
    <button class="hud-pause" data-action="pause" data-i18n-label="touch.pause">${ICON.pause}</button>
  </div>

  <div class="hud-combo"><b data-slot="combo"></b><span data-i18n="hud.combo"></span><div class="hud-combo-bar"><i></i></div></div>
  <div class="banner"></div>
  <div class="hud-action-pill"><span class="pill-sparkle">${ICON.sparkle}</span><span data-slot="actionPill"></span></div>
  <div class="hint"><span data-slot="tutorial"></span></div>
  <div class="hud-controls-tip" data-i18n="hud.controlsBar"></div>
</section>

<section class="screen screen-modal" data-screen="room_clear">
  <div class="modal modal-room-clear">
    <div class="rc-badge">${ICON.sparkle}</div>
    <h2 class="modal-title rc-title"></h2>
    <p class="rc-sub"></p>
    <div class="rc-stats"></div>
    <nav class="menu menu-row">
      <button data-nav class="btn btn-primary" data-action="next-room"><span class="rc-cta-text"></span></button>
      <button data-nav class="btn" data-action="stay-room"><span data-i18n="room.stayCta"></span></button>
    </nav>
  </div>
</section>

<section class="screen screen-pause screen-modal" data-screen="pause">
  <div class="modal">
    <h2 class="modal-title" data-i18n="pause.title"></h2>
    <nav class="menu">
      <button data-nav class="btn btn-primary" data-action="resume"><span data-i18n="menu.continue"></span></button>
      <button data-nav class="btn" data-action="restart"><span data-i18n="menu.restart"></span></button>
      <button data-nav class="btn" data-action="settings"><span data-i18n="menu.settings"></span></button>
      <button data-nav class="btn" data-action="quit"><span data-i18n="menu.quit"></span></button>
    </nav>
  </div>
</section>

<section class="screen screen-settings screen-modal" data-screen="settings">
  <div class="modal modal-wide">
    <h2 class="modal-title" data-i18n="settings.title"></h2>
    <div class="settings-grid">
      <fieldset><legend data-i18n="settings.audio"></legend>
        ${range('musicVolume', 'settings.music', 0, 1, 0.05)}
        ${range('sfxVolume', 'settings.sfx', 0, 1, 0.05)}
        ${toggle('muted', 'settings.mute')}
      </fieldset>
      <fieldset><legend data-i18n="settings.controls"></legend>
        ${range('sensitivity', 'settings.sensitivity', 0.2, 3, 0.1)}
        ${toggle('invertY', 'settings.invertY')}
      </fieldset>
      <fieldset><legend data-i18n="settings.display"></legend>
        <div class="row"><span data-i18n="settings.quality"></span><div class="seg" data-setting="quality">
          <button data-nav data-value="low" data-i18n="settings.quality.low"></button><button data-nav data-value="medium" data-i18n="settings.quality.medium"></button><button data-nav data-value="high" data-i18n="settings.quality.high"></button>
        </div></div>
        ${toggle('reducedMotion', 'settings.reducedMotion')}
      </fieldset>
    </div>
    <nav class="menu menu-row"><button data-nav class="btn" data-action="back"><span data-i18n="menu.back"></span></button></nav>
  </div>
</section>

<section class="screen screen-leaderboard screen-modal" data-screen="leaderboard">
  <div class="modal">
    <h2 class="modal-title" data-i18n="leaderboard.title"></h2>
    <div class="board-head"><b>#</b><span></span><span data-i18n="leaderboard.time"></span><em data-i18n="leaderboard.score"></em></div>
    <ol class="board"></ol>
    <nav class="menu menu-row"><button data-nav class="btn" data-action="back"><span data-i18n="menu.back"></span></button></nav>
  </div>
</section>

<section class="screen screen-results screen-modal" data-screen="results">
  <div class="modal modal-results">
    <div class="results-stars">${`<span class="star">${ICON.star}</span>`.repeat(3)}</div>
    <h2 class="results-title modal-title" data-i18n="results.won"></h2>
    <div class="results-best" data-i18n="results.newBest"></div>
    <dl class="results-table">
      <div><dt data-i18n="results.items"></dt><dd class="r-items"></dd></div>
      <div><dt data-i18n="results.rules"></dt><dd class="r-rules"></dd></div>
      <div><dt data-i18n="results.robotAssists"></dt><dd class="r-robot"></dd></div>
      <div><dt data-i18n="results.time"></dt><dd class="r-time"></dd></div>
      <div><dt data-i18n="results.speedBonus"></dt><dd class="r-speed-bonus"></dd></div>
      <div><dt data-i18n="results.mansionBonus"></dt><dd class="r-mansion-bonus"></dd></div>
      <div class="r-total-row"><dt data-i18n="results.total"></dt><dd class="r-total"></dd></div>
    </dl>
    <pre class="training-log-pre is-hidden"></pre>
    <div class="results-save">
      <input data-nav class="results-name" type="text" maxlength="16" autocomplete="off" spellcheck="false" data-i18n-placeholder="results.name">
      <button data-nav class="btn btn-small" data-action="save-score"><span data-i18n="results.save"></span></button>
      <span class="results-saved" data-i18n="results.saved"></span>
      <span class="results-rank"></span>
    </div>
    <nav class="menu menu-row">
      <button data-nav class="btn btn-small" data-action="toggle-log"><span data-i18n="results.exportLog"></span></button>
      <button data-nav class="btn btn-primary" data-action="restart"><span data-i18n="results.retry"></span></button>
      <button data-nav class="btn" data-action="quit"><span data-i18n="results.title"></span></button>
    </nav>
  </div>
</section>`
  }
}
