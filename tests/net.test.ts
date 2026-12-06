import { describe, expect, it } from 'vitest'
import { clampFinite, PROTOCOL_BUILD, RemoteTrack, SEAT_IDS } from '../src/net/protocol'

describe('Co-op multiplayer protocol & RemoteTrack', () => {
  it('exposes stable protocol constants and safe clamping helpers', () => {
    expect(PROTOCOL_BUILD).toBe('tidy-mansion-v1')
    expect(SEAT_IDS).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(clampFinite(NaN, 0, 5, 1)).toBe(1)
    expect(clampFinite(99, 0, 5, 1)).toBe(5)
    expect(clampFinite(-3, 0, 5, 1)).toBe(0)
  })

  it('projects remote player motion smoothly at present time and ignores out-of-order packets', () => {
    const track = new RemoteTrack(0.065, 0.2, 1.8)
    track.reset(0, 0, 0, 'wipes')

    track.ingest(
      {
        seq: 1,
        x: 0.4,
        y: 0,
        z: 0,
        yaw: 0.2,
        pitch: 0,
        tool: 'hoover',
        acting: true,
        holding: null,
        lat: 0.03,
      },
      1000,
      0.02,
    )
    track.ingest(
      {
        seq: 2,
        x: 0.9,
        y: 0,
        z: 0,
        yaw: 0.4,
        pitch: -0.1,
        tool: 'hoover',
        acting: true,
        holding: null,
        lat: 0.03,
      },
      1250,
      0.02,
    )

    track.step(0.06)
    expect(track.x).toBeGreaterThan(0.5)
    expect(track.x).toBeLessThan(1.4)
    expect(track.tool).toBe('hoover')
    expect(track.acting).toBe(true)

    track.ingest(
      {
        seq: 1,
        x: -4,
        y: 0,
        z: -4,
        yaw: 0,
        pitch: 0,
        tool: 'trash',
        acting: false,
        holding: null,
        lat: 0,
      },
      1300,
      0.02,
    )
    expect(track.tool).toBe('hoover')
  })
})
