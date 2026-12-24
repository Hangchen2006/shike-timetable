import { expect, it } from 'vitest'
import { config, sample, store, timetable } from '../src/core/sampleData'
import {
  SCHEDULE_PRESETS,
  defaults,
  shiftTime,
  sectionDuration,
  groupSectionsByPeriod,
  findOverlapIndices,
  cascadeResolveOverlaps,
  renumber,
  matchSchedulePreset,
  extendSectionTimes,
} from '../src/core/schedulePresets'
import { configError, decode } from '../src/core/storage'

it('T54 新建与示例课表按苏科大 14 节，调整副本不会改写预设', () => {
  const expected =
    '08:00-08:45 08:55-09:40 09:55-10:40 10:50-11:35 11:45-12:30 12:40-13:25 13:35-14:20 14:30-15:15 15:25-16:10 16:20-17:05 17:15-18:00 18:10-18:55 19:05-19:50 20:00-20:45 20:55-21:40 21:50-22:35'
  const cfg = config()
  expect(
    extendSectionTimes(cfg.sectionTimes, 16)
      .map((t) => t.startTime + '-' + t.endTime)
      .join(' '),
  ).toBe(expected)
  expect(cfg.maxSections).toBe(14)
  expect(sample().config).toEqual(cfg)
  cfg.sectionTimes[0].startTime = '07:50'
  expect(matchSchedulePreset(cfg.sectionTimes)).toBeNull()
  expect(timetable().config.sectionTimes).toEqual(defaults.slice(0, 14))
})

it.each(SCHEDULE_PRESETS)('T55 $id 匹配、逐级扩节和 JSON 往返', (preset) => {
  const base = preset.sectionTimes
  expect(matchSchedulePreset([...base])).toBe(preset)
  for (let n = base.length; n <= 16; n++) {
    const times = extendSectionTimes(base, n)
    expect(times.slice(0, base.length)).toEqual(base)
    const cfg = { ...config(), maxSections: n, sectionTimes: times }
    expect(configError(cfg)).toBe('')
    const data = store([timetable('测试', cfg)])
    expect(decode(JSON.stringify(data))).toEqual(data)
  }
})

it('T60 归类按上课时间，保持原索引并省略空组', () => {
  const slots = renumber(
    ['11:59', '12:00', '17:59', '18:00'].map((startTime) => ({
      startTime,
      endTime: shiftTime(startTime, 45),
    })),
  )
  expect(groupSectionsByPeriod(slots).map((g) => [g.key, g.items.map((i) => i.index)])).toEqual([
    ['morning', [0]],
    ['afternoon', [1, 2]],
    ['evening', [3]],
  ])
  expect(groupSectionsByPeriod([])).toEqual([])
  expect(groupSectionsByPeriod(slots.slice(1, 3))).toHaveLength(1)
})

it('T61 步进跨小时及全天上下限', () => {
  expect(shiftTime('08:55', 10)).toBe('09:05')
  expect(shiftTime('00:01', -5)).toBe('00:00')
  expect(shiftTime('23:55', 5)).toBe('23:59')
  expect(sectionDuration(defaults[0])).toBe(45)
})

it('T62 包含、连续及分散重叠不影响原始输入或可保留的间隔', () => {
  const slots = config().sectionTimes
  Object.assign(slots[0], { startTime: '09:10', endTime: '09:55' })
  slots[9].startTime = '16:00'
  expect(findOverlapIndices(slots)).toEqual([1, 9])
  const { times, clamped } = cascadeResolveOverlaps(slots)
  expect(clamped).toBe(false)
  expect(times.slice(1, 4).map((t) => t.startTime)).toEqual(['09:55', '10:40', '11:25'])
  expect(times.map(sectionDuration)).toEqual(slots.map(sectionDuration))
  expect(times[6].endTime).toBe('14:25')
  expect(times[7]).toEqual(slots[7])
  expect(slots[1]).toEqual(defaults[1])
  expect(configError({ ...config(), sectionTimes: times })).toBe('')
  expect(cascadeResolveOverlaps(times).times).toEqual(times)
  expect(cascadeResolveOverlaps([])).toEqual({ times: [], clamped: false })
})

it.each([0, 5, 12])('T62 第 %i 处临近午夜的尾部压缩', (index) => {
  const slots = config().sectionTimes
  Object.assign(slots[index], { startTime: '23:45', endTime: index === 12 ? '23:55' : '23:59' })
  const { times, clamped } = cascadeResolveOverlaps(slots)
  expect(clamped).toBe(true)
  expect(times.slice(0, index)).toEqual(slots.slice(0, index))
  expect(times.at(-1)?.endTime).toBe('23:59')
  if (index === 12) expect(times[13].startTime).toBe('23:55')
  expect(times.every((t) => sectionDuration(t) >= 1)).toBe(true)
  expect(configError({ ...config(), sectionTimes: times })).toBe('')
})
