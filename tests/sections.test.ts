import { it, expect } from 'vitest'
import * as xlsx from 'xlsx'
import { parseFile, paste, remap } from '../src/core/parsers'
import { expandSections, finish } from '../src/core/draft'
import { config, defaults, extendConfig, store, timetable } from '../src/core/sampleData'
import { SCHEDULE_PRESETS, renumber } from '../src/core/schedulePresets'
import { configError, load, save } from '../src/core/storage'

const legacy = () => ({ ...config(), maxSections: 12, sectionTimes: renumber(SCHEDULE_PRESETS[2].sectionTimes) })

function gridCourses(cell: string) {
  const html = '<table><tr><th>节次<th>星期三<tr><td>1-2<td>' + cell.replaceAll('\n', '<br>') + '</table>'
  return paste(html, config()).items.map(finish)
}

it('B13 断开的周次、节次和教室编号连写，保留英文单词间距', () => {
  const cell = 'Software\nEngineering (1\n2-1\n4节)1-10周,12-1\n3周/场地:教7-5\n0\n2/教师:示例甲'
  expect(gridCourses(cell)).toMatchObject([
    {
      name: 'Software Engineering',
      startSection: 12,
      endSection: 14,
      weeks: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13],
      location: '教7-502',
    },
  ])
})

it.each(['选课备注:', '选课备\n注： ', '备注:', '考核方式:', '学分:'])(
  'B14 空值尾字段 %s 后同格多课均保留',
  (key) => {
    const cell = [
      '算法竞赛A (1-2节)1-8周(单)/场地:机房101/教师:示例甲/' + key,
      '算法竞赛B (1-2节)2-8周(双)/场地:机房102/教师:示例乙/' + key,
      '算法\n竞赛C (1-2节)9周/场地:机房103/教师:示例丙',
    ].join('\n')
    expect(gridCourses(cell)).toMatchObject([
      { name: '算法竞赛A', location: '机房101', weeks: [1, 3, 5, 7] },
      { name: '算法竞赛B', location: '机房102', weeks: [2, 4, 6, 8] },
      { name: '算法竞赛C', location: '机房103', weeks: [9] },
    ])
  },
)

it('B13 与 B14 数字开头的课名不并入前一课的学时', () => {
  const cell = '甲课(1-2节)1周/学分:2/课程总学时:32\n3D设计(1-2节)2周/教室:机房10\n2'
  expect(gridCourses(cell)).toMatchObject([{ name: '甲课' }, { name: '3D设计', location: '机房102' }])
})

it('B14 姓名与房间在冒号后折行时仍属于上一门课', () => {
  const cell = '甲课(1-2节)1周/教\n师:\n周一例\n乙课(1-2节)2周/教室:\nC4-103\n丙课(1-2节)3周/老师:示例丙'
  expect(gridCourses(cell)).toMatchObject([
    { name: '甲课', teacher: '周一例' },
    { name: '乙课', location: 'C4-103' },
    { name: '丙课', teacher: '示例丙' },
  ])
})

it.each([
  ['课程总学时:48', 'C/C++进阶实验'],
  ['课\n程总学时：48', 'TCP/\nIP'],
  ['选课备\n注:', '输入/输出'],
  ['学分:2', 'CAD/CAM'],
  ['教\n师:\n示例甲', 'UI/UX设计'],
  ['场地:A101', '网络 TCP/IP:基础'],
])('B15 尾字段 %s 后保留同格斜杠课名 %s', (field, title) => {
  const cell = [
    '数据结构(1-2节)1-8周/校区:南区/' + field,
    title + '(1-2节)9-16周/场地:机房102/教师:示例乙/选课备注:',
    'IO/输入/输出(1-2节)17周/场地:机房103/教师:示例丙',
  ].join('\n')
  expect(gridCourses(cell)).toMatchObject([
    { name: '数据结构', weeks: [1, 2, 3, 4, 5, 6, 7, 8] },
    { name: title.replace('\n', ''), location: '机房102', teacher: '示例乙', weeks: [9, 10, 11, 12, 13, 14, 15, 16] },
    { name: 'IO/输入/输出', location: '机房103', teacher: '示例丙', weeks: [17] },
  ])
})

it('T26 地点优先、周姓教师、斜杠课名与同格多课', () => {
  const html =
    '<table><tr><th>节次<th>周三<tr><td>1-3<td>' +
    '输入/输出(1-2节)1-4周/教室:A/校区:乙区/老师:周一例，示例甲/学分:2<br>' +
    'Linux<br>系统应用（1-3节）5周/校<br>区:丙区/上课地点:B/任课教师:示例乙/周学时:2</table>'
  expect(paste(html, config()).items.map(finish)).toMatchObject([
    { name: '输入/输出', dayOfWeek: 3, teacher: '周一例,示例甲', location: 'A', endSection: 2 },
    { name: 'Linux系统应用', dayOfWeek: 3, teacher: '示例乙', location: 'B', endSection: 3 },
  ])
})

it('T27 全渠道自动扩节，原设置不变，重复校验保持 ID 和唯一提示', async () => {
  const cfg = config()
  const csv = '课程,星期,节次,周次\n晚课,周五,13-16,1-8周'
  const html = '<table><tr><th>节次<th>周五<tr><td>13-16<td>晚课 1-8周</table>'
  const book = xlsx.utils.book_new()
  xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet(csv.split('\n').map((s) => s.split(','))))
  const bytes = (s: string) => new TextEncoder().encode(s)
  for (const r of [
    paste('晚课 星期五 第13-16节 1-8周', cfg),
    paste(csv, cfg),
    paste('', cfg, html),
    await parseFile('grid.html', bytes(html), cfg),
    await parseFile('list.csv', bytes(csv), cfg),
    await parseFile('grid.xls', bytes(html), cfg),
    await parseFile('list.xlsx', xlsx.write(book, { type: 'buffer', bookType: 'xlsx' }), cfg),
  ]) {
    expect(r.requiredMaxSections).toBe(16)
    expect(r.items.map(finish)).toMatchObject([
      { name: '晚课', dayOfWeek: 5, startSection: 13, endSection: 16 },
    ])
    expect(r.warnings).toHaveLength(1)
    expect(expandSections(r, cfg)).toEqual(r)
    expect(cfg).toEqual(config())
  }
})

it('T27 重映射、移除后不保留旧提示，17–18 节、缺星期和周次越界仍拦截', () => {
  const cfg = legacy()
  const r = paste(
    '科目,星期,节次,周次,备用\n晚课,周一,12-14,1-3,1-2\n越界,周一,17-18,1-3,1-2\n异常,,14,31,1-2',
    cfg,
  )
  expect(r.items.map((i) => i.issues.length)).toEqual([0, 1, 2])
  expect(r.items[1].issues.join()).toContain('节次')
  expect(r.requiredMaxSections).toBe(14)
  const mapped = remap(r, { ...r.columnMapping, period: 4 }, cfg)
  expect(mapped.requiredMaxSections).toBeUndefined()
  expect(mapped.warnings).toEqual([])
  expect(remap(mapped, r.columnMapping!, cfg).requiredMaxSections).toBe(14)
  expect(expandSections({ ...r, items: [] }, cfg).warnings).toEqual([])
  const illegal = paste('越界 周五 17-18节 1-8周', cfg)
  expect(illegal.requiredMaxSections).toBeUndefined()
  expect(illegal.items[0].issues.join()).toContain('节次')
})

it('T27 保留自定义末节，顺延作息，可通过存储校验', () => {
  const cfg = legacy()
  expect(extendConfig(config(), 16).sectionTimes).toEqual(defaults)
  cfg.sectionTimes[11] = { section: 12, startTime: '21:20', endTime: '22:05' }
  const raw = JSON.stringify(cfg)
  const next = extendConfig(cfg, 14)
  expect(next.sectionTimes.slice(0, 12)).toEqual(cfg.sectionTimes)
  expect(next.sectionTimes[12].startTime).toBe('22:05')
  expect(configError(next)).toBe('')
  const data = store([timetable('扩节', next, paste('晚课 周一 12-14节 每周', cfg).items.map(finish))])
  save(data)
  expect(load().data).toEqual(data)
  expect(JSON.stringify(cfg)).toBe(raw)
  expect(() => extendConfig(cfg, 17)).toThrow()
})

it('T27 临近午夜，所有新增节次有效且不跨日', () => {
  for (const endTime of ['22:05', '23:30', '23:55', '23:58', '23:59']) {
    const cfg = legacy()
    cfg.sectionTimes[11] = { section: 12, startTime: '21:20', endTime }
    for (let target = 13; target <= 16; target++) {
      const next = extendConfig(cfg, target)
      expect(configError(next)).toBe('')
      expect(next.sectionTimes.at(-1)!.endTime <= '23:59').toBe(true)
      if (endTime <= '23:55') expect(next.sectionTimes.slice(0, 12)).toEqual(cfg.sectionTimes)
      expect(cfg.sectionTimes[11].endTime).toBe(endTime)
    }
  }
})
