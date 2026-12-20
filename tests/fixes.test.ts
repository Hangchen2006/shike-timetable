import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import iconv from 'iconv-lite'
import { config, timetable } from '../src/core/sampleData'
import { parseFile, paste } from '../src/core/parsers'
import { finish } from '../src/core/draft'
import { slots } from '../src/core/conflicts'
import { calendar } from '../src/exporters/icsExporter'

const cfg = config()
const courses = (text: string) => paste(text, cfg).items.map(finish)

it.each(['周一帆', '周二平', '周三'])('B01 网格列决定星期，教师 %s 保持原名', async (teacher) => {
  const html =
    '<table><tr><th>节次<th>周一<th>周三<tr><td>第1节<td><td rowspan="2">数据结构<br>1-16周<br>' +
    teacher +
    '<br>信息楼402<tr><td>第2节<td></table>'
  for (const rows of [
    paste('', cfg, html),
    await parseFile('教务.xls', new TextEncoder().encode(html), cfg),
  ]) {
    expect(rows.items.map(finish)).toMatchObject([
      { name: '数据结构', teacher, dayOfWeek: 3, startSection: 1, endSection: 2, location: '信息楼402' },
    ])
  }
})
it('B01 网格正文保留课程名，纯文本仍识别星期', () => {
  expect(courses('科目\t上课周几\t节次\t起止周\t教师\n数据结构\t周二\t1-2\t1-16周\t周三')).toMatchObject([
    { name: '数据结构', dayOfWeek: 2, teacher: '周三' },
  ])
  expect(courses('节次\t星期四\n1-2\t周一讲堂 1-8周 教师:周一帆 教室:A101')).toMatchObject([
    { name: '周一讲堂', dayOfWeek: 4, teacher: '周一帆', location: 'A101' },
  ])
  expect(courses('研讨课 教师:周一帆 星期四 1-2节 1-8周 教室:A101')).toMatchObject([
    { name: '研讨课', dayOfWeek: 4, teacher: '周一帆' },
  ])
})
it.each(['1,2,3节', '第1、2、3节', '１， ２，３节'])('B02 连堂 %s 包含首节', (period) => {
  const raw = '模拟电路实验 星期二 ' + period + ' 2-12周(双) 实验楼B204 王老师'
  expect(courses(raw)).toMatchObject([
    {
      name: '模拟电路实验',
      dayOfWeek: 2,
      startSection: 1,
      endSection: 3,
      weeks: [2, 4, 6, 8, 10, 12],
      location: '实验楼B204',
      teacher: '王老师',
    },
  ])
})
it('B02 清单与网格支持逗号连堂，断开的列表要求校对', () => {
  expect(courses('实验 星期四 1-8周,1,2,3节')).toMatchObject([
    { startSection: 1, endSection: 3, weeks: [1, 2, 3, 4, 5, 6, 7, 8] },
  ])
  expect(courses('课程\t星期\t节次\t周次\n实验\t周一\t9,10,11,12\t3')).toMatchObject([
    { startSection: 9, endSection: 12 },
  ])
  expect(courses('节次\t周二\n第3,4,5节\t实验 3周')).toMatchObject([{ startSection: 3, endSection: 5 }])
  expect(paste('实验 星期四 1,2,4节 1-8周', cfg).items[0].issues.join()).toContain('节次')
})
it.each(['1-8(单),9-16(双)', '1-8周（单），9-16（双）', '1-8(单周)、9-16(双周)', '1-8单,9-16双'])(
  'B02 周段 %s 的单双周与导出日程一致',
  (raw) => {
    const list = courses('线性代数 星期四 3-4节 ' + raw + ' 理教202 刘老师')
    expect(list).toMatchObject([
      {
        name: '线性代数',
        dayOfWeek: 4,
        weeks: [1, 3, 5, 7, 10, 12, 14, 16],
        location: '理教202',
        teacher: '刘老师',
      },
    ])
    const file = calendar(timetable('混合周', { ...cfg, startDate: '2026-09-07' }, list))
    expect(file.match(/BEGIN:VEVENT/g)).toHaveLength(8)
    expect(file).not.toContain('DTSTART:20261105')
    expect(file).toContain('DTSTART:20261112')
  },
)
it.each(['单周', '双周', '每周', '全周'])('B03 名称含 %s 时保留真正的周次与教室', (word) => {
  const name = word + 'A课'
  for (const raw of [
    name + ' 周一 1-2节 1-15周(单) 教101 甲老师',
    '<table><tr><th>节次<th>周一<tr><td>1-2<td>' + name + '<br>1-15周(单)<br>教101<br>甲老师</table>',
  ]) {
    expect(courses(raw)).toMatchObject([
      { name, location: '教101', teacher: '甲老师', weeks: [1, 3, 5, 7, 9, 11, 13, 15] },
    ])
  }
})
it('B03 独立周次词仍可使用，名称内的词不能补齐缺失周次', () => {
  expect(courses('单周研讨课 周二 3-4节 双周 A101 王老师')[0].weeks).toEqual([
    2, 4, 6, 8, 10, 12, 14, 16, 18, 20,
  ])
  expect(paste('单周研讨课 周二 3-4节 A101 王老师', cfg).items[0].issues.join()).toContain('周次')
})
it.each(['gbk', 'utf8'])('B04 %s 上课周几和起止周分列', async (encoding) => {
  const data = iconv.encode(
    '科目,上课周几,节数范围,起止周,上课地点,授课人\n操作系统,周二,3-4节,1-16周,计算机楼301,陈教授',
    encoding,
  )
  const result = await parseFile('操作系统.csv', data, cfg)
  expect(result.columnMapping).toMatchObject({ day: 1, weeks: 3 })
  expect(result.items.map(finish)).toMatchObject([
    { dayOfWeek: 2, weeksRaw: '1-16周', location: '计算机楼301', teacher: '陈教授' },
  ])
  expect(paste('科目\t上课周几\t节次\n原理\t周三\t1-2', cfg).columnMapping?.weeks).toBeNull()
  expect(paste('科目\t星期\t上课周\t节次\n原理\t周三\t1-8\t1-2', cfg).columnMapping?.weeks).toBe(2)
})
it('B05 非本周课程连接同一组，未冲突的本周课程也不应标红', () => {
  const list = courses('E 周五 1-2节 1周\nF 周五 2-3节 1周\nG 周五 3-4节 2周\nH 周五 4-5节 1周')
  const [group] = slots(list, 5, 1, true)
  expect(group.courses).toHaveLength(4)
  expect(group.conflictIds).toEqual(new Set([list[0].id, list[1].id]))
  expect(slots(list, 5, 2, true)[0].conflictIds.size).toBe(0)
})
it('B07 正方字段分隔与同格多课分隔都可识别', async () => {
  const text =
    '线性代数◇星期二◇第1-2节◇1-16周◇理教101◇王明\n大学英语◇星期三◇第3-4节◇1-16周(单)◇主楼302◇李老师'
  expect(courses(text)).toMatchObject([
    {
      name: '线性代数',
      dayOfWeek: 2,
      startSection: 1,
      endSection: 2,
      location: '理教101',
      teacher: '王明',
    },
    {
      name: '大学英语',
      dayOfWeek: 3,
      startSection: 3,
      endSection: 4,
      location: '主楼302',
      teacher: '李老师',
    },
  ])
  const grid = await parseFile('网格.csv', readFileSync('examples/sample-grid.csv'), cfg)
  expect(grid.items.map(finish).map((c) => c.name)).toEqual([
    '高等数学',
    '线性代数',
    '大学英语',
    '物理实验',
  ])
  expect(courses('节次\t周二\n1-2\t线性代数◇1-16周◇理教101◇王明')).toMatchObject([
    { name: '线性代数', dayOfWeek: 2, teacher: '王明' },
  ])
})
