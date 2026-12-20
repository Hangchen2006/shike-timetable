import type { AppStorageData, CourseItem, SemesterConfig, Timetable } from '../types/schedule'
import { colors } from './colors'
import { store } from './sampleData'
import { weekday } from './weeks'

export const key = 'timetable_studio_v1'
export const backupKey = key + '_corrupted_backup'
const int = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max
const str = (s: unknown) => typeof s === 'string'
const validTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
const validId = (s: string) => typeof s === 'string' && /^[\w-]{1,128}$/.test(s)

export function configError(c: SemesterConfig) {
  if (
    !/^[1-9]\d{3}-\d\d-\d\d$/.test(c.startDate) ||
    !Number.isFinite(Date.parse(c.startDate)) ||
    new Date(c.startDate).toISOString().slice(0, 10) !== c.startDate ||
    weekday(c.startDate) !== 1
  )
    return '请将开学日期设为第一周的周一'
  if (!int(c.totalWeeks, 1, 30) || !int(c.maxSections, 6, 16)) return '请设置 1–30 周，每日 6–16 节'
  if (
    !Array.isArray(c.sectionTimes) ||
    c.sectionTimes.length !== c.maxSections ||
    typeof c.showWeekend !== 'boolean' ||
    typeof c.showNonCurrentWeek !== 'boolean'
  )
    return '课表配置不完整'
  let end = ''
  for (const [i, t] of c.sectionTimes.entries()) {
    if (
      t.section !== i + 1 ||
      !validTime(t.startTime) ||
      !validTime(t.endTime) ||
      t.startTime < end ||
      t.endTime <= t.startTime
    )
      return '请检查第 ' + (i + 1) + ' 节的起止时间，各节不能重叠'
    end = t.endTime
  }
  return ''
}
export function validCourse(c: CourseItem, s: SemesterConfig) {
  return (
    validId(c.id) &&
    str(c.name) &&
    c.name.trim().length > 0 &&
    str(c.location) &&
    str(c.teacher) &&
    (c.note === undefined || str(c.note)) &&
    (c.weeksRaw === undefined || str(c.weeksRaw)) &&
    (c.color === undefined || colors.some((color) => color === c.color)) &&
    int(c.dayOfWeek, 1, 7) &&
    int(c.startSection, 1, s.maxSections) &&
    int(c.endSection, c.startSection, s.maxSections) &&
    Array.isArray(c.weeks) &&
    c.weeks.length > 0 &&
    c.weeks.every((n, i) => int(n, i === 0 ? 1 : c.weeks[i - 1] + 1, s.totalWeeks))
  )
}
function unique(items: { id: string }[]) {
  return new Set(items.map((item) => item.id)).size === items.length
}
function validTable(t: Timetable) {
  return (
    validId(t.id) &&
    typeof t.name === 'string' &&
    !!t.name.trim() &&
    str(t.updatedAt) &&
    Number.isFinite(Date.parse(t.updatedAt)) &&
    !configError(t.config) &&
    Array.isArray(t.courses) &&
    unique(t.courses) &&
    t.courses.every((c) => validCourse(c, t.config))
  )
}
export function decode(raw: string): AppStorageData {
  try {
    const d: AppStorageData = JSON.parse(raw)
    if (
      d.schemaVersion === 1 &&
      Array.isArray(d.timetables) &&
      unique(d.timetables) &&
      d.timetables.every(validTable) &&
      (d.timetables.length
        ? d.timetables.some((t) => t.id === d.activeTimetableId)
        : d.activeTimetableId === null)
    )
      return d
  } catch {
    /* Use a single user-facing error for invalid packages. */
  }
  throw new Error('同步包损坏或版本不兼容，请选择本应用导出的 JSON 文件')
}
export function load() {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return { data: store(), problem: '' }
    try {
      return { data: decode(raw), problem: '' }
    } catch {
      if (localStorage.getItem(backupKey) !== raw) {
        if (localStorage.getItem(backupKey) !== null)
          localStorage.setItem(backupKey + '_' + Date.now(), localStorage.getItem(backupKey)!)
        localStorage.setItem(backupKey, raw)
      }
      return { data: store(), problem: '本地数据损坏，已备份原始内容。请选择恢复方式。' }
    }
  } catch {
    return {
      data: store(),
      problem: '本机存储不可用或空间不足，请允许存储或释放空间后重新打开。原数据未改动。',
    }
  }
}
export function save(data: AppStorageData) {
  const raw = JSON.stringify(data)
  decode(raw)
  localStorage.setItem(key, raw)
}
