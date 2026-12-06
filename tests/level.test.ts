import { describe, expect, it } from 'vitest'
import { ALL_CATEGORIES, CATEGORIES, ROOMS } from '../src/game/rooms'

describe('Tidy Mansion rooms', () => {
  it('progresses strictly from a small tutorial room into bigger mansion rooms', () => {
    expect(ROOMS.length).toBe(3)
    expect(ROOMS[0].isTutorial).toBe(true)
    expect(ROOMS[1].isTutorial).toBe(false)
    expect(ROOMS[2].isTutorial).toBe(false)

    for (let i = 1; i < ROOMS.length; i += 1) {
      const prev = ROOMS[i - 1]
      const cur = ROOMS[i]
      expect(cur.width * cur.depth).toBeGreaterThan(prev.width * prev.depth)
      expect(cur.items.length).toBeGreaterThan(prev.items.length)
      expect(cur.zones.length).toBeGreaterThan(prev.zones.length)
    }
  })

  it('gives every clutter item a matching furniture drop zone with sufficient slots', () => {
    for (const room of ROOMS) {
      const zoneByCat = new Map(room.zones.map(z => [z.category, z]))
      const counts = new Map<string, number>()

      for (const item of room.items) {
        const zone = zoneByCat.get(item.category)
        expect(zone, `Missing zone for ${item.category} in ${room.id}`).toBeDefined()
        counts.set(item.category, (counts.get(item.category) ?? 0) + 1)

        // Clutter must lie inside the room floor bounds
        expect(Math.abs(item.pos[0])).toBeLessThan(room.width / 2 - 0.35)
        expect(Math.abs(item.pos[2])).toBeLessThan(room.depth / 2 - 0.35)
      }

      for (const [cat, count] of counts.entries()) {
        const zone = zoneByCat.get(cat as keyof typeof CATEGORIES)!
        expect(zone.slots.length, `Not enough slots for ${cat} in ${room.id}`).toBeGreaterThanOrEqual(count)
      }
    }
  })

  it('covers all 8 household categories across the mansion progression', () => {
    const seen = new Set(ROOMS.flatMap(r => r.items.map(i => i.category)))
    for (const cat of ALL_CATEGORIES) {
      expect(seen.has(cat), `Category ${cat} never appears in any room`).toBe(true)
      expect(CATEGORIES[cat].modelKey).toMatch(/^prop_/)
    }
  })
})
