import { describe, expect, it } from 'vitest'
import { CONFIG } from '../src/game/config'
import { ALL_CATEGORIES, CATEGORY_META, getRoomTaskTotal, ROOMS } from '../src/game/rooms'
import { formatClock, MansionRules } from '../src/game/rules'

describe('Tidy Mansion 2.0 rules', () => {
  it('tracks all 5 cleaning categories and awards combo points', () => {
    const r = new MansionRules()
    expect(r.roomIndex).toBe(0)
    expect(r.roomTotalCount).toBe(getRoomTaskTotal(ROOMS[0]))
    expect(r.roomPercent).toBe(0)

    const s1 = r.recordStainCleaned()
    expect(s1.points).toBe(CONFIG.score.cleanStain)
    expect(s1.combo).toBe(1)

    const d1 = r.recordDustVacuumed()
    expect(d1.combo).toBe(2)
    expect(d1.points).toBe(Math.round(CONFIG.score.vacuumDust * 1.2))

    const t1 = r.recordTrashBagged()
    expect(t1.combo).toBe(3)

    const f1 = r.recordFixCompleted()
    expect(f1.combo).toBe(4)

    // Combo resets after comboWindow expires
    r.step(CONFIG.score.comboWindow + 0.5)
    expect(r.combo).toBe(0)
  })

  it('awards a first-time organizing bonus per everyday category and remembers habits across rooms', () => {
    const r = new MansionRules()
    const wrong = r.placeItem('book', 'desk')
    expect(wrong.ok).toBe(false)
    expect(r.categoriesOrganizedCount).toBe(0)

    const first = r.placeItem('book', 'bookshelf')
    expect(first.ok).toBe(true)
    expect(first.firstTimeCategory).toBe(true)
    expect(first.points).toBe(CONFIG.score.placeItem + CONFIG.score.firstCategoryBonus)
    expect(r.hasOrganizedCategory('book')).toBe(true)

    const second = r.placeItem('book', 'bookshelf')
    expect(second.ok).toBe(true)
    expect(second.firstTimeCategory).toBe(false)
    expect(r.itemsTidiedTotal).toBe(2)
  })

  it('unlocks all 3 mansion rooms sequentially from Cozy Study to Grand Mansion Hall', () => {
    const r = new MansionRules()

    for (let idx = 0; idx < ROOMS.length; idx += 1) {
      if (idx > 0) r.startRoom(idx)
      const room = ROOMS[idx]
      expect(r.isRoomClean).toBe(false)

      for (const _s of room.stains) r.recordStainCleaned()
      for (const _d of room.dusts) r.recordDustVacuumed()
      for (const _t of room.trash) r.recordTrashBagged()
      for (const _f of room.fixes) r.recordFixCompleted()
      for (const _pop of room.poppables) {
        for (let b = 0; b < 9; b += 1) r.recordBubblePopped()
        r.recordPoppableFinished()
      }
      for (const p of room.clutter) {
        const res = r.placeItem(p.category, CATEGORY_META[p.category].zone)
        expect(res.ok).toBe(true)
      }

      expect(r.isRoomClean).toBe(true)
      expect(r.roomPercent).toBe(100)
      expect(r.roomsCleared).toBe(idx + 1)
    }

    expect(r.mansionCompleted).toBe(true)
    expect(r.bubblesPoppedTotal).toBe(ROOMS.reduce((sum, rm) => sum + rm.poppables.length * 9, 0))
    expect(r.poppablesFinishedTotal).toBe(ROOMS.reduce((sum, rm) => sum + rm.poppables.length, 0))
    expect(r.categoriesOrganizedCount).toBe(ALL_CATEGORIES.length)
    expect(r.computeStars()).toBe(3)
  })

  it('syncs accurately from an authoritative co-op snapshot', () => {
    const r = new MansionRules()
    r.syncFromCoopSnapshot(
      1,
      { stainsDone: 2, dustDone: 3, trashDone: 1, fixesDone: 1, propsDone: 2, poppablesDone: 1 },
      ['book', 'mug', 'cushion'],
      1850,
    )
    expect(r.roomIndex).toBe(1)
    expect(r.counts.stainsDone).toBe(2)
    expect(r.counts.poppablesDone).toBe(1)
    expect(r.hasOrganizedCategory('cushion')).toBe(true)
    expect(r.score).toBe(1850)
  })

  it('formats elapsed clocks cleanly', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(65.9)).toBe('1:05')
    expect(formatClock(-5)).toBe('0:00')
  })
})
