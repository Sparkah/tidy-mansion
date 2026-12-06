import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { ALL_CATEGORIES, ROOMS } from '../src/game/rooms'
import {
  advanceToNextRoom,
  createRun,
  formatClock,
  recordMistake,
  recordPlacement,
  stars,
  tick,
  tidyPercent,
} from '../src/game/rules'

describe('Tidy Mansion rules', () => {
  it('teaches Pip on the first player placement of a category and rewards combo points', () => {
    let s = createRun(0)
    const first = recordPlacement(s, 'r1-book-1', 'book', 'player')
    expect(first.taughtNewRule).toBe(true)
    expect(first.points).toBe(CONFIG.score.placeItem + CONFIG.score.teachBonus)
    expect(first.state.learnedRules).toEqual(['book'])
    expect(first.state.combo).toBe(1)

    // Second placement within combo window does not re-teach, but doubles base points
    const second = recordPlacement(first.state, 'r1-book-2', 'book', 'robot')
    expect(second.taughtNewRule).toBe(false)
    expect(second.points).toBe(CONFIG.score.robotAssist * 2)
    expect(second.state.robotPlacements).toBe(1)
    expect(second.state.playerPlacements).toBe(1)
    expect(second.state.trainingLog).toHaveLength(2)

    // Combo expires after comboWindow
    s = tick(second.state, CONFIG.score.comboWindow + 0.2)
    expect(s.combo).toBe(0)
    const third = recordPlacement(s, 'r1-mug-1', 'mug', 'player')
    expect(third.taughtNewRule).toBe(true)
    expect(third.state.combo).toBe(1)
  })

  it('records mistakes by resetting combo without ending the cozy run', () => {
    let s = createRun(0)
    s = recordPlacement(s, 'r1-book-1', 'book', 'player').state
    expect(s.combo).toBe(1)
    s = recordMistake(s)
    expect(s.mistakes).toBe(1)
    expect(s.combo).toBe(0)
    expect(s.phase).toBe('playing')
  })

  it('unlocks bigger mansion rooms sequentially and carries over Pip learned rules', () => {
    let s = createRun(0)
    expect(s.roomTotal).toBe(ROOMS[0].items.length)
    expect(tidyPercent(s)).toBe(0)

    // Tidy all items in Room 1 (Cozy Study Nook)
    for (const item of ROOMS[0].items) {
      const out = recordPlacement(s, item.id, item.category, 'player')
      s = out.state
    }
    expect(s.phase).toBe('room_complete')
    expect(tidyPercent(s)).toBe(100)
    const rulesAfterRoom1 = [...s.learnedRules]
    expect(rulesAfterRoom1.length).toBe(4)

    // Advance into Room 2 (Sunlit Living Parlor)
    s = advanceToNextRoom(s)
    expect(s.phase).toBe('playing')
    expect(s.roomIndex).toBe(1)
    expect(s.roomTidied).toBe(0)
    expect(s.roomTotal).toBe(ROOMS[1].items.length)
    expect(s.learnedRules).toEqual(rulesAfterRoom1)

    // Clear Room 2
    for (const item of ROOMS[1].items) {
      s = recordPlacement(s, item.id, item.category, 'player').state
    }
    expect(s.phase).toBe('room_complete')
    expect(s.learnedRules.length).toBe(7)

    // Advance into Room 3 (Grand Mansion Hall) and win
    s = advanceToNextRoom(s)
    expect(s.roomIndex).toBe(2)
    for (const item of ROOMS[2].items) {
      s = recordPlacement(s, item.id, item.category, 'player').state
    }
    expect(s.phase).toBe('won')
    expect(s.learnedRules.length).toBe(ALL_CATEGORIES.length)
    expect(s.mansionBonus).toBe(CONFIG.run.mansionBonus)
    expect(stars(s)).toBe(3)
  })

  it('scales star ratings by mistakes and par time', () => {
    let s = createRun(0)
    for (let r = 0; r < ROOMS.length; r += 1) {
      if (r > 0) s = advanceToNextRoom(s)
      for (const item of ROOMS[r].items) {
        s = recordPlacement(s, item.id, item.category, 'player').state
      }
    }
    expect(stars(s)).toBe(3)
    expect(stars({ ...s, mistakes: 4 })).toBe(2)
    expect(stars({ ...s, mistakes: 9 })).toBe(1)
    expect(stars({ ...s, elapsed: CONFIG.run.parSeconds + 15 })).toBe(2)
  })

  it('formats elapsed clocks cleanly', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(65.9)).toBe('1:05')
    expect(formatClock(-5)).toBe('0:00')
  })
})
