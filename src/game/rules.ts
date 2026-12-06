import { CONFIG } from './config'
import { ALL_CATEGORIES, CATEGORIES, ROOMS, type ItemCategory } from './rooms'

export type Phase = 'playing' | 'room_complete' | 'won'

export type TeachingRecord = {
  timestampSec: number
  roomId: string
  roomName: string
  itemId: string
  category: ItemCategory
  objectLabel: string
  zoneLabel: string
  actor: 'player' | 'robot'
  taughtNewRule: boolean
}

export type RunState = {
  phase: Phase
  roomIndex: number
  totalRooms: number
  roomTidied: number
  roomTotal: number
  totalTidied: number
  grandTotalItems: number
  score: number
  combo: number
  comboTimer: number
  elapsed: number
  roomElapsed: number
  learnedRules: ItemCategory[]
  playerPlacements: number
  robotPlacements: number
  mistakes: number
  speedBonus: number
  mansionBonus: number
  trainingLog: TeachingRecord[]
  /** True when a non-default GAMEPLAY Tweak value was active at any point in this run. */
  unranked: boolean
}

export const TOTAL_MANSION_ITEMS = ROOMS.reduce((sum, r) => sum + r.items.length, 0)

export function createRun(roomIndex = 0): RunState {
  const room = ROOMS[Math.max(0, Math.min(ROOMS.length - 1, roomIndex))]
  return {
    phase: 'playing',
    roomIndex: room.index,
    totalRooms: ROOMS.length,
    roomTidied: 0,
    roomTotal: room.items.length,
    totalTidied: 0,
    grandTotalItems: TOTAL_MANSION_ITEMS,
    score: 0,
    combo: 0,
    comboTimer: 0,
    elapsed: 0,
    roomElapsed: 0,
    learnedRules: [],
    playerPlacements: 0,
    robotPlacements: 0,
    mistakes: 0,
    speedBonus: 0,
    mansionBonus: 0,
    trainingLog: [],
    unranked: false,
  }
}

export type PlaceOutcome = {
  state: RunState
  points: number
  taughtNewRule: boolean
  roomCleared: boolean
  mansionWon: boolean
}

/**
 * Record a valid object placement into its matching furniture zone.
 * If performed by the player on an unlearned category, the robot learns that rule permanently!
 */
export function recordPlacement(
  state: RunState,
  itemId: string,
  category: ItemCategory,
  actor: 'player' | 'robot',
): PlaceOutcome {
  if (state.phase !== 'playing') {
    return { state, points: 0, taughtNewRule: false, roomCleared: false, mansionWon: false }
  }
  const room = ROOMS[state.roomIndex]
  const meta = CATEGORIES[category]
  const alreadyKnown = state.learnedRules.includes(category)
  const taughtNewRule = actor === 'player' && !alreadyKnown

  const combo = Math.min(CONFIG.score.comboMax, state.comboTimer > 0 ? state.combo + 1 : 1)
  const basePoints = actor === 'robot' ? CONFIG.score.robotAssist : CONFIG.score.placeItem
  const points = basePoints * combo + (taughtNewRule ? CONFIG.score.teachBonus : 0)

  const roomTidied = Math.min(state.roomTotal, state.roomTidied + 1)
  const totalTidied = state.totalTidied + 1
  const learnedRules = taughtNewRule ? [...state.learnedRules, category] : state.learnedRules

  const record: TeachingRecord = {
    timestampSec: Number(state.elapsed.toFixed(2)),
    roomId: room.id,
    roomName: room.name,
    itemId,
    category,
    objectLabel: meta.label,
    zoneLabel: meta.zoneLabel,
    actor,
    taughtNewRule,
  }

  let phase: Phase = 'playing'
  let speedBonus = state.speedBonus
  let mansionBonus = state.mansionBonus
  let score = state.score + points
  const roomCleared = roomTidied >= state.roomTotal
  let mansionWon = false

  if (roomCleared) {
    const roomParLeft = Math.max(0, Math.ceil(CONFIG.run.parSeconds / ROOMS.length - state.roomElapsed))
    const bonus = roomParLeft * CONFIG.score.speedBonusPerSec
    speedBonus += bonus
    score += bonus
    if (state.roomIndex >= ROOMS.length - 1) {
      phase = 'won'
      mansionWon = true
      mansionBonus = CONFIG.run.mansionBonus
      score += mansionBonus
    } else {
      phase = 'room_complete'
    }
  }

  return {
    points,
    taughtNewRule,
    roomCleared,
    mansionWon,
    state: {
      ...state,
      phase,
      roomTidied,
      totalTidied,
      score,
      combo,
      comboTimer: CONFIG.score.comboWindow,
      learnedRules,
      playerPlacements: state.playerPlacements + (actor === 'player' ? 1 : 0),
      robotPlacements: state.robotPlacements + (actor === 'robot' ? 1 : 0),
      speedBonus,
      mansionBonus,
      trainingLog: [...state.trainingLog, record],
    },
  }
}

/** Record an incorrect drop-zone attempt so the robot and UI can gently guide the player. */
export function recordMistake(state: RunState): RunState {
  if (state.phase !== 'playing') return state
  return { ...state, mistakes: state.mistakes + 1, combo: 0, comboTimer: 0 }
}

/** Advance into the next, bigger mansion room while carrying over Pip's learned rules and score! */
export function advanceToNextRoom(state: RunState): RunState {
  if (state.roomIndex >= ROOMS.length - 1) return state
  const nextIndex = state.roomIndex + 1
  const nextRoom = ROOMS[nextIndex]
  return {
    ...state,
    phase: 'playing',
    roomIndex: nextIndex,
    roomTidied: 0,
    roomTotal: nextRoom.items.length,
    roomElapsed: 0,
    combo: 0,
    comboTimer: 0,
  }
}

export function tick(state: RunState, dt: number): RunState {
  if (state.phase !== 'playing') return state
  const comboTimer = Math.max(0, state.comboTimer - dt)
  return {
    ...state,
    elapsed: state.elapsed + dt,
    roomElapsed: state.roomElapsed + dt,
    comboTimer,
    combo: comboTimer > 0 ? state.combo : 0,
  }
}

export function tidyPercent(state: RunState): number {
  if (state.roomTotal <= 0) return 100
  return Math.round((state.roomTidied / state.roomTotal) * 100)
}

export function stars(state: RunState): 0 | 1 | 2 | 3 {
  if (state.phase !== 'won') return 0
  if (state.learnedRules.length >= ALL_CATEGORIES.length && state.mistakes <= 2 && state.elapsed <= CONFIG.run.parSeconds) {
    return 3
  }
  if (state.learnedRules.length >= ALL_CATEGORIES.length - 1 && state.mistakes <= 6) {
    return 2
  }
  return 1
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
