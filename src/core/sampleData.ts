import type { AppStorageData, CourseItem, SemesterConfig, Timetable } from '../types/schedule'
import { monday, parseWeeks } from './weeks'

export const id = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join('-')
export const now = () => new Date().toISOString()
export const defaults = [
  '08:00 08:45',
  '08:55 09:40',
  '10:00 10:45',
  '10:55 11:40',
  '13:30 14:15',
  '14:25 15:10',
  '15:30 16:15',
  '16:25 17:10',
  '18:00 18:45',
  '18:55 19:40',
  '20:00 20:45',
  '20:55 21:40',
  '21:45 22:15',
  '22:20 22:50',
  '22:55 23:25',
  '23:30 23:59',
].map((time, i) => ({ section: i + 1, startTime: time.split(' ')[0], endTime: time.split(' ')[1] }))

export function config(): SemesterConfig {
  return {
    startDate: monday(),
    totalWeeks: 20,
    maxSections: 12,
    showWeekend: true,
    showNonCurrentWeek: false,
    sectionTimes: defaults.slice(0, 12),
  }
}
export function timetable(name = '我的课表', settings = config(), courses: CourseItem[] = []): Timetable {
  return { id: id(), name, config: settings, courses, updatedAt: now() }
}
export function store(tables: Timetable[] = []): AppStorageData {
  return { schemaVersion: 1, activeTimetableId: tables[0]?.id ?? null, timetables: tables }
}
export const csvHeader = '课程名称,星期,节次,周次,教室,教师'
export function sample() {
  const data: [string, CourseItem['dayOfWeek'], number, string, string, string, string][] = [
    ['高等数学', 1, 1, '1-18', '理科楼 A301', '陈老师', 'blue'],
    ['大学英语', 1, 5, '1-16', '文科楼 205', '王老师', 'mint'],
    ['计算机基础', 1, 9, '1-15单', '信息楼 302', '周老师', 'purple'],
    ['线性代数', 2, 3, '1-18', '理科楼 B202', '李老师', 'orange'],
    ['体育 · 羽毛球', 2, 7, '1-16', '体育馆', '张老师', 'aqua'],
    ['大学物理', 3, 1, '1-16', '理科楼 A205', '徐老师', 'purple'],
    ['高等数学', 3, 5, '1-18', '理科楼 A301', '陈老师', 'blue'],
    ['艺术鉴赏', 3, 9, '1-12', '艺术楼 101', '孙老师', 'rose'],
    ['大学英语', 4, 3, '1-16', '文科楼 205', '王老师', 'mint'],
    ['物理实验', 4, 7, '1-15单', '实验楼 401', '徐老师', 'gold'],
    ['程序设计', 4, 7, '2-16双', '信息楼 306', '刘老师', 'lime'],
    ['程序设计', 5, 1, '1-16', '信息楼 306', '刘老师', 'lime'],
    ['线性代数', 5, 5, '1-18', '理科楼 B202', '李老师', 'orange'],
    ['摄影基础', 6, 3, '1-10', '艺术楼 208', '孙老师', 'rose'],
  ]
  return timetable(
    '示例课表',
    config(),
    data.map(([name, dayOfWeek, startSection, w, location, teacher, color]) => ({
      id: id(),
      name,
      dayOfWeek,
      startSection,
      endSection: startSection + 1,
      weeks: parseWeeks(w),
      location,
      teacher,
      color,
    })),
  )
}
