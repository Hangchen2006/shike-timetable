import { expect, it } from 'vitest'
import { parseScheduleTimes, splitBigPeriods } from '../src/core/ocr/scheduleTimeParser'
import { clock, SCHEDULE_PRESETS } from '../src/core/schedulePresets'
const box = (text: string, x = 0, y = 0) => ({ text, bbox: { x0: x, x1: x + 130, y0: y, y1: y + 16 } })
it.each([
  '8:00-8:45',
  '08:00–08:45',
  '08：00—08：45',
  '08:00 至 08:45',
  '08:00208:45',
  '08:00%208:45',
  '08.00~08.45',
  'OB:00 - 08:4S',
  '08 : 00 08 : 45',
])('T56 容错 %s', (text) => {
  const [c] = parseScheduleTimes([box(text)])
  expect(c.original).toEqual([{ section: 1, startTime: '08:00', endTime: '08:45' }])
  expect(c.times.length).toBe(6)
  expect(c.note).toContain('补齐')
})
it.each(['2026-2027 第 1 节 12-14', '24:00-25:00', '18:60-19:45', '11:30-09:30', '10:00-10:00', '1:00', ''])(
  'T57 忽略无效值 %s',
  (text) => expect(parseScheduleTimes([box(text)])).toEqual([]),
)
it('T56 坐标重组、独立起止列、乱序和去重', () => {
  const [c] = parseScheduleTimes([
    box('11:20', 270, 34),
    box('8:30', 30),
    box('10:35', 30, 32),
    box('09:15', 270, 4),
    box('08:30-09:15', 93, 65),
  ])
  expect(c.original.map((t) => t.startTime)).toEqual(['08:30', '10:35'])
})
it('T56 连续分栏与并列方案', () => {
  const rows = SCHEDULE_PRESETS.slice(0, 3).map((p) =>
    p.sectionTimes.map((t) => t.startTime + '~' + t.endTime),
  )
  const dual = (a: string[], b: string[]) =>
    parseScheduleTimes(a.flatMap((s, i) => [box(s, 20, i * 32), box(b[i], 250, i * 32)]))
  expect(dual(rows[0].slice(0, 7), rows[0].slice(7))[0].times).toEqual(SCHEDULE_PRESETS[0].sectionTimes)
  expect(dual(rows[1], rows[2]).map((c) => c.times)).toEqual(
    SCHEDULE_PRESETS.slice(1, 3).map((p) => p.sectionTimes),
  )
})
it.each([
  [90, '08:40', '08:50'],
  [95, '08:45', '08:50'],
  [100, '08:45', '08:55'],
] as const)('T56 %i 分钟大节', (d, end, start) => {
  const [c] = parseScheduleTimes(
    Array.from({ length: 5 }, (_, i) =>
      box(clock(480 + i * 120) + '-' + clock(480 + i * 120 + d), 0, i * 30),
    ),
  )
  expect(c.canSplitBigPeriods).toBe(true)
  const s = splitBigPeriods(c.original)
  expect(s).toHaveLength(10)
  expect([s[0].endTime, s[1].startTime]).toEqual([end, start])
})
it('T56 按中位时长过滤课间和午休，保留重叠以便校对', () => {
  const [c] = parseScheduleTimes(
    ['08:00-08:45', '08:45-08:55', '08:55-09:40', '09:30-10:15', '11:40-13:30'].map((s, i) =>
      box(s, 0, i * 32),
    ),
  )
  expect(c.filteredOut.map((t) => t.startTime)).toEqual(['08:45', '11:40'])
  expect(c.times[2].startTime).toBe('09:30')
})
it('T56 过多时段仅取前 16 节', () => {
  const [c] = parseScheduleTimes(
    Array.from({ length: 18 }, (_, i) => box(clock(i * 60) + '-' + clock(i * 60 + 45), 0, i * 32)),
  )
  expect(c.times).toHaveLength(16)
  expect(c.count).toBe(18)
  expect(c.note).toContain('16')
})
