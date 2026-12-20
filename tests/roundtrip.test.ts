import { expect, it } from 'vitest'
import { calendar } from '../src/exporters/icsExporter'
import { serialize, combine, sync } from '../src/exporters/jsonSync'
import { config, sample, store, timetable } from '../src/core/sampleData'
import { paste } from '../src/core/parsers'
import { finish } from '../src/core/draft'
import { decode } from '../src/core/storage'

it('多行标签、单双周、课程名包含英文', () => {
  const text =
    '课程名称：Python 编程\n星期一\n第1-2节\n1-15周(单)\n教师：王老师\n地点：实验楼 101\n\n写作 周三 第3-4节 1-16周\n教师：林老师\n地点：人文楼 205'
  const list = paste(text, config()).items.map(finish)
  expect(list).toHaveLength(2)
  expect(list[0]).toMatchObject({
    name: 'Python 编程',
    dayOfWeek: 1,
    startSection: 1,
    teacher: '王老师',
    location: '实验楼 101',
  })
  expect(list[1]).toMatchObject({ name: '写作', teacher: '林老师', location: '人文楼 205' })
})
it('单日表头含日期，连续两门课、周次紧邻节次', () => {
  const html =
    '<table><tr><td>节次<td>星期三 (9/9)<tr><td>1-2<td>大学英语<br>1-15周(单)1-2节<br>王老师<br>A101<br>写作<br>2-16周(双)1-2节<br>李老师<br>B102</table>'
  const list = paste(html, config()).items.map(finish)
  expect(list[0]).toMatchObject({
    name: '大学英语',
    dayOfWeek: 3,
    startSection: 1,
    endSection: 2,
    teacher: '王老师',
    location: 'A101',
  })
  expect(list[1]).toMatchObject({ name: '写作', dayOfWeek: 3, teacher: '李老师', location: 'B102' })
})
it('ICS 浮动本地时间、转义、UTF-8 字节折行与日程唯一性', () => {
  const t = sample()
  t.config.startDate = '2026-09-07'
  t.courses = [
    {
      ...t.courses[0],
      weeks: [1, 3],
      name: '中文课程'.repeat(15),
      location: 'A,楼;三层\\东',
      note: 'a\nb',
    },
    { ...t.courses[3], dayOfWeek: 3, weeks: [2] },
  ]
  const file = calendar(t)
  const lines = file.split('\r\n')
  expect(lines.every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true)
  expect(lines.filter((l) => l.startsWith('DTSTART'))).toEqual([
    'DTSTART:20260907T080000',
    'DTSTART:20260921T080000',
    'DTSTART:20260916T100000',
  ])
  expect(lines).toContain('DTEND:20260907T094000')
  expect(new Set(lines.filter((l) => l.startsWith('UID:'))).size).toBe(3)
  expect(file.replaceAll('\r\n ', '')).toContain('SUMMARY:' + t.courses[0].name)
  expect(file).toContain('LOCATION:A\\,楼\\;三层\\\\东')
  expect(file).toContain('a\\nb')
})
it('同步包完整往返与结构校验', () => {
  const data = store([sample(), timetable()])
  const pack = sync(serialize(data))
  expect(combine(store(), pack, false)).toEqual(data)
  expect(combine(data, pack, false).timetables).toHaveLength(4)
  const single = sync(serialize(data, data.timetables[0]))
  expect(combine(data, single, true).timetables).toHaveLength(2)
  for (const change of [
    { dayOfWeek: 8 },
    { weeks: [2, 1] },
    { endSection: 17 },
    { color: 'bad' },
    { name: '' },
    { teacher: 42 },
  ]) {
    const t = sample()
    Object.assign(t.courses[0], change)
    expect(() => decode(serialize(store([t])))).toThrow()
  }
  data.timetables[0].config.startDate = '2026-09-08'
  expect(() => sync(serialize(data))).toThrow()
})
