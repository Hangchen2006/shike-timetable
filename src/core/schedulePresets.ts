import type { SectionTime } from '../types/schedule'

export const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
export const clock = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0')

export interface SchedulePreset {
  id: string
  name: string
  summary: string
  sectionTimes: SectionTime[]
}

function preset(id: string, name: string, summary: string, starts: string, length = 45): SchedulePreset {
  const sectionTimes = starts.split(' ').map((startTime, i) => ({
    section: i + 1,
    startTime,
    endTime: clock(minutes(startTime) + length),
  }))
  return { id, name, summary, sectionTimes }
}

const morning = '08:00 08:55 10:00 10:55'
const summer = morning + ' 14:00 14:55 16:00 16:55 19:00 19:55'
const winter = '13:30 14:25 15:30 16:25'

export const SCHEDULE_PRESETS = [
  preset(
    'sust-14',
    '苏州科技大学',
    '默认 · 2026–2027 校历',
    '08:00 08:55 09:55 10:50 11:45 12:40 13:35 14:30 15:25 16:20 17:15 18:10 19:05 20:00',
  ),
  preset('univ-12-summer', '高校通用 · 夏季', '下午 14:00 起', summer + ' 20:50 21:45'),
  preset(
    'univ-12-winter',
    '高校通用 · 冬季',
    '下午 13:30 起 · 原默认',
    morning + ' ' + winter + ' 18:00 18:55 20:00 20:55',
  ),
  preset(
    'univ-13-45',
    '高校 13 节制',
    '上午 5 节',
    morning + ' 11:45 ' + winter + ' 18:30 19:25 20:20 21:15',
  ),
  preset('univ-10-45', '高校 10 节制', '五大节拆十小节', summer),
  preset(
    'school-10-40',
    '中小学',
    '每节 40 分钟',
    '08:00 08:50 09:50 10:40 14:00 14:50 15:45 16:35 18:30 19:20',
    40,
  ),
]

export const defaults = [
  ...SCHEDULE_PRESETS[0].sectionTimes,
  { section: 15, startTime: '20:55', endTime: '21:40' },
  { section: 16, startTime: '21:50', endTime: '22:35' },
]

export function matchSchedulePreset(times: SectionTime[]) {
  return (
    SCHEDULE_PRESETS.find(
      ({ sectionTimes }) =>
        sectionTimes.length === times.length &&
        sectionTimes.every((t, i) => t.startTime === times[i].startTime && t.endTime === times[i].endTime),
    ) ?? null
  )
}

export function renumber(times: Pick<SectionTime, 'startTime' | 'endTime'>[]) {
  return times.map(({ startTime, endTime }, i) => ({ section: i + 1, startTime, endTime }))
}

export function extendSectionTimes(base: SectionTime[], target: number) {
  if (!Number.isInteger(target) || target < 6 || target > 16) throw new Error('每日应为 6–16 节')
  const times = renumber(base.slice(0, target))
  if (times.length === target) return times
  const limit = minutes('23:59')
  // 临近午夜时仅重新分配无法保留的末尾时段，每个新增节次至少一分钟。
  while (times.length && minutes(times.at(-1)!.endTime) + target - times.length > limit) times.pop()
  let end = minutes(times.at(-1)?.endTime || '00:00')
  for (let i = times.length; i < target; i++) {
    const slot = base[i] ?? defaults[i]
    const start = Math.max(end, Math.min(minutes(slot.startTime), limit - (target - i)))
    const duration = minutes(slot.endTime) - minutes(slot.startTime)
    end = start + Math.min(duration, Math.floor((limit - start) / (target - i)))
    times.push({ section: i + 1, startTime: clock(start), endTime: clock(end) })
  }
  return times
}

export function sectionDuration(slot: SectionTime) {
  return minutes(slot.endTime) - minutes(slot.startTime)
}

export function shiftTime(time: string, deltaMinutes: number) {
  return clock(Math.min(1439, Math.max(0, minutes(time) + deltaMinutes)))
}

export function groupSectionsByPeriod(times: SectionTime[]) {
  const periods = [
    { key: 'morning', label: '上午' },
    { key: 'afternoon', label: '下午' },
    { key: 'evening', label: '晚上' },
  ] as const
  const groups = periods.map((period) => ({
    ...period,
    items: [] as { index: number; slot: SectionTime }[],
  }))
  times.forEach((slot, index) => {
    const group = slot.startTime < '12:00' ? 0 : slot.startTime < '18:00' ? 1 : 2
    groups[group].items.push({ slot, index })
  })
  return groups.filter((g) => g.items.length)
}

export function findOverlapIndices(times: SectionTime[]) {
  return times.flatMap((slot, i) => (i && slot.startTime < times[i - 1].endTime ? [i] : []))
}

export function cascadeResolveOverlaps(input: SectionTime[]) {
  let clamped = false
  let previousEnd = 0
  const times = input.map((slot, i) => {
    // 给每个后续节次预留一分钟，即便上一节已经到 23:59 也能收敛。
    const latestEnd = 1439 - (input.length - 1 - i)
    const desired = Math.max(previousEnd, minutes(slot.startTime))
    const start = Math.min(desired, latestEnd - 1)
    const duration = Math.max(1, sectionDuration(slot))
    previousEnd = Math.min(start + duration, latestEnd)
    if (start !== desired || previousEnd !== start + duration) clamped = true
    return { ...slot, startTime: clock(start), endTime: clock(previousEnd) }
  })
  return { times, clamped }
}
