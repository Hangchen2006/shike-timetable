import { setTime } from './time-input.mjs'
import assert from 'node:assert/strict'
import { copyFileSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

async function downloadFile(p, click, output, button) {
  await click('导出')
  if (output.endsWith('.png')) await click('全部课程')
  const [event] = await Promise.all([p.waitForEvent('download', { timeout: 10000 }), click(button)])
  await event.saveAs(output)
  return readFileSync(output)
}

export async function checkStroked({
  p,
  click,
  report,
  shot,
  generate,
  active,
  fileInput,
  noOverflow,
  out,
  root,
}) {
  const ctx = p.context()
  const origin = new URL(p.url()).origin
  const errors = []
  const resources = new Set()
  p.on('requestfailed', (req) => errors.push(new URL(req.url()).pathname))
  ctx.on('request', (req) => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== origin) errors.push('外部请求')
  })
  p.on('response', (res) => {
    if (res.fromServiceWorker() && res.status() === 200 && /pdfParser-|pdf\.worker|\.bcmap$/.test(res.url()))
      resources.add(new URL(res.url()).pathname)
  })
  const fixture = (name) => {
    const file = 'stroked-' + name + '.pdf'
    const path = join(root, file)
    copyFileSync(join('tests/fixtures/pdf', file), path)
    return path
  }
  const fields = (t) =>
    t.courses.map((c) => [c.name, c.dayOfWeek, c.startSection, c.endSection, c.weeks, c.teacher, c.location])
  const path = fixture('2p-14sec')
  const signature = () => [
    createHash('sha256').update(readFileSync(path)).digest('hex'),
    statSync(path).mtimeMs,
  ]
  const before = signature()
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await ctx.setOffline(true)
  await p.reload()
  await click('从教务导入')
  await click('文件导入')
  assert.equal(resources.size, 0)
  await p.locator('input[type=file]').setInputFiles(path)
  await p.locator('.stats').waitFor({ timeout: 15000 })
  assert.match(await p.locator('.stats').innerText(), /已识别 20 门.*待补全 0 条.*冲突 0 处.*未识别 2 条/s)
  assert.equal(await p.locator('.review.bad').count(), 0)
  assert.equal(await p.getByText(/自动扩展为每日 14 节/).count(), 0)
  await p.getByText('未识别内容（不会导入）').click()
  assert.deepEqual(await p.locator('details p').allTextContents(), [
    '实践课程：模拟实践 1-3周',
    '其他课程：模拟讲座 4-6周',
  ])
  await noOverflow()
  await shot('T30-描边网格')
  await p.locator('.review').last().scrollIntoViewIfNeeded()
  await shot('T30-晚课与汇总')
  await generate('描边练习', 20)
  const saved = await active()
  assert.equal(saved.config.maxSections, 14)
  assert.deepEqual(fields(saved), JSON.parse(readFileSync('tests/fixtures/stroked.json', 'utf8')))
  await p.reload()
  const late = p.locator('.slot').filter({ hasText: '星图观测' })
  await late.waitFor()
  assert.equal(await late.evaluate((el) => el.style.gridRow), '13 / span 3')
  assert.deepEqual(await active(), saved)
  await shot('T30-断网重载', true)
  assert.deepEqual(signature(), before)
  for (const match of [/pdfParser-/, /pdf\.worker/, /UniGB-/, /Adobe-GB1-/])
    assert([...resources].some((r) => match.test(r)))
  report(
    'T30',
    '20 门逐字段一致，待补全及冲突 0，汇总 2 行，断网重载保留 14 节，SHA-256 和 mtimeMs 未变 ' +
      before.join(' '),
  )
  report('T32', '断网首导，命中缓存 ' + [...resources].join(' '))
  const download = (file, button) => downloadFile(p, click, join(out, 'T30-' + file), button)
  const json = JSON.parse(await download('描边.json', '导出同步包（.json）'))
  assert.deepEqual(json.timetables, [saved])
  const ics = (await download('描边.ics', '导出日历（.ics）')).toString('utf8')
  const events = ics.split('BEGIN:VEVENT').slice(1)
  assert.equal(
    events.length,
    saved.courses.reduce((sum, c) => sum + c.weeks.length, 0),
  )
  for (const course of saved.courses) {
    const entries = events.filter((e) => e.includes('SUMMARY:' + course.name))
    assert.equal(entries.length, course.weeks.length)
    if (course.startSection === 12) {
      for (const e of entries) {
        assert.match(e, /DTSTART:\d{8}T181000/)
        assert.match(e, /DTEND:\d{8}T204500/)
      }
    }
  }
  const png = await download('描边.png', '保存高清图片（PNG）')
  const meta = await sharp(png).metadata()
  assert(meta.width === 2880 && meta.height >= 2912)
  await sharp(png).resize(950).png().toFile(join(out, 'T30-导出预览.png'))
  report(
    'T32',
    'JSON 完整一致，ICS ' + events.length + ' 项含 4 门晚课，PNG ' + meta.width + '×' + meta.height,
  )
  for (const name of ['filled-bg', 'batched-grid', 'rotated-90']) {
    await fileInput(fixture(name))
    await p.locator('.stats').waitFor()
    assert.match(await p.locator('.stats').innerText(), /已识别 2 门.*待补全 0 条.*冲突 0 处.*未识别 0 条/s)
    await shot('T31-' + name)
    await generate(name, 2)
    const actual = fields(await active())
    assert.deepEqual(actual, [
      ['模型设计', 1, 1, 3, [2, 3, 4], '示例甲', '模拟室甲'],
      ['装帧实验', 3, 2, 3, [1, 3, 5], '示例乙', '模拟室乙'],
    ])
    report('T31', name + ' 待补全 0，' + JSON.stringify(actual))
  }
  assert.deepEqual(errors, [])
  await ctx.close()
}

export async function checkContinuation({
  p,
  click,
  report,
  shot,
  generate,
  active,
  fileInput,
  label,
  data,
  noOverflow,
  pasteText,
  out,
}) {
  const ctx = p.context()
  const origin = new URL(p.url()).origin
  const outside = []
  const failures = []
  p.on('requestfailed', (req) => failures.push(new URL(req.url()).pathname))
  const resources = []
  ctx.on('request', (req) => {
    if (/^https?:/.test(req.url()) && new URL(req.url()).origin !== origin) outside.push(req.url())
  })
  p.on('response', (res) => {
    if (/pdfParser-|pdf\.worker|\.bcmap$/.test(res.url()) && res.fromServiceWorker() && res.status() === 200)
      resources.push(new URL(res.url()).pathname)
  })
  const path = join('tests', 'fixtures', 'pdf', 'continuation.pdf')
  const fingerprint = () => [
    createHash('sha256').update(readFileSync(path)).digest('hex'),
    statSync(path).mtimeMs,
  ]
  const before = fingerprint()
  const expected = JSON.parse(readFileSync('tests/fixtures/continuation.json', 'utf8'))
  const preview = async () => {
    await p.locator('.stats').waitFor({ timeout: 15000 })
    assert.match(await p.locator('.stats').innerText(), /已识别 8 门.*待补全 0 条.*冲突 4 处.*未识别 2 条/s)
    assert.match(await p.getByRole('alert').innerText(), /自动扩展为每日 14 节/)
    assert.equal(await p.locator('.review.bad').count(), 0)
    assert.equal(await p.locator('.review em').count(), 5)
    await noOverflow()
  }
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await ctx.setOffline(true)
  await p.reload()
  await click('加载示例课表')
  await p.locator('.schedule').waitFor()
  assert.equal((await active()).config.maxSections, 14)
  await click('设置')
  await p.getByRole('button',{name:/高校通用 · 冬季/}).click()
  await click('保存设置')
  const original = await data()
  assert.equal((await active()).config.maxSections, 12)
  assert.deepEqual(resources, [])
  await fileInput(path)
  await preview()
  await p.getByText('未识别内容（不会导入）').click()
  assert.deepEqual(await p.locator('details p').allTextContents(), [
    '实践课程：合成实践 1-17周',
    '其他课程：合成讲座 1-17周',
  ])
  await shot('T26-跨页与汇总')
  await click('编辑星图观测')
  assert.equal(await label('结束节次').inputValue(), '14')
  await label('结束节次').selectOption('13')
  await label('结束节次').selectOption('14')
  await shot('T27-校对晚课')
  await click('保存课程')
  await click('移除Software Engineering')
  await click('移除星图观测')
  assert.equal(await p.getByRole('alert').count(), 0)
  await click('取消')
  assert.deepEqual(await data(), original)
  await fileInput(path)
  await preview()
  await generate('跨页练习', 8)
  const saved = await active()
  assert.deepEqual(
    saved.courses.map((c) => [
      c.name,
      c.dayOfWeek,
      c.startSection,
      c.endSection,
      c.weeks,
      c.teacher,
      c.location,
    ]),
    expected,
  )
  assert.equal(saved.config.maxSections, 14)
  assert.equal(saved.config.sectionTimes.length, 14)
  assert.equal(saved.config.sectionTimes.at(-1).endTime, '23:10')
  assert.deepEqual((await data()).timetables[0], original.timetables[0])
  await p.reload()
  const late = p.locator('.slot').filter({ hasText: '星图观测' })
  await late.waitFor()
  assert.equal(await late.evaluate((el) => el.style.gridRow), '13 / span 3')
  assert.deepEqual(await active(), saved)
  await shot('T28-断网刷新', true)
  await click('下一周')
  await p.locator('.slot').filter({ hasText: 'Software Engineering' }).waitFor()
  await noOverflow()
  const download = (button, file) => downloadFile(p, click, join(out, 'T27-' + file), button)
  const json = JSON.parse(await download('导出同步包（.json）', '跨页.json'))
  assert.deepEqual(json.timetables, [saved])
  const ics = (await download('导出日历（.ics）', '跨页.ics')).toString('utf8')
  const events = ics.split('BEGIN:VEVENT').slice(1)
  assert.equal(
    events.length,
    saved.courses.reduce((n, c) => n + c.weeks.length, 0),
  )
  for (const c of saved.courses.slice(-2)) {
    const rows = events.filter((e) => e.includes('SUMMARY:' + c.name))
    assert.equal(rows.length, c.weeks.length)
    for (const e of rows) {
      assert.match(e, /DTSTART:\d{8}T205500/)
      assert.match(e, /DTEND:\d{8}T231000/)
    }
  }
  const png = await download('保存高清图片（PNG）', '跨页.png')
  const meta = await sharp(png).metadata()
  assert(meta.width === 2880 && meta.height >= 2912)
  await sharp(png).resize(950).png().toFile(join(out, 'T27-导出预览.png'))
  assert.deepEqual(fingerprint(), before)
  for (const match of [/pdfParser-/, /pdf\.worker/, /UniGB-/, /Adobe-GB1-/])
    assert(resources.some((r) => match.test(r)))
  report(
    'T26',
    '8 门逐字段匹配，4 对冲突，汇总 2 行，待补全 0，原件 SHA-256 与 mtimeMs 不变 ' + before.join(' '),
  )
  report('T28', 'SW 断网首导，生成与断网刷新一致，晚课跨 3 节，缓存命中 ' + [...new Set(resources)].join(' '))
  report(
    'T27',
    '取消未写入，独立新建保留原表，PNG ' +
      meta.width +
      '×' +
      meta.height +
      '，JSON 一致，ICS ' +
      events.length +
      ' 项，9 项晚课时间匹配',
  )
  await pasteText('越界练习 周五 第17-18节 1-3周')
  await p.locator('.review.bad').waitFor()
  assert.match(await p.locator('.review.bad').innerText(), /最多 16 节/)
  assert(await p.getByRole('button', { name: '生成课程表' }).isDisabled())
  await shot('T27-越界拦截')
  await click('取消')
  assert.deepEqual(await active(), saved)
  await p.locator('button.name').click()
  await p.locator('.table-entry button').filter({ hasText: original.timetables[0].name }).click()
  await click('设置')
  await p.locator('.bell-summary').click()
  await setTime(p,'第12节上课','21:20')
  await setTime(p,'第12节下课','22:05')
  await click('保存设置')
  const customized = await active()
  await pasteText('自定义晚课 周一 第12-14节 1-3周')
  await p.locator('.stats').waitFor()
  assert.match(await p.getByRole('alert').innerText(), /自动扩展为每日 14 节/)
  await click('覆盖当前课表')
  await click('生成课程表')
  await click('取消', p.getByRole('alertdialog'))
  assert.deepEqual(await active(), customized)
  await click('生成课程表')
  await click('确认覆盖')
  await p.locator('dialog').waitFor({ state: 'hidden' })
  const times = (await active()).config.sectionTimes
  assert.equal(times.length, 14)
  assert.deepEqual(times.slice(0, 12), customized.config.sectionTimes)
  assert(times.every((t, i) => t.startTime < t.endTime && (!i || times[i - 1].endTime <= t.startTime)))
  assert.deepEqual(outside, [])
  assert.deepEqual(failures, [])
  report(
    'T27',
    '17–18 节拦截，取消覆盖无变化，确认后末三节 ' + JSON.stringify(times.slice(-3)) + '，外网请求 0',
  )
  await ctx.close()
}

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
  // 固定换行位置，避免字体、打印边距变化让窄列回归失去覆盖。
  const narrow = join(root, '斜杠空备注与数字折行.pdf')
  await print.setContent(`<style>table{border-collapse:collapse}th,td{border:1px solid black;padding:8px;font:13px/1.4 sans-serif}td{white-space:nowrap}</style>
    <table><tr><th>节次</th><th>星期三</th><th>星期五</th></tr>
    <tr><td>1-2</td><td>竞赛甲(1-2节)1-8周(单)/教室:机房101<br>/教师:示例甲/选课备<br>注：<br>竞赛乙(1-2节)2-8周(双)/教室:机房102<br>/教师:示例乙/选课备注:</td><td></td></tr>
    <tr><td>7-8</td><td></td><td>强化学习导论 (7-8节)1-10周,12-1<br>3周/场地:教7-50<br>2/教师:示例丙</td></tr>
    </table>`)
  await print.pdf({ path: narrow, format: 'A4' })
  const slashTitles = join(root, '同格斜杠课名.pdf')
  await print.setContent(`<style>table{border-collapse:collapse}th,td{border:1px solid black;padding:8px;font:13px/1.4 sans-serif;white-space:nowrap}</style>
    <table><tr><th>节次</th><th>星期一</th><th>星期二</th></tr>
    <tr><td>1-2</td><td>C/C++程序设计(1-2节)1-16周<br>/场地:机房101/教师:示例甲</td>
    <td>数据结构(1-2节)1-8周/场地:教101<br>/教师:示例乙/学分:3/课程总学时:48<br>
    C/C++进阶实验(1-2节)9-16周<br>/场地:机房102/教师:示例丙/学分:2</td></tr></table>`)
  await print.pdf({ path: slashTitles, format: 'A4' })
  await print.close()
  await fileInput(narrow)
  await preview()
  await shot('B13-B14-断网校对')
  await generate('斜杠与数字', 3)
  const repaired = (await active()).courses
  assert.deepEqual(
    repaired.map((c) => [c.name, c.dayOfWeek, c.location, c.teacher, c.weeks]),
    [
      ['竞赛甲', 3, '机房101', '示例甲', [1, 3, 5, 7]],
      ['竞赛乙', 3, '机房102', '示例乙', [2, 4, 6, 8]],
      ['强化学习导论', 5, '教7-502', '示例丙', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13]],
    ],
  )
  report('B13', '折行数字恢复为教7-502，周次 1–10、12–13，共 12 周')
  report('B14', '空备注后保留竞赛甲、竞赛乙两门，单双周、教师、教室逐项匹配')
  await fileInput(slashTitles)
  await preview()
  await shot('B15-同格斜杠课名')
  await generate('同格斜杠课名', 3)
  assert.deepEqual(
    (await active()).courses.map((c) => [c.name, c.dayOfWeek, c.location, c.teacher, c.weeks]),
    [
      ['C/C++程序设计', 1, '机房101', '示例甲', Array.from({ length: 16 }, (_, i) => i + 1)],
      ['数据结构', 2, '教101', '示例乙', [1, 2, 3, 4, 5, 6, 7, 8]],
      ['C/C++进阶实验', 2, '机房102', '示例丙', [9, 10, 11, 12, 13, 14, 15, 16]],
    ],
  )
  report('B15', '单独和同格第二门含斜杠的课名完整保留，3 门课程字段匹配')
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
