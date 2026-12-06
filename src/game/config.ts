/**
 * All gameplay tuning for Tidy Mansion in one place.
 * Source defaults remain immutable for Tweak Reset and Save with Manus.
 */
export const DEFAULT_CONFIG = {
  player: {
    /** Base first-person walking speed (m/s). */
    walkSpeed: 4.1,
    /** Sprint speed while holding Shift (m/s). */
    sprintSpeed: 6.2,
    /** Standing eye height in meters. */
    eyeHeight: 1.62,
    /** Crouched eye height for inspecting floor stains up close. */
    crouchHeight: 1.06,
    /** Horizontal reach distance for cleaning & organizing (m). */
    reach: 3.4,
    /** Collision capsule radius for walls and furniture (m). */
    radius: 0.42,
  },
  tools: {
    /** Wipes/Sponge scrub speed multiplier. */
    scrubPower: 1.0,
    /** Hoover suction speed multiplier. */
    hooverPower: 1.0,
    /** Dirt Sense scanner pulse duration (s). */
    senseDuration: 4.0,
    /** Stain clean threshold (0..1) that snaps a surface to 100% spotless. */
    stainAutoFinish: 0.82,
  },
  score: {
    /** Points for scrubbing a dirt/grime stain spotless. */
    cleanStain: 120,
    /** Points for hoovering a dust/crumb/cobweb cluster clean. */
    vacuumDust: 100,
    /** Points for bagging a piece of trash. */
    bagTrash: 75,
    /** Points for fixing a crooked painting, tipped stool, open drawer, or lamp. */
    littleFix: 90,
    /** Points per individual bubble popped on Bubble Wrap or Silicone Pop-It. */
    popBubble: 15,
    /** Bonus points for finishing & binning/shelving a fully popped Bubble Wrap or Pop-It. */
    finishPoppable: 115,
    /** Base points for placing an item into its proper zone. */
    placeItem: 110,
    /** Bonus points when organizing an everyday item category for the first time. */
    firstCategoryBonus: 200,
    /** Consecutive tidy actions within comboWindow raise the multiplier. */
    comboWindow: 8.5,
    comboMax: 5,
    /** Bonus points per remaining par-time second on room completion. */
    speedBonusPerSec: 8,
  },
  camera: {
    /** First-person vertical field of view (degrees). */
    fov: 68,
    /** Smooth head-bob and camera damping factor. */
    follow: 10,
    /** Look sensitivity multiplier. */
    rotateSpeed: 1.0,
  },
  run: {
    /** Par seconds per room used for speed bonus and star rating. */
    parSeconds: 210,
    /** Extra score bonus for completing all 3 mansion rooms. */
    mansionBonus: 600,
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
