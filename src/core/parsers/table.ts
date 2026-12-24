import type { ParseResult, SemesterConfig } from '../../types/schedule'
import { draft, expandSections } from '../draft'
import { blocks, block, day, section } from './normalize'
import type { Grid } from './htmlParser'

const columns = {
  name: /课程名称|课程名|^课程$|科目|课名|^名称$/,
  day: /星期|周几|礼拜/,
  period: /^(上课)?节次$|^节$|节数范围|起止节/,
  start: /开始节|起始节|^起节/,
  end: /结束节|终止节|^止节/,
  weeks: /周次|起止周|周数|教学周|^周$|上课周(?!几)/,
  location: /地点|教室|场地/,
  teacher: /教师|老师|授课人/,
}
export const labels = {
  name: '课程名',
  day: '星期',
  period: '节次',
  start: '开始节次',
  end: '结束节次',
  weeks: '周次',
  location: '教室',
  teacher: '教师',
}
export function mapping(headers: string[]) {
  return Object.fromEntries(
    Object.entries(columns).map(([k, re]) => {
      const i = headers.findIndex((h) => re.test(h.replace(/\s/g, '')))
      return [k, i < 0 ? null : i]
    }),
  )
}
export function remap(
  result: ParseResult,
  map: NonNullable<ParseResult['columnMapping']>,
  cfg: SemesterConfig,
): ParseResult {
  const items = result
    .listRows!.filter((row) => row.some(Boolean))
    .map((row) => {
      const field = (key: keyof typeof labels) => row[map[key] ?? -1]?.trim() || ''
      const time = section(field('period'))
      return draft(
        {
          name: field('name'),
          dayOfWeek: day(field('day')),
          startSection: section(field('start')).startSection ?? time.startSection,
          endSection: section(field('end')).endSection ?? time.endSection,
          weeksRaw: field('weeks'),
          location: field('location'),
          teacher: field('teacher'),
        },
        cfg,
        row.join(' · '),
      )
    })
  return expandSections({ ...result, items, columnMapping: map }, cfg)
}
export function empty(sourceType: ParseResult['sourceType']): ParseResult {
  return { items: [], warnings: [], unparsedLines: [], sourceType, detectedFormat: 'unknown' }
}
export function table(grid: Grid, cfg: SemesterConfig, source: ParseResult['sourceType']): ParseResult {
  const result = empty(source)
  const rows = grid.map((row) => Array.from(row, (c) => c?.value.trim() || ''))
  const days = rows.map((row) =>
    row.map((value) =>
      /^(周|星期|礼拜|[a-z]{3}|[一二三四五六日天]$)/i.test(value) ? day(value) : undefined,
    ),
  )
  const head = days.findIndex(
    (row, i) =>
      new Set(row.filter(Boolean)).size >= 2 ||
      (row.some(Boolean) && rows[i].some((value) => /^(时间|节次|时段)$/.test(value))),
  )
  // 清单数据中的姓名（如“周三”）也可能看似星期，优先使用前面的清单表头。
  const index = rows.findIndex((row) => Object.values(mapping(row)).filter((i) => i !== null).length >= 2)
  const listHeader = index >= 0 ? mapping(rows[index]) : undefined
  const isList = index < head && listHeader?.name != null && listHeader.day != null
  if (head >= 0 && !isList) {
    result.detectedFormat = 'grid'
    const left = days[head].findIndex(Boolean)
    const periods = rows.map((row) =>
      row
        .slice(0, left)
        .reverse()
        .map(section)
        .find((t) => t.startSection),
    )
    for (let r = head + 1; r < grid.length; r++) {
      const time = periods[r]
      days[head].forEach((d, col) => {
        const cell = grid[r][col]
        if (!d || !cell?.value || /^[-—/无休\s]+$/.test(cell.value)) return
        const end =
          periods[r + cell.span - 1]?.endSection ??
          (time?.endSection ? time.endSection + cell.span - 1 : undefined)
        for (const raw of blocks(cell.value, true)) {
          const fields = block(raw, { dayOfWeek: d, startSection: time?.startSection, endSection: end })
          if (!time && !fields.weeksRaw && !fields.startSection) result.unparsedLines.push(raw)
          else result.items.push(draft(fields, cfg, raw))
        }
      })
    }
    return expandSections(result, cfg)
  }
  const header = index >= 0 ? index : rows.findIndex((row) => row.filter(Boolean).length >= 2)
  if (header < 0) return result
  result.detectedFormat = 'list'
  result.listHeaders = rows[header]
  result.listRows = rows.slice(header + 1)
  if (index < 0) result.warnings.push('未识别标准表头，请核对列映射')
  return remap(result, mapping(rows[header]), cfg)
}
