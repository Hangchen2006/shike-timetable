import type { CourseItem, ParseDraftItem, ParseResult, SemesterConfig } from '../types/schedule'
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
    issues.push(
      (c.endSection ?? 0) > 16 || (c.startSection ?? 0) > 16
        ? '每日最多 16 节，请修改节次'
        : '节次应在 1–' + cfg.maxSections + ' 之间',
    )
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
const expansion = '生成课表时将自动扩展为每日'

export function expandSections(result: ParseResult, cfg: SemesterConfig): ParseResult {
  let peak = cfg.maxSections
  for (const {
    course: { startSection: start, endSection: end },
  } of result.items) {
    if (start && end && start >= 1 && start <= end && end <= 16) peak = Math.max(peak, end)
  }
  if (peak === cfg.maxSections && !result.requiredMaxSections) return result
  const warnings = result.warnings.filter((w) => !w.includes(expansion))
  const next = { ...cfg, maxSections: peak }
  const items = result.items.map((row) => draft(row.course, next, row.rawText, row.tempId))
  if (peak > cfg.maxSections) {
    warnings.push(
      `检测到第 ${peak} 节课程，超出当前设置的每日 ${cfg.maxSections} 节。${expansion} ${peak} 节并补齐默认作息，生成后可在设置中调整。`,
    )
  }
  return { ...result, items, warnings, requiredMaxSections: peak > cfg.maxSections ? peak : undefined }
}

export function finish(row: ParseDraftItem): CourseItem {
  if (row.issues.length) throw new Error(row.issues.join('，'))
  const c = row.course as CourseItem
  return { ...c, name: c.name.trim(), weeksRaw: formatWeeks(c.weeks) }
}
