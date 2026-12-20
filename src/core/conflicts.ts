import type { CourseItem } from '../types/schedule'

export function intersects(a: CourseItem, b: CourseItem) {
  return a.dayOfWeek === b.dayOfWeek && a.startSection <= b.endSection && b.startSection <= a.endSection
}
export function conflicts(courses: CourseItem[]) {
  const ids = new Set<string>()
  let pairs = 0
  for (let i = 0; i < courses.length; i++) {
    const a = courses[i]
    for (let j = 0; j < i; j++) {
      const b = courses[j]
      if (intersects(a, b) && a.weeks.some((n) => b.weeks.includes(n))) {
        ids.add(a.id)
        ids.add(b.id)
        pairs++
      }
    }
  }
  return { ids, pairs }
}

export interface Slot {
  start: number
  end: number
  courses: CourseItem[]
  clash: number
  conflictIds: Set<string>
}
// Combine intersecting cards into one expandable group so none can cover another.
export function slots(courses: CourseItem[], day: number, week?: number, includeOthers = false) {
  const list = courses
    .filter((c) => c.dayOfWeek === day && (!week || includeOthers || c.weeks.includes(week)))
    .sort((a, b) => a.startSection - b.startSection || a.endSection - b.endSection)
  const result: Slot[] = []
  for (const c of list) {
    const last = result.at(-1)
    if (last && c.startSection <= last.end) {
      last.end = Math.max(c.endSection, last.end)
      last.courses.push(c)
    } else
      result.push({
        start: c.startSection,
        end: c.endSection,
        courses: [c],
        clash: 0,
        conflictIds: new Set(),
      })
  }
  for (const slot of result) {
    if (week) slot.courses.sort((a, b) => Number(b.weeks.includes(week)) - Number(a.weeks.includes(week)))
    slot.conflictIds = conflicts(slot.courses.filter((c) => !week || c.weeks.includes(week))).ids
    slot.clash = slot.conflictIds.size
  }
  return result
}
