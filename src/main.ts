import './styles/main.css'
import { Assets } from './engine/assets'
import { Audio } from './engine/audio'
import { I18n } from './engine/i18n'
import { Input } from './engine/input'
import { GameLoop } from './engine/loop'
import { SAVE_KEY, SaveStore, type SaveData } from './engine/save'
import { StagedAssetPool } from './game/assetManifest'
import type { Game } from './game/game'
import { Ui } from './ui/ui'

async function boot(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const firstRun = safeGet(SAVE_KEY) === null
  const save = new SaveStore()

  // Single-language game pinned to English per Game Blueprint.
  const i18n = new I18n('en')
  const input = new Input(canvas)
  const audio = new Audio()
  const assets = new Assets()
  const pool = new StagedAssetPool(assets, audio)
  let game: Game | undefined
  let loop: GameLoop | undefined

  const applySettings = (d: SaveData) => {
    input.sensitivity = d.sensitivity
    input.invertY = d.invertY
    audio.setVolumes(d.musicVolume, d.sfxVolume, d.muted)
    if (game) {
      game.reducedMotion = d.reducedMotion
      game.applyPointerSettings(d.sensitivity, d.invertY)
    }
  }

  const startSoloRun = () => {
    if (!game) return
    audio.unlock()
    audio.startMusic()
    game.startSolo()
    ui.show('hud')
    loop?.resetAccumulator()
  }

  const pause = () => {
    if (game?.mode !== 'playing') return
    game.pause()
    ui.show('pause')
  }

  const resume = () => {
    if (game?.mode !== 'paused') return
    game.resume()
    ui.show('hud')
    loop?.resetAccumulator()
  }

  const ui = new Ui(i18n, save, audio, input, {
    playSolo: () => startSoloRun(),
    restart: () => startSoloRun(),
    resume,
    quit: () => {
      game?.toTitle()
      audio.stopMusic()
      ui.show('title')
    },
    retryBoot: () => {
      void loadAndInitialize()
    },
    selectTool: tool => {
      game?.selectTool(tool)
    },
    triggerSense: () => {
      game?.triggerSense()
    },
    nextRoom: () => {
      void game?.continueToNextRoom()
    },
    toggleHandCam: () => {
      void game?.toggleHandControls()
    },
    setHandMode: mode => {
      game?.setHandMode(mode)
    },
    toggleHeadLook: () => {
      game?.toggleHeadLook()
    },
    recenterHead: () => {
      game?.recenterHead()
    },
    settings: patch => {
      const qualityChanged = patch.quality !== undefined && patch.quality !== save.data.quality
      save.update(patch)
      applySettings(save.data)
      if (qualityChanged) game?.setQuality(save.data.quality)
    },
  })
  ui.show('boot')
  applySettings(save.data)

  const loadAndInitialize = async () => {
    try {
      ui.setBootProgress(0.08, 'Loading 3D engine...')
      const [{ Game }, { Renderer, suggestQuality }] = await Promise.all([
        import('./game/game'),
        import('./engine/renderer'),
        document.fonts.ready,
      ])
      ui.setBootProgress(0.28, 'Loading Study models & Mirelo audio...')
      await pool.loadStage(0, frac => {
        ui.setBootProgress(0.28 + frac * 0.69, 'Loading Study models & Mirelo audio...')
      })

      if (firstRun) {
        save.update({ quality: suggestQuality() })
        ui.refreshSettings()
      }

      const renderer = new Renderer(canvas, save.data.quality)
      game = new Game(renderer, input, audio, pool, {
        popup: (text, at, kind) => ui.popup(text, at, kind),
        banner: text => ui.banner(text),
        roomCleared: (summary, curName, nextName) => {
          window.setTimeout(() => {
            if (game?.rules.isRoomClean && game.rules.hasNextRoom) {
              input.unlockPointer()
              ui.showRoomCleared(summary, curName, nextName)
            }
          }, 950)
        },
        tutorialDone: () => save.update({ tutorialDone: true }),
        end: (summary, rules) => {
          window.setTimeout(() => ui.showResults(summary, rules), 1100)
        },
      })
      game.attachHandPreview(ui.handPreviewCanvas)
      applySettings(save.data)

      if (import.meta.env.DEV) {
        const [{ registerGameTuning }, { tuning }] = await Promise.all([
          import('../scripts/manus-tuning/adapter.js'),
          import('./game/tuning'),
        ])
        await registerGameTuning(tuning)
      }

      const g = game
      loop = new GameLoop({
        beforeFrame: frameSeconds => input.update(frameSeconds),
        step: dt => g.step(dt),
        render: (alpha, frameSeconds) => {
          if (input.consume('pause')) {
            if (g.mode === 'playing') pause()
            else if (g.mode === 'paused' && ui.screen === 'pause') resume()
          }
          ui.frame(frameSeconds)
          loop!.paused = g.mode === 'paused'
          g.render(alpha, frameSeconds)
          if (g.mode === 'playing' || g.mode === 'ended') ui.updateHud(g.hudSnapshot())
        },
      })
      loop.start()

      document.addEventListener('visibilitychange', () => {
        if (document.hidden && g.mode === 'playing') pause()
      })
      window.addEventListener('game:pause', pause)

      ui.setBootProgress(1, 'Ready!')
      window.setTimeout(() => ui.show('title'), 220)

      ;(window as unknown as { __game: unknown }).__game = { game: g, ui, input, save, pool, audio }
    } catch (err) {
      console.error(err)
      ui.showBootError('Could not load mansion assets. Click Retry to try again.')
    }
  }

  await loadAndInitialize()
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

boot().catch(err => {
  console.error(err)
  const el = document.getElementById('ui')
  if (el) {
    el.innerHTML = `<div class="fatal">Failed to start: ${String((err as Error)?.message ?? err).replace(/[<>&]/g, '')}</div>`
  }
})
