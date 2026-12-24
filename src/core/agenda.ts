import type { CourseItem, SectionTime } from '../types/schedule'
import type { Slot } from './conflicts'

function minutes(value: string) {
  const [h, m] = value.split(':').map(Number)
  return h * 60 + m
}

// The caller passes a clock only for the local calendar date being displayed.
export function agenda(groups: Slot[], times: SectionTime[], week: number, clock?: number) {
  const entries = groups.flatMap((group) =>
    group.courses.map((course) => {
      const start = times[course.startSection - 1].startTime
      const end = times[course.endSection - 1].endTime
      const active = course.weeks.includes(week)
      const ended = active && clock !== undefined && minutes(end) <= clock
      return { course, group, start, end, active, ended }
    }),
  )
  // 周表同一格内本周课优先，日程只对展开后的条目恢复时间顺序。
  entries.sort((a, b) =>
    a.course.startSection - b.course.startSection || a.course.endSection - b.course.endSection,
  )
  const live = entries.filter((e) => e.active)
  const focus = clock === undefined ? undefined : live.find((e) => !e.ended)
  const current = focus && clock !== undefined && minutes(focus.start) <= clock
  const remaining = focus && clock !== undefined ? minutes(current ? focus.end : focus.start) - clock : 0
  return {
    entries,
    focus,
    current,
    remaining,
    count: live.length,
    finished: live.filter((e) => e.ended).length,
  }
}

export type Agenda = ReturnType<typeof agenda>
export function durationText(n: number) {
  return n < 120 ? n + ' 分钟' : Math.floor(n / 60) + ' 小时' + (n % 60 ? ' ' + (n % 60) + ' 分' : '')
}
export function sectionLabel(c: CourseItem) {
  return (c.startSection === c.endSection ? c.startSection : c.startSection + '–' + c.endSection) + ' 节'
}
