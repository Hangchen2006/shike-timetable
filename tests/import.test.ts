import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import * as xlsx from 'xlsx'
import iconv from 'iconv-lite'
import { config } from '../src/core/sampleData'
import { parseFile, paste, remap } from '../src/core/parsers'
import { csv } from '../src/core/parsers/csvParser'
import { finish } from '../src/core/draft'

const cfg = config()
const file = (name: string) => readFileSync('examples/sample-' + name)
it.each(['zhengfang.html', 'zhengfang.xls', 'grid.csv', 'list.csv'])('示例课表 %s', async (name) => {
  const r = await parseFile(name, file(name.replace('xls', 'html')), cfg)
  expect(r.items.map((i) => i.issues)).toEqual([[], [], [], []])
  const list = r.items.map(finish)
  expect(list[0]).toMatchObject({
    name: '高等数学',
    dayOfWeek: 1,
    startSection: 1,
    endSection: 2,
    teacher: '陈老师',
    weeks: [1, 3, 5, 7, 9, 11, 13, 15],
  })
  expect(list[0].location).toContain('A301')
  expect(list[1]).toMatchObject({ name: '线性代数', endSection: 2, location: 'B202' })
  expect(list[2]).toMatchObject({ name: '大学英语', dayOfWeek: 2, startSection: 3, endSection: 4 })
  expect(list[3]).toMatchObject({ name: '物理实验', dayOfWeek: 4, weeks: [3, 5, 9] })
})
it('剪贴板 HTML 优先，合并列与多行分隔', () => {
  const r = paste(
    '无效',
    cfg,
    '<table><tr><td>节次<td>Mon<td>Tue<tr><td>一二节<td colspan="2">写作<br>双周<br><br>绘画<br>单周</table>',
  )
  expect(r.items.map((i) => i.course.dayOfWeek)).toEqual([1, 1, 2, 2])
  expect(r.items[0].course).toMatchObject({ name: '写作', startSection: 1, endSection: 2 })
})
it('纯文本混合好坏行、制表符与空输入', () => {
  const r = paste(
    '英语 周一 第1-2节 1-8周(单),10-16周 教师：王老师 地点：文科楼 205\n化学 周二 0-99周\n其他',
    cfg,
  )
  expect(r.items[0].course).toMatchObject({
    name: '英语',
    location: '文科楼 205',
    teacher: '王老师',
    weeks: [1, 3, 5, 7, 10, 11, 12, 13, 14, 15, 16],
  })
  expect(r.items[1].issues).toHaveLength(2)
  expect(r.unparsedLines).toEqual(['其他'])
  expect(paste('课程\t星期\t开始节次\t结束节次\t周次\n测试\t周三\t1\t2\t4', cfg).items[0].issues).toEqual(
    [],
  )
  expect(() => paste('', cfg)).toThrow()
})
it('GBK 与手动映射，保留 CSV 转义', async () => {
  const data = iconv.encode(
    '科目,上课星期,上课节次,起止周,上课地点,导师\n数学,周五,3-4,1-8,A101,林老师',
    'gbk',
  )
  const r = await parseFile('样例.csv', data, cfg)
  const out = remap(r, { ...r.columnMapping, teacher: 5 }, cfg)
  expect(out.items.map(finish)[0]).toMatchObject({ name: '数学', dayOfWeek: 5, teacher: '林老师' })
  expect(csv('"a""b","c,d"\n"e\nf",g')).toEqual([
    ['a"b', 'c,d'],
    ['e\nf', 'g'],
  ])
})
it.each(['xlsx', 'xls'] as const)('二进制工作簿 %s', async (bookType) => {
  const book = xlsx.utils.book_new()
  const sheet = xlsx.utils.aoa_to_sheet([
    ['节次', '周一', '周二'],
    [1, '写作 1-2周', ''],
    [2, '', ''],
  ])
  sheet['!merges'] = [xlsx.utils.decode_range('B2:B3')]
  xlsx.utils.book_append_sheet(book, sheet)
  const bytes = xlsx.write(book, { type: 'buffer', bookType })
  const r = await parseFile('课表.' + bookType, bytes, cfg)
  expect(r.items.map(finish)[0]).toMatchObject({ name: '写作', endSection: 2 })
})
it('空文件及不支持格式', async () => {
  await expect(parseFile('空文件.csv', new Uint8Array(), cfg)).rejects.toThrow('空')
  await expect(parseFile('课表.pdf', file('grid.csv'), cfg)).rejects.toThrow('不支持')
})
