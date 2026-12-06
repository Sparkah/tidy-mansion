import type { Audio } from '../engine/audio'
import type { HandControlMode } from '../engine/handControls'
import type { I18n } from '../engine/i18n'
import type { Input } from '../engine/input'
import { insertScore, type Quality, type SaveData, type SaveStore } from '../engine/save'
import { ASSET_URLS } from '../game/assetManifest'
import type { HudSnapshot } from '../game/game'
import { ALL_CATEGORIES, type CleaningTool } from '../game/rooms'
import { formatClock, type MansionRules, type ScoreSummary } from '../game/rules'

export type Screen = 'boot' | 'title' | 'hud' | 'room_clear' | 'pause' | 'settings' | 'leaderboard' | 'results'

export type UiActions = {
  playSolo(): void
  resume(): void
  restart(): void
  quit(): void
  retryBoot(): void
  selectTool(tool: CleaningTool): void
  triggerSense(): void
  nextRoom(): void
  toggleHandCam(): void
  setHandMode(mode: HandControlMode): void
  toggleHeadLook(): void
  recenterHead(): void
  settings(patch: Partial<SaveData>): void
}

const ICON = {
  sparkle:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 14.8 9.2 22 12l-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8Z" fill="currentColor"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8 5.7 21.4l1.5-7.1L1.8 9.4 9 8.6Z" fill="currentColor"/></svg>',
  pause:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1.5" fill="currentColor"/><rect x="14" y="4" width="5" height="16" rx="1.5" fill="currentColor"/></svg>',
  wipes:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="9" width="16" height="9" rx="3" fill="currentColor"/><circle cx="8.5" cy="13.5" r="1.1" fill="#201724"/><circle cx="12.5" cy="12" r="1.1" fill="#201724"/><circle cx="15.5" cy="14.5" r="1.1" fill="#201724"/><path d="M7 6c1.5-1.5 3.5-1.5 5 0M14 5c1-1 2.5-1 3.5 0" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>',
  hoover:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="15" width="9" height="4" rx="1.5" fill="currentColor"/><path d="M8 15 15 6h5v5h-4l-4 4" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linejoin="round"/><circle cx="18" cy="8.5" r="2.2" fill="#201724"/></svg>',
  trash:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1.2 3h-3.6L9 4Z" fill="currentColor"/><path d="M6.5 9.5C6.5 7.5 8.5 7 12 7s5.5.5 5.5 2.5c0 3 1.5 5 1 8.5-.3 2-2.5 3-6.5 3s-6.2-1-6.5-3c-.5-3.5 1-5.5 1-8.5Z" fill="currentColor"/></svg>',
  hands:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12V6.5a1.2 1.2 0 1 1 2.4 0V11h.8V5.2a1.2 1.2 0 1 1 2.4 0V11h.8V6a1.2 1.2 0 1 1 2.4 0v5.5h.8V8.5a1.2 1.2 0 1 1 2.4 0V15c0 3.5-2.6 6-6 6h-1.2C8.8 21 6.5 19 5.3 16l-1.5-3.2a1.2 1.2 0 0 1 2.1-1.1L7 13.5V12Z" fill="currentColor"/></svg>',
  webcam:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="10" r="6" stroke="currentColor" stroke-width="2.2" fill="none"/><circle cx="12" cy="10" r="2.3" fill="currentColor"/><path d="M7 19h10l-1.5-3h-7L7 19Z" fill="currentColor"/></svg>',
  eyeOpen:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z" stroke="currentColor" stroke-width="2.1" fill="none" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>',
  eyeOff:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.6A10.6 10.6 0 0 1 12 5.5c6.2 0 10 6.5 10 6.5a18.2 18.2 0 0 1-3.3 4M6.5 7.4C3.7 9.3 2 12 2 12s3.8 6.5 10 6.5c1.4 0 2.7-.3 3.9-.8" stroke="currentColor" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.6" stroke="currentColor" stroke-width="2" fill="none"/></svg>',
}

const HAND_MODE_HINT: Record<HandControlMode, string> = {
  air: 'Head rotates wide aim ring · Left/Right Eye Wink switches tool · Open Mouth uses tool',
  finger: 'Index fingertip aims exact bubble · Open Mouth or Pinch pops · Left/Right Wink switches tool',
  hybrid: 'Head rotates view · Left/Right Wink switches tool · Open Mouth uses tool · Hand optional',
}

export class Ui {
  screen: Screen = 'boot'
  private readonly root: HTMLElement
  private readonly stack: Screen[] = []
  private hudCache = new Map<string, string>()
  private lastSummary?: ScoreSummary
  private savedRank = -1
  private navRepeat = 0
  private helpOpen = false
  private hudHidden = false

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

  get handPreviewCanvas(): HTMLCanvasElement | null {
    return this.root.querySelector<HTMLCanvasElement>('.hand-preview-canvas')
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
    this.q<HTMLElement>('.boot-bar i').style.transform = `scaleX(${Math.max(0.05, Math.min(1, progress))})`
    if (status) this.q('.boot-label').textContent = status
    this.q('.boot-retry').classList.add('is-hidden')
  }

  showBootError(message: string): void {
    this.q('.boot-label').textContent = message
    this.q('.boot-retry').classList.remove('is-hidden')
  }

  // ─── First-Person Gameplay HUD ─────────────────────────────────────────────

  updateHud(snap: HudSnapshot): void {
    this.set('roomBadge', snap.roomBadge)
    this.set('roomName', snap.roomName)
    this.set('tidyText', `${snap.roomPercent}%`)
    this.q<HTMLElement>('.tidy-bar i').style.transform = `scaleX(${Math.max(0.02, snap.roomPercent / 100)})`
    this.set('score', snap.score.toLocaleString('en-US'))
    this.set('clock', formatClock(snap.elapsed))

    // 6-Category Room Task Checklist (including Bubble Wrap & Silicone Pop-Its!)
    const c = snap.counts
    this.setCheck('stains', `Wash Stains`, c.stainsDone, c.stainsTotal)
    this.setCheck('dust', `Hoover Dust`, c.dustDone, c.dustTotal)
    this.setCheck('trash', `Bag Trash`, c.trashDone, c.trashTotal)
    this.setCheck('fixes', `Little Fixes`, c.fixesDone, c.fixesTotal)
    this.setCheck('props', `Tidy Props`, c.propsDone, c.propsTotal)
    this.setCheck('poppables', `Pop & Tidy`, c.poppablesDone, c.poppablesTotal)

    // Combo badge
    const combo = this.q('.hud-combo')
    combo.classList.toggle('is-active', snap.combo > 1)
    if (snap.combo > 1) {
      if (this.set('combo', `×${snap.combo}`)) {
        combo.classList.remove('pop')
        void combo.offsetWidth
        combo.classList.add('pop')
      }
      this.q<HTMLElement>('.hud-combo-bar i').style.transform = `scaleX(${Math.max(0, Math.min(1, snap.comboTimer / 8.5))})`
    }

    // Center crosshair vs Floating Webcam Fingertip Reticle
    const hand = snap.hand
    const fingerActive = hand.enabled && hand.handVisible && (hand.mode === 'finger' || hand.mode === 'hybrid')
    const reticle = this.q('.reticle')
    const handReticle = this.q('.hand-reticle')
    const promptBox = this.q('.reticle-prompt')

    reticle.classList.toggle('is-dimmed', fingerActive)
    reticle.classList.toggle('is-targeted', !fingerActive && Boolean(snap.targetPrompt))
    reticle.classList.toggle('is-wrong', !fingerActive && Boolean(snap.targetPrompt?.wrongTool))
    reticle.classList.toggle('is-cam-wide', hand.enabled && !fingerActive)
    reticle.classList.toggle('is-cam-acting', hand.enabled && !fingerActive && hand.faceVisible && hand.mouthOpen)

    handReticle.classList.toggle('is-active', fingerActive)
    if (fingerActive) {
      handReticle.style.left = `${(hand.cursorX * 100).toFixed(2)}%`
      handReticle.style.top = `${(hand.cursorY * 100).toFixed(2)}%`
      handReticle.classList.toggle('is-pinch', hand.pinching)
      handReticle.classList.toggle('is-scrub', hand.scrubbing)
      handReticle.classList.toggle('is-hoover', hand.hoovering)
      handReticle.classList.toggle('is-targeted', Boolean(snap.targetPrompt))
    }

    promptBox.classList.toggle('is-active', Boolean(snap.targetPrompt))
    if (fingerActive) {
      promptBox.style.left = `${Math.max(14, Math.min(86, hand.cursorX * 100)).toFixed(2)}%`
      promptBox.style.top = `calc(${Math.max(12, Math.min(80, hand.cursorY * 100)).toFixed(2)}% + 28px)`
    } else {
      promptBox.style.left = '50%'
      promptBox.style.top = hand.enabled ? 'calc(50% + 56px)' : 'calc(50% + 24px)'
    }

    if (snap.targetPrompt) {
      this.set('promptTitle', snap.targetPrompt.title)
      this.set('promptAction', snap.targetPrompt.action)
      const progWrap = this.q('.prompt-prog')
      const hasProg = snap.targetPrompt.progress !== null
      progWrap.classList.toggle('is-hidden', !hasProg)
      if (hasProg && snap.targetPrompt.progress !== null) {
        const pct = Math.round(snap.targetPrompt.progress * 100)
        this.q<HTMLElement>('.prompt-prog i').style.transform = `scaleX(${Math.max(0.03, snap.targetPrompt.progress)})`
        this.set('promptPct', snap.targetPrompt.progressLabel ?? `${pct}% clean`)
      }
    }

    // Held object banner
    const heldPill = this.q('.hud-held-pill')
    heldPill.classList.toggle('is-active', Boolean(snap.heldLabel))
    if (snap.heldLabel) this.set('heldPill', `Carrying: ${snap.heldLabel} (Aim at matching furniture & Click/Pinch)`)

    // Active tool hotbar slot
    for (const btn of this.qa<HTMLButtonElement>('.tool-slot')) {
      btn.classList.toggle('is-selected', btn.dataset.tool === snap.activeTool)
    }

    // Dirt Sense button state
    const senseBtn = this.q<HTMLButtonElement>('[data-action="sense"]')
    senseBtn.classList.toggle('is-active', snap.senseActive)
    senseBtn.textContent = snap.senseActive
      ? 'Dirt Sense ON'
      : snap.senseCooldown > 0
        ? `Sense (${Math.ceil(snap.senseCooldown)}s)`
        : 'Dirt Sense [Q]'

    // Next Room CTA when 100% spotless
    const nextBtn = this.q<HTMLButtonElement>('.hud-next-room')
    const showNext = snap.doorUnlocked && Boolean(snap.nextRoomName)
    nextBtn.classList.toggle('is-hidden', !showNext)
    if (showNext && snap.nextRoomName) {
      nextBtn.textContent = `Enter ${snap.nextRoomName} →`
    }

    // Webcam Hand-Gesture Controls HUD Widget
    const handToggleBtn = this.q<HTMLButtonElement>('[data-action="toggle-hand"]')
    handToggleBtn.classList.toggle('is-on', hand.enabled)
    handToggleBtn.classList.toggle('is-loading', hand.status === 'loading')
    this.set(
      'handToggleLabel',
      hand.status === 'loading' ? 'Starting Cam...' : hand.enabled ? 'Face Cam: ON' : 'Face Cam: OFF',
    )

    const handPanel = this.q('.hand-panel')
    handPanel.classList.toggle('is-hidden', !hand.enabled && hand.status !== 'error')
    for (const mb of this.qa<HTMLButtonElement>('.hand-mode-btn')) {
      mb.classList.toggle('is-active', mb.dataset.handMode === hand.mode)
    }
    this.set('handGesture', hand.errorMessage ? hand.errorMessage : hand.gestureLabel)
    this.set('handCheat', HAND_MODE_HINT[hand.mode])
    const gestureBadge = this.q('.hand-gesture-badge')
    gestureBadge.classList.toggle('is-active', (hand.faceVisible || hand.handVisible) && hand.gesture !== 'none')
    gestureBadge.classList.toggle('is-error', hand.status === 'error')
    this.q('.hand-preview-wrap').classList.toggle('is-hidden', !hand.enabled)
    this.q('.cam-live-status').classList.toggle('is-hidden', !hand.enabled)
    this.q('.cam-face-actions').classList.toggle('is-hidden', !hand.enabled)

    // Live Wink / Mouth / Head telemetry badges + highlighted legend rows
    if (hand.enabled) {
      const winkChip = this.q('.cam-chip-wink')
      const winkLit = hand.faceVisible && (hand.winkLabel === 'Left ←' || hand.winkLabel === 'Right →')
      winkChip.classList.toggle('is-active', winkLit)
      this.set('camWink', !hand.faceVisible ? 'Wink: --' : `Wink: ${hand.winkLabel}`)

      const mouthChip = this.q('.cam-chip-mouth')
      mouthChip.classList.toggle('is-active', hand.faceVisible && hand.mouthOpen)
      this.set(
        'camMouth',
        !hand.faceVisible ? 'Mouth: --' : hand.mouthOpen ? 'Mouth: OPEN' : 'Mouth: Closed',
      )

      const headChip = this.q('.cam-chip-head')
      const headMoving =
        hand.faceVisible && hand.headLookEnabled && (Math.abs(hand.headTurnYaw) > 0.08 || Math.abs(hand.headTurnPitch) > 0.08)
      headChip.classList.toggle('is-active', headMoving)
      this.set('camHead', `Head: ${hand.headLabel}`)

      const headBtn = this.q<HTMLButtonElement>('[data-action="toggle-head-look"]')
      headBtn.classList.toggle('is-on', hand.headLookEnabled)
      headBtn.textContent = hand.headLookEnabled ? 'Head Look: ON' : 'Head Look: OFF'

      // Highlight live gesture legend rows so controls are unmistakable at a glance!
      this.q('[data-leg="wink"]').classList.toggle('is-lit', winkLit)
      this.q('[data-leg="mouth"]').classList.toggle('is-lit', hand.faceVisible && hand.mouthOpen)
      this.q('[data-leg="head"]').classList.toggle('is-lit', headMoving)
      this.q('[data-leg="area"]').classList.toggle('is-lit', !fingerActive && Boolean(snap.targetPrompt))
    }

    // Bottom subtle control reminder
    const lockHint = this.q('.hud-controls-tip')
    lockHint.textContent = hand.enabled
      ? 'Face Cam Active: Left/Right Eye Wink = Switch Tool · Open Mouth = Use Tool · Head L/R/U/D = Look · [R] Center Head · WASD Walks!'
      : snap.pointerLocked
        ? 'WASD Move · Mouse Look · Left-Click Scrub/Pop · 1–4 Tools · E Quick Interact · Q Dirt Sense · Esc Pause'
        : 'Click room to look around (or Right-Drag) · WASD Walk · 1–4 Tools · Left-Click Clean/Pop · Click Face Cam or ? Controls!'
  }

  private setCheck(key: string, label: string, done: number, total: number): void {
    const li = this.q(`[data-check="${key}"]`)
    const complete = total > 0 && done >= total
    li.classList.toggle('is-done', complete)
    this.set(`chk_${key}`, `${label}: ${done}/${total}`)
  }

  popup(text: string, at: { x: number; y: number }, kind: 'score' | 'teach' | 'robot' | 'wrong'): void {
    const el = document.createElement('div')
    el.className = `popup popup-${kind}`
    el.textContent = text
    el.style.left = `${Math.max(90, Math.min(window.innerWidth - 90, at.x))}px`
    el.style.top = `${Math.max(80, Math.min(window.innerHeight - 90, at.y))}px`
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

  showRoomCleared(summary: ScoreSummary, currentRoomName: string, nextRoomName: string): void {
    this.q('.rc-title').textContent = `${currentRoomName} Spotless!`
    this.q('.rc-sub').textContent = `Grand doors unlocked! Your desk and room sparkle — step into the next bigger mansion room.`
    this.q('.rc-cta-text').textContent = `Enter ${nextRoomName}`
    this.q('.rc-stats').textContent =
      `${summary.stainsCleaned} stains · ${summary.dustVacuumed} hoovered · ${summary.bubblesPopped} bubbles popped · ${summary.trashBagged} trash · ${summary.fixesCompleted} fixes`
    this.show('room_clear')
  }

  showResults(summary: ScoreSummary, rules: MansionRules): void {
    this.lastSummary = summary
    this.savedRank = -1
    const el = this.q('[data-screen="results"]')
    el.classList.add('is-won')

    for (const [i, s] of this.qa('.results-stars .star').entries()) {
      s.classList.toggle('is-on', i < summary.stars)
      ;(s as HTMLElement).style.animationDelay = `${0.2 + i * 0.18}s`
    }

    const fmt = (v: number) => v.toLocaleString('en-US')
    this.q('.r-stains').textContent = `${summary.stainsCleaned}`
    this.q('.r-dust').textContent = `${summary.dustVacuumed}`
    this.q('.r-trash-fix').textContent = `${summary.trashBagged} bagged / ${summary.fixesCompleted} fixed`
    this.q('.r-popped').textContent = `${summary.bubblesPopped} bubbles (${summary.poppablesFinished} tidied)`
    this.q('.r-organized').textContent = `${summary.itemsTidied} items (${summary.categoriesOrganized}/${ALL_CATEGORIES.length} habits)`
    this.q('.r-time').textContent = formatClock(summary.elapsedSeconds)
    this.q('.r-total').textContent = fmt(summary.score)

    const best = this.save.data.leaderboard[0]?.score ?? 0
    this.q('.results-best').classList.toggle('is-active', !rules.unranked && summary.score > best && summary.score > 0)
    const form = this.q('.results-save')
    form.classList.toggle(
      'is-hidden',
      rules.unranked || summary.score <= 0 || insertScore(this.save.data.leaderboard, this.entry(summary)).rank < 0,
    )
    form.classList.remove('is-saved')
    this.q<HTMLInputElement>('.results-name').value = this.save.data.playerName
    this.q('.results-rank').textContent = ''
    this.show('results')
  }

  private entry(summary: ScoreSummary) {
    return {
      name: this.q<HTMLInputElement>('.results-name')?.value.trim().slice(0, 16) || this.save.data.playerName,
      score: summary.score,
      seconds: Math.round(summary.elapsedSeconds),
      at: Date.now(),
    }
  }

  private saveScore(): void {
    if (!this.lastSummary || this.savedRank >= 0) return
    const entry = this.entry(this.lastSummary)
    const { board, rank } = insertScore(this.save.data.leaderboard, entry)
    this.save.update({ leaderboard: board, playerName: entry.name })
    this.savedRank = rank
    this.q('.results-save').classList.add('is-saved')
    this.q('.results-rank').textContent = rank >= 0 ? `#${rank + 1} on board!` : ''
    this.audio.play('ui')
  }

  private renderLeaderboard(): void {
    const list = this.q('.board')
    const board = this.save.data.leaderboard
    if (board.length === 0) {
      list.innerHTML = `<li class="board-empty">No scores saved yet — finish cleaning the Mansion to set the first record!</li>`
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
    el.textContent = `Best: ${best.toLocaleString('en-US')}`
  }

  refreshSettings(): void {
    const d = this.save.data
    this.q<HTMLInputElement>('[name="musicVolume"]').value = String(d.musicVolume)
    this.q<HTMLInputElement>('[name="sfxVolume"]').value = String(d.sfxVolume)
    this.q<HTMLInputElement>('[name="sensitivity"]').value = String(d.sensitivity)
    for (const t of this.qa<HTMLButtonElement>('.toggle')) {
      const on = d[t.dataset.setting as 'muted' | 'invertY' | 'reducedMotion'] === true
      t.setAttribute('aria-pressed', String(on))
      t.querySelector('span')!.textContent = on ? 'On' : 'Off'
    }
    for (const b of this.qa<HTMLButtonElement>('.seg button')) {
      const key = b.parentElement!.dataset.setting as 'quality'
      if (key === 'quality') b.setAttribute('aria-pressed', String(b.dataset.value === d.quality))
    }
    for (const r of this.qa<HTMLInputElement>('input[type="range"]')) {
      r.style.setProperty('--fill', `${((Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min))) * 100}%`)
    }
  }

  // ─── DOM Events ────────────────────────────────────────────────────────────

  private onClick(e: MouseEvent): void {
    const target = (e.target as HTMLElement).closest<HTMLElement>(
      '[data-action], [data-tool], [data-hand-mode], .toggle, .seg button',
    )
    if (!target) return
    this.audio.unlock()

    if (target.dataset.tool) {
      this.actions.selectTool(target.dataset.tool as CleaningTool)
      return
    }
    if (target.dataset.handMode) {
      this.actions.setHandMode(target.dataset.handMode as HandControlMode)
      return
    }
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
        this.actions.playSolo()
        break
      case 'toggle-hand':
        this.actions.toggleHandCam()
        break
      case 'toggle-head-look':
        this.actions.toggleHeadLook()
        break
      case 'recenter-head':
        this.actions.recenterHead()
        break
      case 'toggle-help':
        this.helpOpen = !this.helpOpen
        this.q('.controls-help-card').classList.toggle('is-hidden', !this.helpOpen)
        this.q('[data-action="toggle-help"]').classList.toggle('is-on', this.helpOpen)
        this.audio.play('ui')
        break
      case 'toggle-hud-hide':
        this.toggleHudHidden()
        break
      case 'sense':
        this.actions.triggerSense()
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
      case 'next-room':
        this.show('hud')
        this.actions.nextRoom()
        break
      case 'stay-room':
        this.show('hud')
        break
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
    if (this.screen === 'hud') {
      const typing = (e.target as HTMLElement).matches?.('input, textarea')
      if (!typing && e.code === 'KeyH') {
        e.preventDefault()
        this.toggleHudHidden()
      }
      return
    }
    if (this.screen === 'boot') return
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
    if (!typing && (e.code === 'ArrowDown' || e.code === 'ArrowUp')) {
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

  toggleHudHidden(force?: boolean): boolean {
    this.hudHidden = force ?? !this.hudHidden
    const hudEl = this.q('[data-screen="hud"]')
    hudEl.classList.toggle('is-hud-hidden', this.hudHidden)
    const btn = this.q<HTMLButtonElement>('[data-action="toggle-hud-hide"]')
    btn.setAttribute('aria-pressed', String(this.hudHidden))
    btn.title = this.hudHidden ? 'Show Menus [H]' : 'Hide Menus for Clean View [H]'
    btn.setAttribute('aria-label', this.hudHidden ? 'Show Menus' : 'Hide Menus')
    btn.innerHTML = this.hudHidden ? ICON.eyeOff : ICON.eyeOpen
    this.audio.play('ui')
    return this.hudHidden
  }

  private translate(): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('[data-i18n]')) {
      el.textContent = this.i18n.t(el.dataset.i18n!)
    }
    document.title = 'Tidy Mansion'
  }

  private set(slot: string, text: string): boolean {
    if (this.hudCache.get(slot) === text) return false
    this.hudCache.set(slot, text)
    const el = this.root.querySelector<HTMLElement>(`[data-slot="${slot}"]`)
    if (el) el.textContent = text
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
      `<label class="row"><span>${label}</span><input data-nav type="range" name="${name}" min="${min}" max="${max}" step="${step}"></label>`
    const toggle = (setting: string, label: string) =>
      `<div class="row"><span>${label}</span><button data-nav class="toggle" data-setting="${setting}" aria-pressed="false"><i></i><span>Off</span></button></div>`
    return /* html */ `
<section class="screen screen-boot is-active" data-screen="boot">
  <img class="boot-crest" src="${ASSET_URLS.favicon}" alt="Tidy Mansion crest" width="112" height="112" />
  <div class="boot-logo">Tidy Mansion</div>
  <div class="boot-bar"><i></i></div>
  <div class="boot-label">Preparing mansion rooms &amp; Mirelo audio...</div>
  <button class="btn btn-small boot-retry is-hidden" data-action="retry-boot"><span>Retry</span></button>
</section>

<section class="screen screen-title" data-screen="title">
  <div class="title-vignette"></div>
  <div class="title-best is-hidden"></div>
  <div class="title-block">
    <div class="logo">
      <img class="logo-crest" src="${ASSET_URLS.favicon}" alt="" width="76" height="76" />
      <h1 class="logo-text">Tidy Mansion</h1>
    </div>
    <p class="tagline">Gamify your desk &amp; mansion — scrub real stains with wipes, hoover cobwebs, pop every Bubble Wrap blister &amp; Pop-It dimple by hand, fix crooked frames, and unlock bigger rooms with Mirelo Studio sound &amp; optional Webcam Hand Controls.</p>
    <div class="title-pill">First-Person 3D • Mirelo Studio Audio • Face Cam Controls • Gamify Your Desk</div>
    <nav class="menu">
      <button data-nav class="btn btn-primary" data-action="play"><span>Play Tidy Mansion</span></button>
      <button data-nav class="btn" data-action="leaderboard"><span>Leaderboard</span></button>
      <button data-nav class="btn" data-action="settings"><span>Settings</span></button>
    </nav>
  </div>
  <footer class="bottom-bar">
    <div class="prompts">
      <span><kbd>WASD</kbd> Walk</span>
      <span><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd><kbd>4</kbd> Tools</span>
      <span><kbd>LMB</kbd> Scrub / Pop</span>
      <span><kbd>Q</kbd> Dirt Sense</span>
      <span><kbd>CAM</kbd> Eye Wink · Mouth Use · Head Look</span>
    </div>
    <small>Gaming Hack: Play with Purposes • Powered by Mirelo Studio</small>
  </footer>
</section>

<section class="screen screen-hud" data-screen="hud">
  <div class="popups"></div>

  <!-- Center FPS Crosshair, Floating Webcam Fingertip Reticle & Contextual Prompt -->
  <div class="reticle" aria-hidden="true"><i></i></div>
  <div class="hand-reticle" aria-hidden="true"><i></i></div>
  <div class="reticle-prompt">
    <div class="prompt-title" data-slot="promptTitle"></div>
    <div class="prompt-action" data-slot="promptAction"></div>
    <div class="prompt-prog is-hidden">
      <div class="prompt-prog-bar"><i></i></div>
      <span data-slot="promptPct">0%</span>
    </div>
  </div>

  <div class="hud-top-left">
    <div class="hud-room-card">
      <div class="hud-room-badge" data-slot="roomBadge">Room 1 of 3</div>
      <div class="hud-room-name" data-slot="roomName">Cozy Study Nook</div>
      <div class="tidy-row"><span>Cleanliness</span><b data-slot="tidyText">0%</b></div>
      <div class="tidy-bar"><i></i></div>
      <ul class="task-checklist">
        <li data-check="stains"><i></i><span data-slot="chk_stains">Wash Stains: 0/4</span></li>
        <li data-check="dust"><i></i><span data-slot="chk_dust">Hoover Dust: 0/4</span></li>
        <li data-check="trash"><i></i><span data-slot="chk_trash">Bag Trash: 0/4</span></li>
        <li data-check="fixes"><i></i><span data-slot="chk_fixes">Little Fixes: 0/2</span></li>
        <li data-check="props"><i></i><span data-slot="chk_props">Tidy Props: 0/4</span></li>
        <li data-check="poppables"><i></i><span data-slot="chk_poppables">Pop &amp; Tidy: 0/2</span></li>
      </ul>
    </div>
    <div class="hud-score-row">
      <div class="hud-score"><span>Score</span><b data-slot="score">0</b></div>
      <div class="hud-clock"><b data-slot="clock">0:00</b></div>
    </div>
  </div>

  <div class="hud-top-center">
    <button class="btn btn-primary btn-small hud-next-room is-hidden" data-action="next-room"></button>
  </div>

  <div class="hud-top-right">
    <div class="hand-hud-card">
      <div class="cam-btn-row">
        <button class="help-toggle-btn" data-action="toggle-help" title="Show / Hide Controls Guide">? Controls</button>
        <button class="hand-toggle-btn" data-action="toggle-hand" title="Toggle on-device Webcam Face Controls (WASD & Mouse stay active)">
          <i>${ICON.webcam}</i>
          <span data-slot="handToggleLabel">Face Cam: OFF</span>
        </button>
      </div>
      <div class="controls-help-card is-hidden">
        <div class="help-title">How to Control Tidy Mansion</div>
        <div class="help-section">
          <b>Mouse &amp; Keyboard (Always Active)</b>
          <div><kbd>WASD</kbd> Walk · <kbd>Shift</kbd> Sprint · <kbd>C</kbd> Crouch</div>
          <div><kbd>Click</kbd> Lock Mouse Look (or <kbd>Right-Drag</kbd>)</div>
          <div><kbd>1</kbd> Wipes · <kbd>2</kbd> Hoover · <kbd>3</kbd> Trash · <kbd>4</kbd> Hands</div>
          <div><kbd>LMB</kbd> Scrub / Vacuum / Pop Exact Bubble · <kbd>E</kbd> Fix/Grab · <kbd>Q</kbd> Dirt Sense</div>
          <div><kbd>H</kbd> or Eye Icon → Hide / Show All Menus</div>
        </div>
        <div class="help-section">
          <b>Face Webcam Controls (Wide Lock-On Zone!)</b>
          <div><kbd>Left Eye Wink</kbd> → Previous Tool · <kbd>Right Eye Wink</kbd> → Next Tool</div>
          <div><kbd>Open Mouth</kbd> → Use Active Tool with Wide Area (Close = Stop)</div>
          <div><kbd>Head L/R/U/D</kbd> → Rotate Camera Look · <kbd>R</kbd> Center Head</div>
          <div>Normal both-eyes blinks are automatically ignored!</div>
        </div>
      </div>
      <div class="hand-panel is-hidden">
        <div class="hand-mode-pills" role="group" aria-label="Webcam Control Mode">
          <button class="hand-mode-btn is-active" data-hand-mode="air">Face Aim</button>
          <button class="hand-mode-btn" data-hand-mode="finger">Finger Pop</button>
          <button class="hand-mode-btn" data-hand-mode="hybrid">Hybrid</button>
        </div>
        <div class="hand-preview-wrap">
          <canvas class="hand-preview-canvas" width="212" height="126"></canvas>
        </div>
        <div class="hand-gesture-badge" data-slot="handGesture">Face Cam Active</div>
        <div class="cam-live-status">
          <div class="cam-chip cam-chip-wink" data-slot="camWink">Wink: Ready</div>
          <div class="cam-chip cam-chip-mouth" data-slot="camMouth">Mouth: Closed</div>
          <div class="cam-chip cam-chip-head" data-slot="camHead">Head: ● Center</div>
        </div>
        <div class="cam-face-actions">
          <button class="cam-mini-btn is-on" data-action="toggle-head-look">Head Look: ON</button>
          <button class="cam-mini-btn" data-action="recenter-head" title="Set current head angle as straight ahead [R]">Center [R]</button>
        </div>
        <ul class="cam-legend">
          <li data-leg="wink"><b>L / R Eye Wink</b><span>Prev / Next Tool (No Blink Spam)</span></li>
          <li data-leg="mouth"><b>Open Mouth</b><span>Use Active Tool (Close = Stop)</span></li>
          <li data-leg="head"><b>Head L/R/U/D</b><span>Rotate Camera View</span></li>
          <li data-leg="area"><b>Wide Zone</b><span>Enlarged Aim + Scrub Area</span></li>
        </ul>
        <div class="hand-cheat" data-slot="handCheat"></div>
      </div>
    </div>
    <button class="hud-pause" data-action="pause" aria-label="Pause">${ICON.pause}</button>
    <button class="hud-eye-btn" data-action="toggle-hud-hide" aria-label="Hide Menus" aria-pressed="false" title="Hide Menus for Clean View [H]">${ICON.eyeOpen}</button>
  </div>

  <div class="hud-combo"><b data-slot="combo"></b><span>Streak</span><div class="hud-combo-bar"><i></i></div></div>
  <div class="banner"></div>
  <div class="hud-held-pill"><span class="pill-sparkle">${ICON.sparkle}</span><span data-slot="heldPill"></span></div>

  <!-- House-Flipper Style Bottom 4-Tool Hotbar + Dirt Sense -->
  <div class="tool-dock">
    <button class="tool-slot is-selected" data-tool="wipes"><kbd>1</kbd><i>${ICON.wipes}</i><span>Wipes</span></button>
    <button class="tool-slot" data-tool="hoover"><kbd>2</kbd><i>${ICON.hoover}</i><span>Hoover</span></button>
    <button class="tool-slot" data-tool="trash"><kbd>3</kbd><i>${ICON.trash}</i><span>Trash Bag</span></button>
    <button class="tool-slot" data-tool="hands"><kbd>4</kbd><i>${ICON.hands}</i><span>Hands</span></button>
    <button class="sense-btn" data-action="sense">Dirt Sense [Q]</button>
  </div>

  <div class="hud-controls-tip">Click room to lock mouse look · WASD Walk · 1-4 Tools · Q Dirt Sense · Try Hand Cam!</div>
</section>

<section class="screen screen-modal" data-screen="room_clear">
  <div class="modal modal-room-clear">
    <div class="rc-badge">${ICON.sparkle}</div>
    <h2 class="modal-title rc-title">Room Spotless!</h2>
    <p class="rc-sub"></p>
    <div class="rc-stats"></div>
    <nav class="menu menu-row">
      <button data-nav class="btn btn-primary" data-action="next-room"><span class="rc-cta-text">Enter Next Room</span></button>
      <button data-nav class="btn" data-action="stay-room"><span>Admire Room</span></button>
    </nav>
  </div>
</section>

<section class="screen screen-pause screen-modal" data-screen="pause">
  <div class="modal">
    <h2 class="modal-title">Paused</h2>
    <nav class="menu">
      <button data-nav class="btn btn-primary" data-action="resume"><span>Resume Cleaning</span></button>
      <button data-nav class="btn" data-action="restart"><span>Restart Run</span></button>
      <button data-nav class="btn" data-action="settings"><span>Settings</span></button>
      <button data-nav class="btn" data-action="quit"><span>Back to Title</span></button>
    </nav>
  </div>
</section>

<section class="screen screen-settings screen-modal" data-screen="settings">
  <div class="modal modal-wide">
    <h2 class="modal-title">Settings</h2>
    <div class="settings-grid">
      <fieldset><legend>Audio (Mirelo Studio)</legend>
        ${range('musicVolume', 'Music', 0, 1, 0.05)}
        ${range('sfxVolume', 'Cleaning & Pop SFX', 0, 1, 0.05)}
        ${toggle('muted', 'Mute All')}
      </fieldset>
      <fieldset><legend>Controls</legend>
        ${range('sensitivity', 'Mouse Look Speed', 0.2, 3, 0.1)}
        ${toggle('invertY', 'Invert Look Y')}
      </fieldset>
      <fieldset><legend>Display</legend>
        <div class="row"><span>Graphics Quality</span><div class="seg" data-setting="quality">
          <button data-nav data-value="low">Low</button><button data-nav data-value="medium">Med</button><button data-nav data-value="high">High</button>
        </div></div>
        ${toggle('reducedMotion', 'Reduced Motion')}
      </fieldset>
    </div>
    <nav class="menu menu-row"><button data-nav class="btn" data-action="back"><span>Back</span></button></nav>
  </div>
</section>

<section class="screen screen-leaderboard screen-modal" data-screen="leaderboard">
  <div class="modal">
    <h2 class="modal-title">Mansion Records</h2>
    <div class="board-head"><b>#</b><span>Cleaner</span><span>Time</span><em>Score</em></div>
    <ol class="board"></ol>
    <nav class="menu menu-row"><button data-nav class="btn" data-action="back"><span>Back</span></button></nav>
  </div>
</section>

<section class="screen screen-results screen-modal" data-screen="results">
  <div class="modal modal-results">
    <div class="results-stars">${`<span class="star">${ICON.star}</span>`.repeat(3)}</div>
    <h2 class="results-title modal-title">Mansion Spotless!</h2>
    <div class="results-best">New High Score!</div>
    <dl class="results-table">
      <div><dt>Stains Washed</dt><dd class="r-stains"></dd></div>
      <div><dt>Dust &amp; Cobwebs Hoovered</dt><dd class="r-dust"></dd></div>
      <div><dt>Trash &amp; Little Fixes</dt><dd class="r-trash-fix"></dd></div>
      <div><dt>Bubbles Popped</dt><dd class="r-popped"></dd></div>
      <div><dt>Desk &amp; Room Items Organized</dt><dd class="r-organized"></dd></div>
      <div><dt>Total Time</dt><dd class="r-time"></dd></div>
      <div class="r-total-row"><dt>Total Score</dt><dd class="r-total"></dd></div>
    </dl>
    <div class="results-save">
      <input data-nav class="results-name" type="text" maxlength="16" autocomplete="off" spellcheck="false" placeholder="Your Name">
      <button data-nav class="btn btn-small" data-action="save-score"><span>Save Score</span></button>
      <span class="results-saved">Saved!</span>
      <span class="results-rank"></span>
    </div>
    <nav class="menu menu-row">
      <button data-nav class="btn btn-primary" data-action="restart"><span>Clean Again</span></button>
      <button data-nav class="btn" data-action="quit"><span>Title</span></button>
    </nav>
  </div>
</section>`
  }
}
