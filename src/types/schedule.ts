export interface SectionTime {
  section: number // 1..maxSections
  startTime: string // "HH:mm", 如 "08:00"
  endTime: string // "HH:mm", 如 "08:45"
}

export interface CourseItem {
  id: string
  name: string // 课程名称（必填）
  dayOfWeek: 1 | 2 | 3 | 4 | 5 | 6 | 7 // 1=周一 .. 7=周日
  startSection: number // 起始节次 >= 1
  endSection: number // 结束节次 >= startSection
  weeks: number[] // 升序去重周次数组，如 [1,3,5,7]
  weeksRaw?: string // 原始或展示用周次文本，如 "1-7周(单)"
  location: string // 教室/地点，可空
  teacher: string // 任课教师，可空
  note?: string // 备注（如实验分组、原始未解析补充）
  color?: string // 主题色标识，未指定时按课程名稳定配色
}

export interface SemesterConfig {
  startDate: string // 开学第一周周一 "YYYY-MM-DD"
  totalWeeks: number // 1..30，默认 20
  maxSections: number // 6..16，默认 14
  showWeekend: boolean // 是否展示周六日（含周末课程时导入自动开启）
  showNonCurrentWeek: boolean // 是否灰显非本周课程
  sectionTimes: SectionTime[]
}

export interface Timetable {
  id: string
  name: string // 如 "2026秋 课程表"
  updatedAt: string // ISO 时间戳
  config: SemesterConfig
  courses: CourseItem[]
}

export interface AppStorageData {
  schemaVersion: 1
  activeTimetableId: string | null
  timetables: Timetable[]
}

export interface ParseDraftItem {
  tempId: string
  course: Partial<CourseItem> & { name: string }
  rawText: string
  issues: string[] // 缺失或异常字段说明（空数组表示通过校验）
}

export interface ParseResult {
  requiredMaxSections?: number // 仅限校对预览，生成时写入目标课表的 config
  sourceType: 'paste-html' | 'paste-text' | 'file-html' | 'file-csv' | 'file-excel' | 'file-pdf'
  items: ParseDraftItem[]
  unparsedLines: string[]
  warnings: string[]
  detectedFormat: 'grid' | 'list' | 'blocks' | 'unknown'
  listHeaders?: string[] // 供清单模式手动调整列映射
  listRows?: string[][] // 供重新映射字段
  columnMapping?: Record<string, number | null>
}
