import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { parseFile, remap } from '../src/core/parsers'
import { section } from '../src/core/parsers/normalize'
import { config } from '../src/core/sampleData'
import { finish } from '../src/core/draft'
import { conflicts } from '../src/core/conflicts'

const cfg = config()
const read = (name: string) =>
  new Uint8Array(
    readFileSync(name === 'sample' ? 'examples/sample-timetable.pdf' : 'tests/fixtures/pdf/' + name + '.pdf'),
  )
const parse = (name: string) => parseFile('教务 课表.PDF', read(name), cfg)

it.each(['2p-14sec', 'filled-bg', 'batched-grid', 'rotated-90'])(
  'T30/T31 闭合描边、批量网格及背景隔离 %s',
  async (variant) => {
    const name = 'stroked-' + variant
    const bytes = read(name)
    const r = await parseFile('合成 课表.PDF', bytes, cfg)
    expect(bytes).toEqual(read(name))
    expect(r.detectedFormat).toBe('grid')
    expect(r.items.flatMap((item) => item.issues)).toEqual([])
    const courses = r.items.map(finish)
    expect(conflicts(courses).pairs).toBe(0)
    const fields = courses.map((c) => [
      c.name,
      c.dayOfWeek,
      c.startSection,
      c.endSection,
      c.weeks,
      c.teacher,
      c.location,
    ])
    if (variant === '2p-14sec') {
      expect(r.requiredMaxSections).toBeUndefined()
      expect(r.unparsedLines).toEqual(['实践课程：模拟实践 1-3周', '其他课程：模拟讲座 4-6周'])
      expect(fields).toEqual(JSON.parse(readFileSync('tests/fixtures/stroked.json', 'utf8')))
    } else {
      // 文本不含节次，跨度只能由各列边框缺口推断。
      expect(r.unparsedLines).toEqual([])
      expect(fields).toEqual([
        ['模型设计', 1, 1, 3, [2, 3, 4], '示例甲', '模拟室甲'],
        ['装帧实验', 3, 2, 3, [1, 3, 5], '示例乙', '模拟室乙'],
      ])
    }
  },
)

it.each(['continuation', 'continuation-no-vertical'])(
  'T26 跨页空表头、同格多课与表外汇总 %s',
  async (name) => {
    const r = await parse(name)
    expect(r.detectedFormat).toBe('grid')
    expect(r.unparsedLines).toEqual(['实践课程：合成实践 1-17周', '其他课程：合成讲座 1-17周'])
    expect(r.items.flatMap((i) => i.issues)).toEqual([])
    expect(r.requiredMaxSections).toBeUndefined()
    expect(r.warnings).toHaveLength(0)
    const list = r.items.map(finish)
    expect(conflicts(list).pairs).toBe(4)
    expect(
      list.map((c) => [c.name, c.dayOfWeek, c.startSection, c.endSection, c.weeks, c.teacher, c.location]),
    ).toEqual(JSON.parse(readFileSync('tests/fixtures/continuation.json', 'utf8')))
  },
)

it.each(['sample', 'rotated-90', 'rotated-270'])('T21 中文网格、单双周与旋转页 %s', async (name) => {
  const bytes = read(name)
  const r = await parseFile('新学期.PDF', bytes, cfg)
  expect(bytes).toEqual(read(name))
  expect(r.sourceType).toBe('file-pdf')
  expect(r.detectedFormat).toBe('grid')
  expect(r.items.flatMap((i) => i.issues)).toEqual([])
  expect(
    r.items.map(({ course: c }) => [
      c.name,
      c.dayOfWeek,
      c.startSection,
      c.endSection,
      c.weeks,
      c.teacher,
      c.location,
    ]),
  ).toEqual([
    ['高等数学', 1, 1, 2, [1, 3, 5, 7, 9, 11, 13, 15], '周一帆', 'A301'],
    ['线性代数', 1, 1, 2, [2, 4, 6, 8, 10, 12, 14, 16], '李老师', 'B202'],
    ['大学英语', 2, 3, 4, Array.from({ length: 16 }, (_, i) => i + 1), '王老师', '文科楼205'],
    ['艺术欣赏', 5, 3, 4, [4, 6, 8, 10], '吴老师', '艺术楼105'],
    ['数据结构', 3, 5, 6, Array.from({ length: 12 }, (_, i) => i + 1), '林老师', '机房302'],
    ['物理实验', 4, 5, 6, [3, 5, 9], '徐老师', '实验楼401'],
  ])
})
it('T22 两页重复表头去重，保留列映射', async () => {
  const r = await parse('list')
  expect(r.detectedFormat).toBe('list')
  expect(r.listRows).toHaveLength(2)
  expect(r.items.flatMap((i) => i.issues)).toEqual([])
  expect(r.columnMapping).toMatchObject({ day: 1, weeks: 3, teacher: null })
  const mapped = remap(r, { ...r.columnMapping, teacher: 5 }, cfg)
  expect(mapped.items.map((i) => [i.course.name, i.course.teacher, i.course.dayOfWeek])).toEqual([
    ['概率论', '周一帆', 2],
    ['大学英语', '王老师', 5],
  ])
})
it('T22 纯段落解析保留未识别行', async () => {
  const r = await parse('paragraph')
  expect(r.detectedFormat).toBe('blocks')
  expect(r.items.flatMap((i) => i.issues)).toEqual([])
  expect(r.items.map((i) => i.course.name)).toEqual(['大学英语', '音乐赏析'])
  expect(r.unparsedLines).toEqual(['示例学校课程表', '请留意教务处通知'])
})
it.each([
  ['locked', '加密'],
  ['scan', '不含可选文字'],
  ['over-limit', '20 页'],
])('T23 异常 PDF %s', async (name, msg) => {
  await expect(parse(name)).rejects.toThrow(msg)
})
it('T23 空白、损坏、超限与立即重试', async () => {
  const run = (data: Uint8Array) => parseFile('课程.pdf', data, cfg)
  await expect(run(new Uint8Array())).rejects.toThrow('为空')
  await expect(run(new Uint8Array(15 * 1024 * 1024 + 1))).rejects.toThrow('15 MB')
  for (const mock of ['无效', '%PDF-1.4 mock'])
    await expect(run(new TextEncoder().encode(mock))).rejects.toThrow('损坏')
  expect((await run(read('sample'))).items).toHaveLength(6)
})

it('T21 多页网格、分离字形、合并节次以及显式跨节', async () => {
  const r = await parse('merged')
  expect(r.items.flatMap((i) => i.issues)).toEqual([])
  expect(
    r.items.map(({ course: c }) => [c.name, c.dayOfWeek, c.startSection, c.endSection, c.teacher]),
  ).toEqual([
    ['离散数学', 1, 1, 2, '林老师'],
    ['写作', 5, 3, 4, ''],
    ['程序设计', 2, 1, 2, '周一帆'],
  ])
})
it('T23 有文字但不是课表', async () => {
  await expect(parse('notice')).rejects.toThrow('未识别到课程')
})

it('B11 识别附带作息的节次，拒绝纯钟点、无效作息和跳节', () => {
  for (const value of [
    '1-2节 08:00-09:40',
    '第1–2节（８：００～９：４０）',
    '1,2节08:00 至 09:40',
    '1-2 08:00-09:40',
  ]) {
    expect(section(value)).toEqual({ startSection: 1, endSection: 2 })
  }
  for (const value of [
    '08:00-09:40',
    '1-2节 09:60-10:30',
    '1-2节 08:00-24:10',
    '1,3节 08:00-10:30',
    '1-2节 08:00',
  ]) {
    expect(section(value)).toEqual({})
  }
})

// 与浏览器端共用合成课表的逐字段预期，避免仅以门数判定节次正确。
const layouts: { bug: string; files: string[]; expected: unknown[][] }[] = JSON.parse(
  readFileSync('tests/fixtures/pdf-layouts.json', 'utf8'),
)
for (const { bug, files, expected } of layouts) {
  it.each(files)(bug + ' PDF 表格还原 %s', async (name) => {
    const r = await parse(name)
    expect(r.detectedFormat).toBe(bug === 'B12' ? 'list' : 'grid')
    expect(r.unparsedLines).toEqual([])
    expect(r.items.flatMap((i) => i.issues)).toEqual([])
    expect(
      r.items.map(({ course: c }) => [
        c.name,
        c.dayOfWeek,
        c.startSection,
        c.endSection,
        c.weeks,
        c.teacher,
        c.location,
      ]),
    ).toEqual(expected)
    if (r.listHeaders) {
      expect(remap(r, r.columnMapping!, cfg).items.map((i) => i.course.name)).toEqual(
        expected.map((row) => row[0]),
      )
    }
  })
}
