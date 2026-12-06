import { CONFIG } from './config'
import { CATEGORY_META, getRoomTaskTotal, ROOMS, type ItemCategory, type ZoneId } from './rooms'

export type TaskCounts = {
  stainsDone: number
  stainsTotal: number
  dustDone: number
  dustTotal: number
  trashDone: number
  trashTotal: number
  fixesDone: number
  fixesTotal: number
  propsDone: number
  propsTotal: number
  poppablesDone: number
  poppablesTotal: number
}

export type ScoreSummary = {
  score: number
  stars: number
  roomsCleared: number
  categoriesOrganized: number
  stainsCleaned: number
  dustVacuumed: number
  trashBagged: number
  fixesCompleted: number
  bubblesPopped: number
  poppablesFinished: number
  itemsTidied: number
  elapsedSeconds: number
}

export type ActionReward = {
  points: number
  combo: number
  roomComplete: boolean
}

export type PlacementResult = {
  ok: boolean
  firstTimeCategory: boolean
  points: number
  combo: number
  expectedZone: ZoneId
  expectedZoneLabel: string
  itemLabel: string
  roomComplete: boolean
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/**
 * Pure, testable game rules for Tidy Mansion 2.0:
 * Tracks all 6 tactile cleaning & tidying categories per room (wash, hoover, trash, fixes, props, poppables),
 * combo multipliers, and star/score progression from small tutorial room to Grand Hall.
 */
export class MansionRules {
  roomIndex = 0
  score = 0
  combo = 0
  comboTimer = 0
  elapsedSeconds = 0
  roomElapsedSeconds = 0

  stainsCleanedTotal = 0
  dustVacuumedTotal = 0
  trashBaggedTotal = 0
  fixesCompletedTotal = 0
  bubblesPoppedTotal = 0
  poppablesFinishedTotal = 0
  itemsTidiedTotal = 0
  roomsCleared = 0
  mansionCompleted = false
  unranked = false

  counts: TaskCounts = {
    stainsDone: 0,
    stainsTotal: 0,
    dustDone: 0,
    dustTotal: 0,
    trashDone: 0,
    trashTotal: 0,
    fixesDone: 0,
    fixesTotal: 0,
    propsDone: 0,
    propsTotal: 0,
    poppablesDone: 0,
    poppablesTotal: 0,
  }

  private organizedCategories = new Set<ItemCategory>()

  constructor() {
    this.resetRun()
  }

  resetRun(): void {
    this.roomIndex = 0
    this.score = 0
    this.combo = 0
    this.comboTimer = 0
    this.elapsedSeconds = 0
    this.roomElapsedSeconds = 0
    this.stainsCleanedTotal = 0
    this.dustVacuumedTotal = 0
    this.trashBaggedTotal = 0
    this.fixesCompletedTotal = 0
    this.bubblesPoppedTotal = 0
    this.poppablesFinishedTotal = 0
    this.itemsTidiedTotal = 0
    this.roomsCleared = 0
    this.mansionCompleted = false
    this.unranked = false
    this.organizedCategories.clear()
    this.startRoom(0)
  }

  startRoom(index: number): void {
    const safe = Math.max(0, Math.min(ROOMS.length - 1, index))
    this.roomIndex = safe
    this.roomElapsedSeconds = 0
    const room = ROOMS[safe]
    this.counts = {
      stainsDone: 0,
      stainsTotal: room.stains.length,
      dustDone: 0,
      dustTotal: room.dusts.length,
      trashDone: 0,
      trashTotal: room.trash.length,
      fixesDone: 0,
      fixesTotal: room.fixes.length,
      propsDone: 0,
      propsTotal: room.clutter.length,
      poppablesDone: 0,
      poppablesTotal: room.poppables.length,
    }
  }

  get currentRoom() {
    return ROOMS[this.roomIndex]
  }

  get roomDoneCount(): number {
    return (
      this.counts.stainsDone +
      this.counts.dustDone +
      this.counts.trashDone +
      this.counts.fixesDone +
      this.counts.propsDone +
      this.counts.poppablesDone
    )
  }

  get roomTotalCount(): number {
    return getRoomTaskTotal(this.currentRoom)
  }

  get roomProgress(): number {
    const total = this.roomTotalCount
    return total > 0 ? Math.min(1, this.roomDoneCount / total) : 1
  }

  get roomPercent(): number {
    return Math.round(this.roomProgress * 100)
  }

  get isRoomClean(): boolean {
    return this.roomTotalCount > 0 && this.roomDoneCount >= this.roomTotalCount
  }

  get hasNextRoom(): boolean {
    return this.roomIndex < ROOMS.length - 1
  }

  get categoriesOrganizedCount(): number {
    return this.organizedCategories.size
  }

  hasOrganizedCategory(category: ItemCategory): boolean {
    return this.organizedCategories.has(category)
  }

  getOrganizedCategories(): ItemCategory[] {
    return [...this.organizedCategories]
  }

  step(dt: number): void {
    this.elapsedSeconds += dt
    this.roomElapsedSeconds += dt
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt)
      if (this.comboTimer === 0) this.combo = 0
    }
  }

  private bumpCombo(basePoints: number): { points: number; combo: number } {
    this.combo = Math.min(CONFIG.score.comboMax, this.combo + 1)
    this.comboTimer = CONFIG.score.comboWindow
    const mult = 1 + (this.combo - 1) * 0.2
    const points = Math.round(basePoints * mult)
    this.score += points
    return { points, combo: this.combo }
  }

  private checkRoomCompletion(): boolean {
    if (!this.isRoomClean) return false
    const alreadyCounted = this.roomsCleared > this.roomIndex
    if (!alreadyCounted) {
      this.roomsCleared = this.roomIndex + 1
      const savedSec = Math.max(0, CONFIG.run.parSeconds - this.roomElapsedSeconds)
      this.score += Math.round(savedSec * CONFIG.score.speedBonusPerSec)
      if (this.roomIndex === ROOMS.length - 1) {
        this.mansionCompleted = true
        this.score += CONFIG.run.mansionBonus
      }
      return true
    }
    return false
  }

  recordStainCleaned(): ActionReward {
    if (this.counts.stainsDone < this.counts.stainsTotal) this.counts.stainsDone += 1
    this.stainsCleanedTotal += 1
    const { points, combo } = this.bumpCombo(CONFIG.score.cleanStain)
    return { points, combo, roomComplete: this.checkRoomCompletion() }
  }

  recordDustVacuumed(): ActionReward {
    if (this.counts.dustDone < this.counts.dustTotal) this.counts.dustDone += 1
    this.dustVacuumedTotal += 1
    const { points, combo } = this.bumpCombo(CONFIG.score.vacuumDust)
    return { points, combo, roomComplete: this.checkRoomCompletion() }
  }

  recordTrashBagged(): ActionReward {
    if (this.counts.trashDone < this.counts.trashTotal) this.counts.trashDone += 1
    this.trashBaggedTotal += 1
    const { points, combo } = this.bumpCombo(CONFIG.score.bagTrash)
    return { points, combo, roomComplete: this.checkRoomCompletion() }
  }

  recordFixCompleted(): ActionReward {
    if (this.counts.fixesDone < this.counts.fixesTotal) this.counts.fixesDone += 1
    this.fixesCompletedTotal += 1
    const { points, combo } = this.bumpCombo(CONFIG.score.littleFix)
    return { points, combo, roomComplete: this.checkRoomCompletion() }
  }

  recordBubblePopped(): { points: number } {
    this.bubblesPoppedTotal += 1
    this.score += CONFIG.score.popBubble
    return { points: CONFIG.score.popBubble }
  }

  recordPoppableFinished(): ActionReward {
    if (this.counts.poppablesDone < this.counts.poppablesTotal) this.counts.poppablesDone += 1
    this.poppablesFinishedTotal += 1
    const { points, combo } = this.bumpCombo(CONFIG.score.finishPoppable)
    return { points, combo, roomComplete: this.checkRoomCompletion() }
  }

  /** Validate and score placing an everyday object into its matching home zone. */
  placeItem(category: ItemCategory, zoneId: ZoneId): PlacementResult {
    const meta = CATEGORY_META[category]
    if (meta.zone !== zoneId) {
      this.combo = 0
      this.comboTimer = 0
      return {
        ok: false,
        firstTimeCategory: false,
        points: 0,
        combo: this.combo,
        expectedZone: meta.zone,
        expectedZoneLabel: meta.zoneLabel,
        itemLabel: meta.label,
        roomComplete: false,
      }
    }

    let firstTimeCategory = false
    if (!this.organizedCategories.has(category)) {
      this.organizedCategories.add(category)
      firstTimeCategory = true
    }

    if (this.counts.propsDone < this.counts.propsTotal) this.counts.propsDone += 1
    this.itemsTidiedTotal += 1

    const gained = this.bumpCombo(CONFIG.score.placeItem)
    const points = gained.points + (firstTimeCategory ? CONFIG.score.firstCategoryBonus : 0)
    if (firstTimeCategory) this.score += CONFIG.score.firstCategoryBonus

    return {
      ok: true,
      firstTimeCategory,
      points,
      combo: this.combo,
      expectedZone: meta.zone,
      expectedZoneLabel: meta.zoneLabel,
      itemLabel: meta.label,
      roomComplete: this.checkRoomCompletion(),
    }
  }

  /** Sync absolute progress from an authoritative co-op snapshot cleanly. */
  syncFromCoopSnapshot(
    roomIndex: number,
    counts: Partial<TaskCounts>,
    learnedRules: ItemCategory[],
    teamScore: number,
  ): void {
    if (roomIndex !== this.roomIndex) this.startRoom(roomIndex)
    this.counts = { ...this.counts, ...counts }
    for (const cat of learnedRules) {
      this.organizedCategories.add(cat)
    }
    this.score = Math.max(this.score, teamScore)
    this.checkRoomCompletion()
  }

  computeStars(): 1 | 2 | 3 {
    if (this.score >= 5200 && this.roomsCleared >= ROOMS.length) return 3
    if (this.score >= 2800 || this.roomsCleared >= 2) return 2
    return 1
  }

  summary(): ScoreSummary {
    return {
      score: this.score,
      stars: this.computeStars(),
      roomsCleared: this.roomsCleared,
      categoriesOrganized: this.organizedCategories.size,
      stainsCleaned: this.stainsCleanedTotal,
      dustVacuumed: this.dustVacuumedTotal,
      trashBagged: this.trashBaggedTotal,
      fixesCompleted: this.fixesCompletedTotal,
      bubblesPopped: this.bubblesPoppedTotal,
      poppablesFinished: this.poppablesFinishedTotal,
      itemsTidied: this.itemsTidiedTotal,
      elapsedSeconds: this.elapsedSeconds,
    }
  }
}
