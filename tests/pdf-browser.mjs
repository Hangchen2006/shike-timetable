import assert from 'node:assert/strict'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

export async function checkPdf({
  p,
  root,
  click,
  report,
  shot,
  generate,
  active,
  fileInput,
  label,
  data,
  noOverflow,
}) {
  const ctx = p.context()
  const origin = new URL(p.url()).origin
  const outside = [],
    requests = [],
    workers = []
  ctx.on('request', (req) => {
    if (!req.url().startsWith(origin + '/') && /^https?:/.test(req.url()))
      outside.push(new URL(req.url()).origin)
  })
  p.on('worker', (w) => workers.push(w.url()))
  p.on('response', (res) => {
    const path = new URL(res.url()).pathname
    if (/pdfParser|pdf\.worker|\.bcmap$/.test(path))
      requests.push({ path, cached: res.fromServiceWorker(), status: res.status() })
  })
  const sample = join(root, 'examples', 'sample-timetable.pdf')
  const fixture = (name) => join('tests', 'fixtures', 'pdf', name + '.pdf')
  const signature = () => [
    createHash('sha256').update(readFileSync(sample)).digest('hex'),
    statSync(sample).mtimeMs,
  ]
  const before = signature()
  const input = p.locator('input[type=file]')
  const preview = async () => {
    await p.locator('.stats,[role=alert]').first().waitFor({ timeout: 15000 })
    if (await p.locator('[role=alert]').count())
      throw Error(await p.locator('[role=alert]').first().innerText())
    assert.match(await p.locator('.stats').innerText(), /待补全 0 条/)
    await noOverflow()
  }
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await ctx.setOffline(true)
  await p.reload()
  await click('从教务导入')
  await click('文件导入')
  assert.match(await input.getAttribute('accept'), /\.pdf,application\/pdf/)
  await shot('T21-文件导入')
  assert.equal(requests.length, 0)
  await input.setInputFiles(sample)
  await preview()
  assert.match(await p.locator('.stats').innerText(), /已识别 6 门.*冲突 0 处.*未识别 0 条/s)
  await shot('T21-断网校对')
  await generate('离线网格', 6)
  const courses = (await active()).courses
  assert.equal(courses[0].teacher, '周一帆')
  assert.deepEqual(courses[1].weeks, [2, 4, 6, 8, 10, 12, 14, 16])
  assert.deepEqual(courses.at(-1).weeks, [3, 5, 9])
  assert.deepEqual(signature(), before)
  assert(workers.includes(origin + '/pdf.worker.js'), JSON.stringify(workers))
  for (const re of [/pdfParser-/, /pdf\.worker\.js/, /UniGB-/, /Adobe-GB1-/])
    assert(
      requests.some((r) => re.test(r.path) && r.cached && r.status === 200),
      JSON.stringify(requests),
    )
  assert(await p.evaluate(async () => !!(await caches.match('/pdf.worker.js'))))
  assert.deepEqual(outside, [])
  await shot('T21-生成课表')
  report(
    'T24',
    '首次断网导入，SW 缓存命中 ' + requests.map((r) => r.path).join(' ') + '，同源 Worker 启动，外网请求 0',
  )
  await fileInput(fixture('rotated-90'))
  await preview()
  await generate('横向网格', 6)
  const fields = (rows) => rows.map(({ id, ...c }) => c)
  assert.deepEqual(fields((await active()).courses), fields(courses))
  report('T21', '样例及旋转 PDF 6 门字段一致，原件 SHA-256 和 mtimeMs 未变 ' + before.join(' '))
  const print = await ctx.newPage()
  await print.setContent(
    readFileSync(join(root, 'examples', 'sample-zhengfang.html'), 'utf8') +
      '<style>table {border-collapse:collapse;width:100%;table-layout:fixed} th,td{text-align:center;border:1px solid black;font:14px/1.5 sans-serif}</style>',
  )
  const printed = join(root, '浏览器打印的合并课表.pdf')
  await print.pdf({
    path: printed,
    landscape: true,
    format: 'A4',
    margin: { top: '20px', left: '20px', right: '20px' },
  })
  const wrapped = join(root, '相邻的折行课名.pdf')
  await print.setContent(`<style>table{border-collapse:collapse}th,td{border:1px solid black;padding:10px;font:14px/1.5 sans-serif;text-align:left}</style>
  <table><tr><th>星期</th><th>课程名称</th><th>节次</th><th>周次</th></tr>
  <tr><td>星期一</td><td>信号与<br>系统</td><td>1-2节</td><td>1-12周</td></tr>
  <tr><td>星期四</td><td>大学<br>数学<br>实验</td><td>3-4节</td><td>2-10周</td></tr></table>
  <p>请以教务系统为准</p>`)
  await print.pdf({ path: wrapped, format: 'A4' })
  await print.close()
  await fileInput(printed)
  await preview()
  await generate('打印合并格', 4)
  assert.deepEqual(
    (await active()).courses.map((c) => [c.name, c.dayOfWeek, c.startSection, c.endSection]),
    [
      ['高等数学', 1, 1, 2],
      ['线性代数', 1, 1, 2],
      ['大学英语', 2, 3, 4],
      ['物理实验', 4, 5, 6],
    ],
  )
  report('T21', '离线打印 sample-zhengfang.html 成 PDF，合并单元格中两门单双周课程均为周一 1–2 节')
  await fileInput(fixture('list'))
  await preview()
  await p.getByText('调整列映射').click()
  await label('教师').selectOption({ label: '导师' })
  await shot('T22-清单映射')
  await generate('两页清单', 2)
  assert.deepEqual(
    (await active()).courses.map((c) => c.teacher),
    ['周一帆', '王老师'],
  )
  await fileInput(fixture('paragraph'))
  await preview()
  await p.getByText('未识别内容（不会导入）').click()
  await p.getByText('请留意教务处通知').waitFor()
  await generate('段落', 2)
  report('T22', '两页清单调整教师列生成 2 门；段落 2 门，标题及通知 2 条未导入')
  // 新旧候选都跑完各项，即使预览为零也保留其余问题的复现记录。
  const failures = []
  const layouts = JSON.parse(readFileSync('tests/fixtures/pdf-layouts.json', 'utf8'))
  for (const { bug, files, expected } of layouts) {
    for (const name of files) {
      await fileInput(fixture(name))
      const status = p.locator('.stats,[role=alert]').first()
      await status.waitFor({ timeout: 15000 })
      const summary = (await status.innerText()).replace(/\s+/g, ' ')
      const rows = await p.locator('.review').allInnerTexts()
      if (name === files[0]) await shot(bug + '-' + name)
      const canGenerate = await p
        .getByRole('button', { name: '生成课程表', exact: true })
        .isEnabled({ timeout: 1000 })
        .catch(() => false)
      let actual = []
      if (canGenerate && rows.length === expected.length) {
        await generate(name, expected.length)
        actual = (await active()).courses.map((c) => [
          c.name,
          c.dayOfWeek,
          c.startSection,
          c.endSection,
          c.weeks,
          c.teacher,
          c.location,
        ])
      } else await click('取消')
      const ok =
        JSON.stringify(actual) === JSON.stringify(expected) &&
        summary.includes('未识别 0 条') &&
        summary.includes('待补全 0 条')
      if (!ok) failures.push(name)
      report(
        bug,
        (ok ? '通过 ' : '失败 ') +
          name +
          ' · ' +
          summary +
          ' · ' +
          (actual.length ? JSON.stringify(actual) : rows.join(' / ').replace(/\s+/g, ' ')),
      )
    }
  }
  assert.deepEqual(failures, [])
  await fileInput(wrapped)
  await preview()
  assert.match(await p.locator('.stats').innerText(), /未识别 1 条/)
  await p.getByText('未识别内容（不会导入）').click()
  await p.getByText('请以教务系统为准').waitFor()
  await generate('相邻折行', 2)
  assert.deepEqual(
    (await active()).courses.map((c) => [c.name, c.dayOfWeek, c.startSection, c.endSection]),
    [
      ['信号与系统', 1, 1, 2],
      ['大学数学实验', 4, 3, 4],
    ],
  )
  report('B12', '相邻课名分两行和三行，课名列在第二列，分别还原两门课，表外注记单列')
  const original = await data()
  await click('导入')
  await click('文件导入')
  const oversize = join(root, 'oversize.pdf')
  writeFileSync(oversize, Buffer.alloc(15 * 1024 * 1024 + 1))
  const file = (bytes, name = '课表.pdf') => ({
    name,
    mimeType: 'application/pdf',
    buffer: Buffer.from(bytes),
  })
  for (const [f, msg] of [
    [file(''), '为空'],
    [file('mock'), '损坏'],
    [file('%PDF-1.4 mock'), '损坏'],
    [fixture('locked'), '加密'],
    [fixture('scan'), '不含可选文字'],
    [fixture('over-limit'), '20 页'],
    [fixture('notice'), '未识别到课程'],
    [file('test', '无效.txt'), '不支持'],
    [oversize, '15 MB'],
  ]) {
    await input.setInputFiles(f, { timeout: 15000 })
    await p.getByRole('alert').filter({ hasText: msg }).waitFor()
    assert.deepEqual(await data(), original)
    assert(await input.isEnabled())
    if (msg === '不含可选文字') await shot('T23-扫描件提示')
  }
  await p.locator('.drop').evaluate(
    (el, b) => {
      const dt = new DataTransfer()
      dt.items.add(new File([new Uint8Array(b)], '课程表.pdf', { type: 'application/pdf' }))
      el.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }))
    },
    Array.from(readFileSync(sample)),
  )
  await preview()
  await generate('重试', 6)
  assert.deepEqual(outside, [])
  await p.reload()
  await p.locator('.schedule').waitFor()
  assert.equal((await active()).courses.length, 6)
  report(
    'T23',
    '空文件、伪造、损坏、加密、扫描、超页、非课表、TXT、超 15 MB 均拦截，原表不变；直接拖入正常 PDF 恢复，刷新后仍有 6 门',
  )
  await ctx.close()
}
