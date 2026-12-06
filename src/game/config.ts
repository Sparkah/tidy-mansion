/**
 * All gameplay tuning for Tidy Mansion in one place.
 * Source defaults remain immutable for Tweak Reset and Save with Manus.
 */
export const DEFAULT_CONFIG = {
  robot: {
    /** Robot walking speed across the room (m/s). */
    walkSpeed: 2.7,
    /** Seconds Pip pauses to scan an object before carrying it. */
    scanSeconds: 0.75,
    /** Seconds Pip waits between autonomous tidy tasks. */
    thinkCooldown: 1.1,
    /** Turning speed (rad/s) for smooth shortest-angle yaw alignment. */
    turnSpeed: 8.5,
  },
  score: {
    /** Base points for placing an item into its proper zone. */
    placeItem: 100,
    /** Bonus points when the player teaches Pip a brand-new category rule. */
    teachBonus: 200,
    /** Points awarded when Pip autonomously tidies an item using a learned rule. */
    robotAssist: 120,
    /** Consecutive tidy placements within comboWindow raise the multiplier. */
    comboWindow: 8.0,
    comboMax: 5,
    /** Bonus points per remaining par-time second on room completion. */
    speedBonusPerSec: 10,
  },
  camera: {
    fov: 46,
    /** Orbit distance multiplier (1.0 = default room framing). */
    distanceScale: 1.0,
    /** Smooth camera damping speed. */
    follow: 7,
    /** Orbit rotation sensitivity. */
    rotateSpeed: 1.0,
  },
  run: {
    /** Par seconds per room used for speed bonus and star rating. */
    parSeconds: 180,
    /** Extra score multiplier for completing all rooms cleanly. */
    mansionBonus: 500,
  },
} as const

type MutableConfig<T> = {
  -readonly [K in keyof T]: T[K] extends number
    ? number
    : T[K] extends object
      ? MutableConfig<T[K]>
      : T[K]
}
export const CONFIG: MutableConfig<typeof DEFAULT_CONFIG> = structuredClone(DEFAULT_CONFIG)
