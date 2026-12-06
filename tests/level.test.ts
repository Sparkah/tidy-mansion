import { describe, expect, it } from 'vitest'
import { ALL_CATEGORIES, CATEGORY_META, getRoomTaskTotal, ROOMS } from '../src/game/rooms'

describe('Tidy Mansion 2.0 rooms', () => {
  it('progresses strictly from a small tutorial study into bigger, richer mansion rooms', () => {
    expect(ROOMS.length).toBe(3)
    for (let i = 1; i < ROOMS.length; i += 1) {
      const prev = ROOMS[i - 1]
      const cur = ROOMS[i]
      expect(cur.width * cur.depth).toBeGreaterThan(prev.width * prev.depth)
      expect(getRoomTaskTotal(cur)).toBeGreaterThan(getRoomTaskTotal(prev))
      expect(cur.stains.length).toBeGreaterThan(prev.stains.length)
      expect(cur.dusts.length).toBeGreaterThan(prev.dusts.length)
    }
  })

  it('gives every clutter prop a matching furniture zone with sufficient slots and 4 co-op spawns', () => {
    for (const room of ROOMS) {
      expect(room.coopSpawns.length).toBe(4)
      expect(room.stains.length).toBeGreaterThan(0)
      expect(room.dusts.length).toBeGreaterThan(0)
      expect(room.trash.length).toBeGreaterThan(0)
      expect(room.fixes.length).toBeGreaterThan(0)
      expect(room.poppables.length).toBeGreaterThanOrEqual(2)
      expect(room.poppables.some(p => p.kind === 'bubble_wrap' && p.target === 'trash')).toBe(true)
      expect(room.poppables.some(p => p.kind === 'popit' && p.target !== 'trash')).toBe(true)

      const zoneById = new Map(room.zones.map(z => [z.id, z]))
      const counts = new Map<string, number>()

      for (const pop of room.poppables) {
        expect(Math.abs(pop.pos[0])).toBeLessThan(room.width / 2 - 0.35)
        expect(Math.abs(pop.pos[2])).toBeLessThan(room.depth / 2 - 0.35)
        if (pop.target !== 'trash') {
          expect(zoneById.get(pop.target), `Missing shelf zone ${pop.target} for ${pop.id}`).toBeDefined()
        }
      }

      for (const item of room.clutter) {
        const expectedZoneId = CATEGORY_META[item.category].zone
        const zone = zoneById.get(expectedZoneId)
        expect(zone, `Missing zone ${expectedZoneId} in ${room.id}`).toBeDefined()
        expect(zone!.accepts).toContain(item.category)
        counts.set(expectedZoneId, (counts.get(expectedZoneId) ?? 0) + 1)

        expect(Math.abs(item.pos[0])).toBeLessThan(room.width / 2 - 0.35)
        expect(Math.abs(item.pos[2])).toBeLessThan(room.depth / 2 - 0.35)
      }

      for (const [zId, count] of counts.entries()) {
        const zone = zoneById.get(zId as keyof typeof zoneById & never) ?? room.zones.find(z => z.id === zId)!
        expect(zone.slots.length, `Not enough slots on ${zId} in ${room.id}`).toBeGreaterThanOrEqual(count)
      }
    }
  })

  it('covers all 8 household categories across the 3 mansion rooms', () => {
    const seen = new Set(ROOMS.flatMap(r => r.clutter.map(i => i.category)))
    for (const cat of ALL_CATEGORIES) {
      expect(seen.has(cat), `Category ${cat} missing`).toBe(true)
      expect(CATEGORY_META[cat].modelKey).toMatch(/^prop_/)
    }
  })
})
