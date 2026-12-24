import type { CourseItem, SemesterConfig } from '../types/schedule'
import { dateLabel, shiftDate } from './weeks'

export type SwipeDirection = -1 | 0 | 1
export type BoundaryEdge = 'start' | 'end'

export interface StepDayResult {
  week: number
  day: number
  changed: boolean
  boundary?: BoundaryEdge
}

export interface StepWeekResult {
  week: number
  changed: boolean
  boundary?: BoundaryEdge
}

export interface WeekOverviewItem {
  week: number
  startDate: string
  endDate: string
  mondayLabel: string
  rangeLabel: string
  isCurrent: boolean
  courseCount: number
}

export function stepDay(
  week: number,
  activeDay: number,
  delta: -1 | 1,
  totalWeeks: number,
  numDays: number,
): StepDayResult {
  const safeTotal = Math.max(1, totalWeeks)
  const safeDays = Math.max(1, Math.min(7, numDays))
  const safeWeek = Math.max(1, Math.min(safeTotal, week))
  const safeDay = Math.max(1, Math.min(safeDays, activeDay))

  if (delta > 0) {
    if (safeDay < safeDays) return { week: safeWeek, day: safeDay + 1, changed: true }
    if (safeWeek < safeTotal) return { week: safeWeek + 1, day: 1, changed: true }
    return { week: safeWeek, day: safeDay, changed: false, boundary: 'end' }
  }

  if (safeDay > 1) return { week: safeWeek, day: safeDay - 1, changed: true }
  if (safeWeek > 1) return { week: safeWeek - 1, day: safeDays, changed: true }
  return { week: safeWeek, day: safeDay, changed: false, boundary: 'start' }
}

export function stepWeek(week: number, delta: -1 | 1, totalWeeks: number): StepWeekResult {
  const safeTotal = Math.max(1, totalWeeks)
  const safeWeek = Math.max(1, Math.min(safeTotal, week))
  const next = safeWeek + delta
  if (next < 1) return { week: 1, changed: false, boundary: 'start' }
  if (next > safeTotal) return { week: safeTotal, changed: false, boundary: 'end' }
  return { week: next, changed: true }
}

export function resolveSwipe(dx: number, durationMs: number, width: number): SwipeDirection {
  const absX = Math.abs(dx)
  if (!absX) return 0
  const safeWidth = Math.max(240, width || 360)
  const distanceThreshold = Math.max(48, Math.min(88, safeWidth * 0.18))
  const fastFlick = absX >= 28 && durationMs > 0 && durationMs < 260 && absX / durationMs >= 0.35
  if (absX >= distanceThreshold || fastFlick) {
    return dx < 0 ? 1 : -1
  }
  return 0
}

export function buildWeekOverview(
  cfg: Pick<SemesterConfig, 'startDate' | 'totalWeeks' | 'showWeekend'>,
  courses: Pick<CourseItem, 'weeks'>[],
  currentWeek: number,
): WeekOverviewItem[] {
  const numDays = cfg.showWeekend ? 7 : 5
  const counts = new Int32Array(cfg.totalWeeks + 1)
  for (const course of courses) {
    for (const w of course.weeks) {
      if (w >= 1 && w <= cfg.totalWeeks) counts[w]++
    }
  }
  const items: WeekOverviewItem[] = []
  for (let w = 1; w <= cfg.totalWeeks; w++) {
    const startDate = shiftDate(cfg.startDate, 7 * (w - 1))
    const endDate = shiftDate(startDate, numDays - 1)
    const mondayLabel = dateLabel(startDate)
    items.push({
      week: w,
      startDate,
      endDate,
      mondayLabel,
      rangeLabel: mondayLabel + ' – ' + dateLabel(endDate),
      isCurrent: w === currentWeek,
      courseCount: counts[w],
    })
  }
  return items
}
