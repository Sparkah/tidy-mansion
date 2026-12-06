import { afterEach, describe, expect, it } from 'vitest'
import { FirstPersonCamera } from '../src/game/camera'
import { CONFIG, DEFAULT_CONFIG } from '../src/game/config'
import { tuning } from '../src/game/tuning'

function resetTuning() {
  tuning.apply(Object.fromEntries(tuning.controls.map(control => [control.id, control.default])))
  tuning.activate('sense')
  tuning.activate('run')
}

afterEach(resetTuning)

describe('Tidy Mansion tuning', () => {
  it('validates ranges, steps, types and unknown ids without partial writes', () => {
    const before = tuning.read()
    for (const patch of [
      { 'player.walkSpeed': 4.0, 'camera.fov': 999 },
      { 'tools.scrubPower': 1.234 },
      { 'tools.senseDuration': '3' },
      { 'camera.fov': Infinity },
      { unknown: 4 },
    ]) {
      expect(() => tuning.apply(patch)).toThrow()
      expect(tuning.read()).toEqual(before)
    }

    tuning.apply({ 'player.walkSpeed': 5.2, 'tools.scrubPower': 1.8, 'camera.fov': 74 })
    expect(CONFIG.player.walkSpeed).toBe(5.2)
    expect(CONFIG.tools.scrubPower).toBe(1.8)
    expect(CONFIG.camera.fov).toBe(74)
    expect(DEFAULT_CONFIG.player.walkSpeed).toBe(4.1)
  })

  it('stages NEXT_ACTION and NEXT_RUN values until their real boundary', () => {
    tuning.apply({ 'tools.senseDuration': 6.5, 'run.parSeconds': 240 })
    expect(CONFIG.tools.senseDuration).toBe(DEFAULT_CONFIG.tools.senseDuration)
    expect(CONFIG.run.parSeconds).toBe(DEFAULT_CONFIG.run.parSeconds)

    tuning.activate('sense')
    expect(CONFIG.tools.senseDuration).toBe(6.5)
    expect(CONFIG.run.parSeconds).toBe(DEFAULT_CONFIG.run.parSeconds)

    tuning.activate('run')
    expect(CONFIG.run.parSeconds).toBe(240)
  })

  it('updates FirstPersonCamera projection live without replacing the camera instance', () => {
    const cam = new FirstPersonCamera()
    const instance = cam.camera
    cam.update(1 / 60, 0, 0, false, false, false)
    const oldFov = cam.camera.fov

    tuning.apply({ 'camera.fov': 78 })
    cam.update(1 / 60, 0, 0, false, false, false)
    expect(cam.camera).toBe(instance)
    expect(cam.camera.fov).toBe(78)
    expect(cam.camera.fov).not.toBe(oldFov)
  })

  it('tracks ranked eligibility accurately across cosmetic and gameplay tweaks', () => {
    expect(tuning.unranked).toBe(false)
    tuning.apply({ 'camera.fov': 72, 'run.parSeconds': 240 })
    expect(tuning.unranked).toBe(false)

    tuning.apply({ 'tools.hooverPower': 2.0 })
    expect(tuning.unranked).toBe(true)

    tuning.apply({ 'tools.hooverPower': DEFAULT_CONFIG.tools.hooverPower })
    expect(tuning.unranked).toBe(true)
    tuning.activate('run')
    expect(tuning.unranked).toBe(true)

    resetTuning()
    expect(tuning.unranked).toBe(false)
  })
})
