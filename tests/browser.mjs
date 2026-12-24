import { setTime } from './time-input.mjs'
import { selectWeek } from './week-input.mjs'
import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import {
  mkdtempSync,
  copyFileSync,
  cpSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
  statSync,
  readdirSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, basename } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import iconv from 'iconv-lite'
import * as xlsx from 'xlsx'
import { checkFixes } from './bugs.mjs'
import { checkContinuation, checkPdf, checkStroked } from './pdf-browser.mjs'
import { checkMobile } from './mobile.mjs'

const latest = readdirSync('candidate')
  .filter((n) => /^v\d+\.\d+\.\d+(-[a-z]+)?(-\d+)?$/.test(n))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  .at(-1)
const dir = process.argv[2] || 'candidate/' + latest
const root = mkdtempSync(join(tmpdir(), '拾课 课程表 (测试) '))
cpSync(dir, root, { recursive: true })
mkdirSync('工作流/验证记录', { recursive: true })
const out = mkdtempSync('工作流/验证记录/' + basename(dir) + '-' + (process.env.CHANNEL || 'chrome') + '-')
console.log('证据目录', out)
const log = []
function report(test, value) {
  log.push(test + '  ' + value)
  console.log(log.at(-1))
  writeFileSync(out + '/结果.txt', log.join('\n') + '\n')
}
const occupied = createServer()
occupied.listen(0, '0.0.0.0')
await once(occupied, 'listening')
const port = occupied.address().port
const proc = spawn('cmd.exe', ['/d', '/c', '启动课程表.bat'], {
  cwd: root,
  windowsHide: true,
  env: { ...process.env, SHIKE_NO_OPEN: '1', PORT: String(port) },
})
let browser
try {
  let stdout = ''
  const url = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('启动超时')), 10000)
    proc.stdout.on('data', (b) => {
      stdout += b.toString()
      const address = stdout.match(/http:\/\/localhost:\d+\//)
      if (address) {
        clearTimeout(timeout)
        resolve(address[0])
      }
    })
    proc.once('exit', () => reject(Error('启动器退出')))
  })
  assert.notEqual(+new URL(url).port, port)
  const network = await (await fetch(url + 'api/network-info')).json()
  const lan = network.urls[0]
  if (lan) {
    assert.equal((await fetch(lan)).status, 200)
    assert(stdout.includes(lan))
  }
  assert.equal((await fetch(url + 'schedule')).status, 200)
  const manifest = await (await fetch(url + 'manifest.webmanifest')).json()
  assert.equal(manifest.display, 'standalone')
  for (const icon of manifest.icons) {
    const bytes = await (await fetch(url + icon.src.slice(1))).arrayBuffer()
    const meta = await sharp(Buffer.from(bytes)).metadata()
    assert.equal(meta.width + 'x' + meta.height, icon.sizes)
  }
  browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome', headless: true })
  report(
    '环境',
    basename(dir) +
      ' · ' +
      process.platform +
      ' · Node ' +
      process.version +
      ' · ' +
      (process.env.CHANNEL || 'chrome') +
      ' ' +
      browser.version() +
      ' · ' +
      new Date().toISOString(),
  )
  const errors = []
  const key = 'timetable_studio_v1'
  const setup = async (width, height, mobile = false, init) => {
    const ctx = await browser.newContext({
      viewport: { width, height },
      hasTouch: mobile,
      isMobile: mobile,
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
    })
    const page = await ctx.newPage()
    if (init) await init(page)
    page.setDefaultTimeout(4500)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('dialog', async (d) => {
      errors.push('意外的浏览器弹窗 ' + d.type())
      await d.dismiss()
    })
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text() + ' ' + m.location().url)
    })
    const r = await page.goto(url)
    assert.equal(r.status(), 200)
    return page
  }
  let p = await setup(1440, 900)
  const button = (name, scope = p) => scope.getByRole('button', { name, exact: true })
  const click = (name, scope = p) => button(name, scope).click()
  const label = (text) =>
    p.getByLabel(text, { exact: true }).or(p.getByRole('combobox', { name: text, exact: true }))
  const dialog = () => p.locator('dialog')
  const close = () => click('关闭')
  const shot = async (name, fullPage = false) => {
    await p.waitForTimeout(180)
    await p.screenshot({ path: out + '/' + name + '.png', fullPage, animations: 'disabled' })
  }
  const data = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), key)
  const active = async () => {
    const d = await data()
    return d.timetables.find((t) => t.id === d.activeTimetableId)
  }
  const noOverflow = async () => {
    const problems = await p.evaluate(() => {
      const elems = [
        document.documentElement,
        ...document.querySelectorAll(
          'dialog,.slot,.course,.day-card,.tabs,footer,.shell,.week-tools,.view-options,nav,button:not(.name)',
        ),
      ]
      return elems
        .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
        .map((e) => e.tagName + '.' + e.className + ': ' + e.scrollWidth + '/' + e.clientWidth)
    })
    assert.deepEqual(problems, [])
  }
  const openNav = async (name) => {
    const width = p.viewportSize().width
    if (width >= 768 && width < 1024) await click('更多操作')
    await click(name)
    await dialog().waitFor()
  }
  const loadSample = async () => {
    await click('加载示例课表')
    await p.locator('.schedule').waitFor()
  }
  const tap = async (name) =>
    /^周[一二三四五六日]$/.test(name)
      ? p.locator('.date-strip button').filter({ hasText: name }).tap()
      : button(name).tap()
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  const refresh = await p.reload()
  assert.equal(refresh.status(), 200)
  assert(await p.evaluate(() => !!navigator.serviceWorker.controller))
  await p.context().setOffline(true)
  await p.reload()
  await button('从教务导入').waitFor()
  await p.context().setOffline(false)
  report(
    'T13',
    '中文空格路径下 BAT 启动，端口占用自动切换，根路径/刷新/子路径 200，LAN ' +
      (lan ? '本机 IPv4 200' : '无地址') +
      '，manifest 及 192/512 图标有效，SW 受控且断网刷新成功',
  )
  for (const s of ['从教务导入', '加载示例课表', '手动新建课程']) assert(await button(s).isVisible())
  await shot('T01-首次进入')
  await loadSample()
  assert.equal((await active()).courses.length, 14)
  await p.getByRole('status').waitFor()
  report('T01', '空状态 3 个入口，示例课表 14 门，提示可见')
  const main = p
  for (const [w, h] of process.env.QUICK
    ? []
    : [
        [1440, 900],
        [1180, 820],
        [820, 1180],
        [390, 844],
        [360, 740],
      ]) {
    if (w !== 1440) {
      p = await setup(w, h, true)
      await loadSample()
    }
    await p.getByRole('status').click()
    if (w < 768) {
      await tap('周一')
      await p.locator('.day-card').first().waitFor()
      await noOverflow()
      await shot('T07-' + w + '-日')
      await tap('周日')
      await p.getByText('当天没有安排课程').waitFor()
      await tap('新建课程')
      assert.equal(await label('星期').inputValue(), '7')
      await close()
      await tap('周视图')
    }
    await noOverflow()
    await shot('T07-' + w + '-周')
    const first = p.locator('.slot').first()
    if (w === 1440) await first.click()
    else await first.tap()
    await p.getByText('课程详情', { exact: true }).waitFor()
    await noOverflow()
    await shot('T07-' + w + '-详情')
    await click('编辑')
    await noOverflow()
    await close()
    for (const name of ['导入', '设置']) {
      await openNav(name)
      await noOverflow()
      await shot('T07-' + w + '-' + name)
      await close()
    }
    report(
      'T07',
      w +
        'x' +
        h +
        ' 周表、详情、编辑、导入、设置未检测到横向溢出' +
        (w < 768 ? '，触控切换日/周和空课通过' : ''),
    )
    if (p !== main) await p.context().close()
  }
  p = main
  const pasteText = async (text, html = '') => {
    await openNav('导入')
    if (html)
      await p.locator('textarea').evaluate(
        (el, [plain, html]) => {
          const clip = new DataTransfer()
          clip.setData('text/plain', plain)
          clip.setData('text/html', html)
          el.dispatchEvent(
            new ClipboardEvent('paste', { clipboardData: clip, bubbles: true, cancelable: true }),
          )
        },
        [text, html],
      )
    else await p.locator('textarea').fill(text)
    await click('开始解析')
  }
  const fileInput = async (path, mode = '文件导入') => {
    await openNav('导入')
    await click(mode)
    await p.locator('input[type=file]').setInputFiles(path)
  }
  const generate = async (name, n) => {
    await dialog().locator('.stats').waitFor()
    assert.equal(await p.locator('.review').count(), n)
    await label('课表名称').fill(name)
    await click('生成课程表')
    await dialog().waitFor({ state: 'hidden' })
    assert.equal((await active()).courses.length, n)
    assert.equal((await active()).name, name)
  }
  p = await setup(1440, 900)
  await checkStroked({ p, click, report, shot, generate, active, fileInput, noOverflow, out, root })
  p = await setup(1440, 900)
  await checkContinuation({p,click,report,shot,generate,active,fileInput,label,data,noOverflow,pasteText,out})
  p = await setup(1440, 900)
  await checkPdf({p,root,click,report,shot,generate,active,fileInput,label,data,noOverflow})
  p = await setup(1440, 900)
  await checkFixes({
    p,
    report,
    pasteText,
    fileInput,
    click,
    close,
    shot,
    label,
    active,
    generate,
    noOverflow,
  })
  await p.context().close()
  p = main
  const htmlPath = join(root, 'examples', 'sample-zhengfang.html')
  const html = readFileSync(htmlPath, 'utf8')
  const raw = [
    'A 英语 周一 第1-2节 1-15周(单) 教师:王老师 教室:A101',
    'B 写作 周一 第1-2节 2-16周(双) 教师:李老师 教室:B101',
    'C 美术 周三 第3-4节 1-16周 教师:周老师 教室:美术楼',
    'D 设计 周三 第3-4节 1,3,5周 教师:刘老师 教室:美术楼',
  ].join('\n')
  await pasteText('剪贴板纯文本回退', html)
  await generate('富文本', 4)
  assert.deepEqual(
    (await active()).courses.map((c) => c.dayOfWeek),
    [1, 1, 2, 4],
  )
  await pasteText(raw)
  await p.locator('.stats').waitFor()
  await shot('T02-校对')
  await generate('文本课表', 4)
  const list = (await active()).courses
  assert.deepEqual(
    list.map((c) => c.name),
    ['A 英语', 'B 写作', 'C 美术', 'D 设计'],
  )
  assert.deepEqual(list[3].weeks, [1, 3, 5])
  assert.equal(list[1].location, 'B101')
  assert.equal(list[2].teacher, '周老师')
  report('T02', 'HTML 剪贴板事件、纯文本分别生成 4 门，星期、周次、名称、教室与教师断言通过')
  const slot = (name) => p.locator('.slot').filter({ hasText: name })
  assert.equal(await slot('A 英语').count(), 1)
  assert.equal(await slot('B 写作').count(), 0)
  await click('下一周')
  assert.equal(await slot('A 英语').count(), 0)
  assert.equal(await slot('B 写作').count(), 1)
  await label('显示非本周课程').check()
  assert.match(await p.locator('.dim').first().innerText(), /A 英语/)
  await click('本周')
  await shot('T06-冲突')
  await label('显示非本周课程').uncheck()
  await slot('冲突·2门').click()
  assert.equal(await button('编辑', dialog()).count(), 2)
  await shot('T06-详情')
  await close()
  report('T06', '第 1/2 周单双周交替，非本周灰显与隐藏，冲突·2门可分别编辑')
  const fake = join(root, '网页 伪装.xls')
  copyFileSync(htmlPath, fake)
  const signature = (file) =>
    createHash('sha256').update(readFileSync(file)).digest('hex') + ' / ' + statSync(file).mtimeMs
  for (const file of [htmlPath, fake]) {
    const old = signature(file)
    await fileInput(file)
    await generate(basename(file), 4)
    const courses = (await active()).courses
    assert.deepEqual(
      courses.map((c) => [c.name, c.startSection, c.endSection]),
      [
        ['高等数学', 1, 2],
        ['线性代数', 1, 2],
        ['大学英语', 3, 4],
        ['物理实验', 5, 6],
      ],
    )
    assert.equal(signature(file), old)
    report('T03', basename(file) + ' 4 门，原件 SHA-256 / mtimeMs 前后一致 ' + old)
  }
  const gbk = join(root, '非标准 表头.csv')
  writeFileSync(
    gbk,
    iconv.encode('科目,上课星期,上课节次,起止周,上课地点,导师\n数学,星期五,3-4,1-8,一教,林老师', 'gbk'),
  )
  await fileInput(gbk)
  await p.getByText('调整列映射').click()
  await label('教师').selectOption({ label: '导师' })
  await shot('T04-列映射')
  await generate('旧编码', 1)
  assert.equal((await active()).courses[0].teacher, '林老师')
  const binary = join(root, '导入 样例.xlsx')
  const book = xlsx.utils.book_new()
  xlsx.utils.book_append_sheet(
    book,
    xlsx.utils.aoa_to_sheet([
      ['课程名称', '星期', '节次', '周次'],
      ['历史', '周五', '5-6', '3-8周'],
    ]),
  )
  writeFileSync(binary, xlsx.write(book, { type: 'buffer', bookType: 'xlsx' }))
  await p.context().setOffline(true)
  await fileInput(binary)
  await generate('工作簿', 1)
  assert.equal((await active()).courses[0].name, '历史')
  await p.context().setOffline(false)
  report('T04', 'GBK 非标准列手动映射教师为林老师，离线首次加载 XLSX 模块并生成历史课程')
  const before = await data()
  await pasteText(' ')
  await p.getByRole('alert').waitFor()
  await close()
  for (const ext of ['docx', 'txt', 'csv']) {
    const bad = join(root, '无效.' + ext)
    writeFileSync(bad, ext === 'csv' ? '' : '无效内容')
    await fileInput(bad)
    await p.getByRole('alert').waitFor()
    await close()
  }
  assert.deepEqual(await data(), before)
  await pasteText('经济学 周二 第3-4节 1-6周\n写作 星期一 0-99周\n无关文字')
  await p.locator('.bad').waitFor()
  assert(await button('生成课程表').isDisabled())
  await shot('T05-异常')
  await click('编辑写作')
  await label('开始节次').selectOption('3')
  await label('结束节次').selectOption('4')
  await label('上课周次').fill('1-12')
  await click('保存课程')
  await generate('已校对', 2)
  report('T05', '空输入、空文件、DOCX 和 TXT 保持原数据；非法周次及缺节次被拦截，修改后生成 2 门')
  const saveSettings = async () => {
    await click('保存设置')
    await dialog().waitFor({ state: 'hidden' })
  }
  const weekend = async () => {
    await openNav('设置')
    await label('显示周末').click()
    await saveSettings()
  }
  const add = async (name, d, start, end) => {
    await click('新建课程')
    await label('课程名称').fill(name)
    await label('星期').selectOption(String(d))
    await label('开始节次').selectOption(String(start))
    await label('结束节次').selectOption(String(end))
    await click('颜色 rose')
    await click('保存课程')
    await dialog().waitFor({ state: 'hidden' })
  }
  await weekend()
  assert.equal(await p.locator('.grid-head').count(), 6)
  await add('陶艺', 6, 9, 10)
  assert.equal(await p.locator('.grid-head').count(), 8)
  assert.equal((await active()).courses.at(-1).color, 'rose')
  await slot('陶艺').click()
  await click('编辑')
  await label('教室').fill('艺术楼 206')
  await click('保存课程')
  assert.match(await slot('陶艺').innerText(), /艺术楼 206/)
  await openNav('设置')
  await label('学期名称（课表名）').fill('秋季课表')
  await label('开学日期（第一周周一）').fill('2026-09-07')
  await p.locator('.bell-summary').click()
  await setTime(p,'第1节上课','08:30')
  await setTime(p,'第1节下课','09:15')
  await click('一键顺延重叠节次')
  await label('显示周末').uncheck()
  await saveSettings()
  assert.equal(await p.locator('.grid-head').count(), 6)
  await selectWeek(p, 1)
  assert.match(await p.locator('.grid-head').nth(1).innerText(), /09\/07/)
  assert.match(await p.locator('.time').first().innerText(), /08:30/)
  await weekend()
  await selectWeek(p, 1)
  await shot('T08-作息与周末', true)
  const verifyConfirm = async (trigger, label) => {
    const alert = p.getByRole('alertdialog')
    const raw = () => p.evaluate((k) => localStorage.getItem(k), key)
    const original = await raw()
    for (const cancel of ['取消', 'Escape']) {
      await click(trigger)
      await alert.waitFor()
      if (cancel === 'Escape') await p.keyboard.press('Escape')
      else await click(cancel, alert)
      await alert.waitFor({ state: 'hidden' })
      assert.equal(await raw(), original)
    }
    await click(trigger)
    await click(label, alert)
    await alert.waitFor({ state: 'hidden' })
    report('T15', trigger + ' 取消与 Esc 均保留原数据，已执行' + label)
  }
  await slot('陶艺').click()
  assert.equal((await active()).courses.length, 3)
  await verifyConfirm('删除', '确认删除')
  assert.equal((await active()).courses.length, 2)
  report(
    'T08',
    '周六 9–10 节新增、指定颜色、改教室、自动显示周末；秋季课表 09/07、08:30–09:15，关闭/开启周末，取消/确认删除均通过',
  )
  const manage = async () => p.locator('.name').click()
  await manage()
  await p.getByPlaceholder('输入课表名称').fill('新建测试')
  await click('新建课表')
  await manage()
  await click('重命名', dialog().locator('.table-entry').filter({ hasText: '新建测试' }))
  await p.getByPlaceholder('输入课表名称').fill('春季课表')
  await click('保存名称')
  await add('Computer Science', 3, 3, 4)
  const choose = async (name) => {
    await manage()
    await dialog().locator('.table-entry').filter({ hasText: name }).first().locator('button').first().click()
  }
  await choose('秋季课表')
  assert.equal((await active()).courses.length, 2)
  await choose('春季课表')
  assert.equal((await active()).courses.length, 1)
  const saved = await data()
  await p.reload()
  assert.deepEqual(await data(), saved)
  assert.equal(await slot('Computer Science').count(), 1)
  await manage()
  await verifyConfirm('删除春季课表', '确认删除')
  assert.equal((await data()).timetables.length, saved.timetables.length - 1)
  report('T09a', '新建、重命名、增课、双向切换、刷新后全量一致，删除课表成功')
  const download = async (name, file) => {
    const [item] = await Promise.all([p.waitForEvent('download', { timeout: 7000 }), click(name)])
    assert(item.suggestedFilename().endsWith(file.slice(file.lastIndexOf('.'))))
    const path = join(out, file)
    await item.saveAs(path)
    return path
  }
  await choose('文本课表')
  for (const scope of ['仅当前周', '全部课程']) {
    await openNav('导出')
    await click(scope)
    const path = await download('保存高清图片（PNG）', 'T10-' + scope + '.png')
    const bytes = readFileSync(path)
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    const { width, height } = await sharp(bytes).metadata()
    assert(width === 2880 && height >= 2000)
    await sharp(bytes)
      .resize(1050)
      .png()
      .toFile(join(out, 'T10-预览' + scope + '.png'))
    report('T10', scope + ' ' + width + '×' + height + ' PNG ' + bytes.length + ' 字节')
  }
  await choose('示例课表')
  await pasteText(
    'Data Science 周一 第1-2节 1,3周 教室:A101 教师:陈老师\n物理 周三 第3-4节 2周 教室:B202 教师:李老师',
  )
  await generate('日历校验', 2)
  await openNav('设置')
  await label('开学日期（第一周周一）').fill('2026-09-07')
  await saveSettings()
  await openNav('导出')
  const cal = readFileSync(await download('导出日历（.ics）', 'T11-课表.ics'), 'utf8')
  assert(!cal.replaceAll('\r\n', '').match(/[\n\r]/))
  assert(cal.startsWith('BEGIN:VCALENDAR\r\n') && cal.endsWith('END:VCALENDAR\r\n'))
  assert.equal(cal.match(/BEGIN:VEVENT/g).length, 3)
  for (const field of [
    'DTSTART:20260907T080000',
    'DTEND:20260907T094000',
    'DTSTART:20260921T080000',
    'DTSTART:20260916T095500',
    'LOCATION:A101',
    'SUMMARY:Data Science',
    'DESCRIPTION:第 2 周',
  ])
    assert(cal.includes(field), field)
  report('T11', '3 个 VEVENT，09/07、09/21 周一 08:00–09:40，09/16 周三 09:55，CRLF、标题、地址及描述有效')
  await choose('秋季课表')
  const orig = await active()
  await openNav('导出')
  const single = await download('导出同步包（.json）', 'T12-单套.json')
  await openNav('导出')
  await label('包含全部课表').check()
  const multiple = await download('导出同步包（.json）', 'T12-全部.json')
  const full = await data()
  assert.deepEqual(JSON.parse(readFileSync(multiple, 'utf8')), full)
  const corrupt = async () => {
    await p.evaluate((k) => localStorage.setItem(k, '{invalid'), key)
    await p.reload()
    await p.getByRole('alert').waitFor()
    assert.equal(await p.evaluate((k) => localStorage.getItem(k + '_corrupted_backup'), key), '{invalid')
  }
  await corrupt()
  await shot('T09-恢复')
  await verifyConfirm('重置为空课表', '确认重置')
  await button('从教务导入').waitFor()
  assert.equal((await data()).timetables.length, 0)
  await corrupt()
  await click('导入 JSON 备份恢复')
  await p.locator('input[type=file]').setInputFiles(multiple)
  await click('导入同步包')
  assert.deepEqual(await data(), full)
  report('T09b', '损坏数据已备份；重置与从全量备份恢复均成功')
  await p.evaluate(() => localStorage.clear())
  await p.reload()
  await fileInput(single, '同步包')
  await click('导入同步包')
  assert.deepEqual(await active(), orig)
  await fileInput(single, '同步包')
  await click('新建课表')
  await click('导入同步包')
  const cloned = await data()
  assert.equal(cloned.timetables.length, 2)
  assert.notEqual(cloned.timetables[0].id, cloned.timetables[1].id)
  const broken = join(root, '损坏.json')
  writeFileSync(broken, '{"schemaVersion":1,"timetables":[{}]}')
  await fileInput(broken, '同步包')
  await p.getByRole('alert').waitFor()
  assert.deepEqual(await data(), cloned)
  await close()
  report('T12', '单套/全部 JSON 闭环，清空后完整还原，重复导入隔离 ID，非法结构拒绝且原数据不变')
  await openNav('导入')
  const template = await download('下载标准 CSV 模板', 'T14-模板.csv')
  const filled = join(root, '填写 模板.csv')
  writeFileSync(
    filled,
    readFileSync(template, 'utf8') +
      '阅读,周三,1-2,1-16,明德楼,林老师\r\n写作,周五,7-8,2-8,博学楼,何老师\r\n',
  )
  await close()
  await fileInput(filled)
  await p.locator('.stats').waitFor()
  await click('取消')
  assert.deepEqual(await data(), cloned)
  await fileInput(filled)
  await generate('模板生成', 2)
  assert.equal((await data()).timetables.length, 3)
  assert.deepEqual((await data()).timetables.slice(0, 2), cloned.timetables)
  await fileInput(htmlPath)
  await click('覆盖当前课表')
  await verifyConfirm('生成课程表', '确认覆盖')
  assert.equal((await data()).timetables.length, 3)
  assert.equal((await active()).courses.length, 4)
  report('T14', '模板填入 2 门，取消不写入，重复导入新建且原表不变；覆盖二次确认取消/接受均通过')
  await checkMobile({ setup, root, out, report, manifest })
  assert.deepEqual(errors, [])
  report('浏览器', '页面异常及控制台错误 0')
} finally {
  await browser?.close()
  occupied.close()
  if (proc.exitCode === null)
    execFileSync('taskkill.exe', ['/pid', String(proc.pid), '/t', '/f'], {
      windowsHide: true,
      stdio: 'ignore',
    })
}
