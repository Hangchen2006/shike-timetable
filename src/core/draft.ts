import type { CourseItem, ParseDraftItem, SemesterConfig } from '../types/schedule'
import { id } from './sampleData'
import { formatWeeks, parseWeeks } from './weeks'

export type Fields = ParseDraftItem['course']
export function draft(c: Fields, cfg: SemesterConfig, rawText = '', tempId = c.id || id()): ParseDraftItem {
  const issues: string[] = []
  if (!c.name.trim()) issues.push('缺少课程名')
  if (!c.dayOfWeek || c.dayOfWeek > 7) issues.push('星期无效')
  if (
    !c.startSection ||
    !c.endSection ||
    c.startSection < 1 ||
    c.startSection > c.endSection ||
    c.endSection > cfg.maxSections
  )
    issues.push('节次应在 1–' + cfg.maxSections + ' 之间')
  const weeksRaw = c.weeksRaw ?? formatWeeks(c.weeks || [])
  const weeks = parseWeeks(weeksRaw, cfg.totalWeeks)
  if (!weeks.length) issues.push('周次应在 1–' + cfg.totalWeeks + ' 之间')
  return {
    tempId,
    rawText,
    issues,
    course: { location: '', teacher: '', ...c, id: tempId, weeksRaw, weeks },
  }
}
export function finish(row: ParseDraftItem): CourseItem {
  if (row.issues.length) throw new Error(row.issues.join('，'))
  const c = row.course as CourseItem
  return { ...c, name: c.name.trim(), weeksRaw: formatWeeks(c.weeks) }
}
