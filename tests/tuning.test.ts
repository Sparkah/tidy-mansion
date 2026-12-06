import { afterEach, describe, expect, it } from 'vitest'
import { RoomCamera } from '../src/game/camera'
import { CONFIG, DEFAULT_CONFIG } from '../src/game/config'
import { tuning } from '../src/game/tuning'

function resetTuning() {
  tuning.apply(Object.fromEntries(tuning.controls.map(control => [control.id, control.default])))
  tuning.activate('task')
  tuning.activate('run')
}

afterEach(resetTuning)

describe('Tidy Mansion tuning', () => {
  it('validates ranges, steps, types and unknown ids without partial writes', () => {
    const before = tuning.read()
    for (const patch of [
      { 'robot.walkSpeed': 4.0, 'camera.fov': 999 },
      { 'robot.walkSpeed': 2.73 },
      { 'robot.walkSpeed': '3' },
      { 'camera.fov': Infinity },
      { unknown: 4 },
    ]) {
      expect(() => tuning.apply(patch)).toThrow()
      expect(tuning.read()).toEqual(before)
    }

    tuning.apply({ 'robot.walkSpeed': 4.2, 'camera.fov': 56 })
    expect(CONFIG.robot.walkSpeed).toBe(4.2)
    expect(CONFIG.camera.fov).toBe(56)
    expect(DEFAULT_CONFIG.robot.walkSpeed).toBe(2.7)
  })

  it('stages NEXT_ACTION and NEXT_RUN values until their real boundary', () => {
    tuning.apply({ 'robot.scanSeconds': 1.2, 'run.parSeconds': 240 })
    expect(CONFIG.robot.scanSeconds).toBe(DEFAULT_CONFIG.robot.scanSeconds)
    expect(CONFIG.run.parSeconds).toBe(DEFAULT_CONFIG.run.parSeconds)

    tuning.activate('task')
    expect(CONFIG.robot.scanSeconds).toBe(1.2)
    expect(CONFIG.run.parSeconds).toBe(DEFAULT_CONFIG.run.parSeconds)

    tuning.activate('run')
    expect(CONFIG.run.parSeconds).toBe(240)
  })

  it('updates the RoomCamera projection live without replacing the camera instance', () => {
    const cam = new RoomCamera()
    const instance = cam.camera
    cam.update(1 / 60, false)
    const oldFov = cam.camera.fov

    tuning.apply({ 'camera.fov': 60 })
    cam.update(1 / 60, false)
    expect(cam.camera).toBe(instance)
    expect(cam.camera.fov).toBe(60)
    expect(cam.camera.fov).not.toBe(oldFov)
  })

  it('tracks ranked eligibility accurately across cosmetic and gameplay tweaks', () => {
    expect(tuning.unranked).toBe(false)
    tuning.apply({ 'camera.fov': 58, 'run.parSeconds': 240 })
    expect(tuning.unranked).toBe(false)

    tuning.apply({ 'robot.walkSpeed': 4.5 })
    expect(tuning.unranked).toBe(true)

    tuning.apply({ 'robot.walkSpeed': DEFAULT_CONFIG.robot.walkSpeed })
    expect(tuning.unranked).toBe(true)
    tuning.activate('run')
    expect(tuning.unranked).toBe(true) // parSeconds became active!

    resetTuning()
    expect(tuning.unranked).toBe(false)
  })
})
