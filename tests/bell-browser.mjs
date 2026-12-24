import { setTime } from './time-input.mjs'
import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import AdmZip from 'adm-zip'
import { images, custom } from './bell-images.mjs'
import { SCHEDULE_PRESETS, defaults } from '../src/core/schedulePresets.ts'

const [zip, out, ...channels] = process.argv.slice(2)
const dir = mkdtempSync(join(tmpdir(), '拾课 作息 (自测) '))
new AdmZip(zip).extractAllTo(dir)
const cwd = join(dir, new AdmZip(zip).getEntries()[0].entryName.split('/')[0])
mkdirSync(out, { recursive: true })
await images(dir)
const child = spawn('cmd.exe', ['/d', '/c', '启动课程表.bat'], {
  cwd,
  windowsHide: true,
  env: {
    ...process.env,
    SHIKE_HOST: '127.0.0.1',
    PORT: '0',
    SHIKE_NO_OPEN: '1',
    SHIKE_DATA_DIR: join(dir, 'data'),
  },
})
let browser
try {
  const url = await new Promise((resolve, reject) => {
    child.stdout.on('data', (d) => {
      const m = String(d).match(/http:\/\/localhost:\d+/)
      if (m) resolve(m[0])
    })
    child.on('exit', () => reject(Error('启动失败')))
  })
  for (const [name, type] of [
    ['eng.traineddata.gz', 'application/octet-stream'],
    ['tesseract-core-lstm.wasm', 'application/wasm'],
  ]) {
    const r = await fetch(url + '/ocr/' + name)
    assert.equal(r.headers.get('content-type'), type)
    assert.equal(r.headers.get('content-encoding'), null)
    const csp = r.headers.get('content-security-policy')
    assert(csp.includes("script-src 'self' 'wasm-unsafe-eval'") && !csp.includes("'unsafe-eval'"))
  }
  console.log('T58 ZIP → 中文 空格 (括号) 临时目录 → 根 BAT · MIME / CSP 通过')
  for (const channel of channels.length ? channels : ['chrome', 'msedge']) {
    browser = await chromium.launch({ channel })
    const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, timezoneId: 'Asia/Shanghai' })
    const ctx = p.context()
    p.setDefaultTimeout(12000)
    const errors = [],
      outside = [],
      sync = [],
      hits = new Set()
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error' && /policy|security|CSP/i.test(m.text())) errors.push(m.text())
    })
    ctx.on('request', (r) => {
      if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== url) outside.push(new URL(r.url()).hostname)
      if (/\/api\/(auth|sync)/.test(r.url())) sync.push('request')
    })
    p.on('response', (r) => {
      if (r.fromServiceWorker() && r.url().includes('/ocr/')) hits.add(new URL(r.url()).pathname)
    })
    const btn = (name) => p.getByRole('button', { name, exact: true })
    const click = (name) => btn(name).click()
    const shot = async (name) => {
      await p.waitForTimeout(220)
      await p.screenshot({ path: join(out, channel + '-' + name + '.png') })
    }
    const presets = p.locator('.bell-presets button')
    const read = () =>
      p
        .locator('.bell-row')
        .evaluateAll((rows) =>
          rows.map((row, i) => ({
            section: i + 1,
            startTime: row.querySelectorAll('.time-pill')[0].textContent,
            endTime: row.querySelectorAll('.time-pill')[1].textContent,
          })),
        )
    const saved = () => p.evaluate(() => JSON.parse(localStorage.timetable_studio_v1).timetables[0])
    const upload = p.locator('.bell input[type=file]')
    const file = (name) => upload.setInputFiles(join(dir, name))
    const success = async () => {
      const result = p
        .locator('.bell-upload [role=status]')
        .filter({ hasText: '已从截图' })
        .or(p.locator('.bell > .warning'))
      await result.waitFor({ timeout: 45000 })
      assert.match(await result.innerText(), /已从截图/)
      assert(await p.locator('.bell-summary[aria-expanded=true]').isVisible())
    }
    await p.clock.setFixedTime(new Date('2026-10-20T09:42:00+08:00'))
    await p.goto(url)
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await ctx.setOffline(true)
    await p.reload()
    await click('加载示例课表')
    await click('设置')
    await p.locator('.bell-summary').click()
    assert.deepEqual(await read(), defaults.slice(0, 14))
    await p.getByLabel('每日节数').selectOption('16')
    assert.deepEqual(await read(), defaults)
    for (const [i, preset] of SCHEDULE_PRESETS.entries()) {
      await presets.nth(i).click()
      assert.equal(await presets.nth(i).getAttribute('aria-pressed'), 'true')
      assert.deepEqual(await read(), preset.sectionTimes)
    }
    await click('关闭')
    assert.deepEqual((await saved()).config.sectionTimes, defaults.slice(0, 14))
    await click('设置')
    await presets.nth(2).click()
    assert.equal(hits.size, 0)
    console.log(channel, browser.version(), 'T54/T55 默认与扩节、六模板、关闭保留')
    await upload.setInputFiles(join(cwd, 'examples', 'sample-bell-schedule.png'))
    await success()
    assert.deepEqual(await read(), defaults.slice(0, 14))
    assert.equal(hits.size, 4)
    console.log('T58 SW 断网首次识别 14 节准确', [...hits])
    for (const theme of ['浅色', '深色']) {
      await click(theme)
      for (const width of [320, 360, 390, 768, 820, 1024, 1440]) {
        await p.setViewportSize({ width, height: 844 })
        await p.locator('.bell-title').evaluate((el) => el.scrollIntoView({ block: 'start' }))
        await p.locator('dialog').evaluate((el) => el.scrollBy(0, -75))
        await p.mouse.move(0, 0)
        await p.waitForTimeout(180)
        const result = await p.evaluate(() => {
          const nodes = [...document.querySelectorAll('dialog,.bell,.bell *')]
          const overflow = nodes
            .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
            .map((el) => [el.tagName, el.className, el.scrollWidth, el.clientWidth])
          const lum = (rgb) =>
            rgb
              .slice(0, 3)
              .map((x) => x / 255)
              .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
              .reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0)
          const rgb = (c) => c.match(/[\d.]+/g).map(Number)
          let min = 99
          for (const node of nodes.slice(1)) {
            if (
              (!node.clientHeight && !node.getClientRects().length) ||
              node.matches(':disabled') ||
              !(
                node.matches('input') ||
                [...node.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim())
              )
            )
              continue
            const fg = lum(rgb(getComputedStyle(node).color))
            let bg = [255, 255, 255]
            for (let el = node; el; el = el.parentElement) {
              const c = rgb(getComputedStyle(el).backgroundColor)
              if (c.length === 3) {
                bg = c
                break
              }
            }
            const l = lum(bg)
            min = Math.min(min, (Math.max(l, fg) + 0.05) / (Math.min(l, fg) + 0.05))
          }
          return { overflow, min }
        })
        assert.deepEqual(result.overflow, [])
        assert(result.min >= 4.5, JSON.stringify(result))
        if ([320, 390, 820, 1440].includes(width)) await shot(theme + width)
        if (width === 390 || width === 320) {
          await p.locator('.bell-times-card').evaluate((e) => e.scrollIntoView({ block: 'center' }))
          await shot(theme + '明细' + width)
        }
        if (width === 1440) console.log('T57', theme, '320–1440 七档无溢出，文字对比度 ≥4.5')
      }
    }
    await setTime(p,'第1节上课','07:55')
    assert.equal(await p.locator('.bell-presets [aria-pressed=true]').count(), 0)
    await p
      .getByText(/自定义作息/)
      .first()
      .waitFor()
    await click('管理')
    await click('删除第3节')
    assert.equal((await read()).length, 13)
    await click('新增一节')
    assert.equal((await read()).length, 14)
    await click('恢复修改前作息')
    assert.deepEqual(await read(), defaults.slice(0, 14))
    const dispatch = async (name, type, mime) => {
      await p.locator('.bell-upload').evaluate(
        (el, { data, type, mime }) => {
          const files = new DataTransfer()
          files.items.add(
            new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], 'test', { type: mime }),
          )
          el.dispatchEvent(
            type === 'paste'
              ? new ClipboardEvent('paste', { bubbles: true, clipboardData: files })
              : new DragEvent('drop', { bubbles: true, dataTransfer: files }),
          )
        },
        { data: readFileSync(join(dir, name)).toString('base64'), type, mime },
      )
    }
    const grid = await browser.newPage()
    await grid.setContent(
      '<style>body{margin:0;}table{border-collapse:collapse;font:18px Microsoft YaHei;width:440px;text-align:center} td,th{border:1px solid #444;padding:5px} </style><table><tr><th>节次</th><th>时间</th></tr>' +
        defaults
          .slice(0, 14)
          .map(
            (t) => '<tr><td>第' + t.section + '节</td><td>' + t.startTime + '至' + t.endTime + '</td></tr>',
          )
          .join('') +
        '</table>',
    )
    await grid.locator('table').screenshot({ path: join(dir, 'grid.png') })
    await grid.close()
    for (const name of [
      'grid.png',
      'columns.webp',
      'dark.jpg',
      'continuous.png',
      'seasons.png',
      'rest.png',
      'big.png',
      'short.png',
      'long.png',
    ]) {
      if (name === 'columns.webp') await dispatch(name, 'drop', 'image/webp')
      else if (name === 'dark.jpg') await dispatch(name, 'paste', 'image/jpeg')
      else await file(name)
      await success()
      if (name === 'seasons.png') {
        assert.deepEqual(await read(), SCHEDULE_PRESETS[1].sectionTimes)
        await click('方案 2')
        assert.deepEqual(await read(), SCHEDULE_PRESETS[2].sectionTimes)
      } else if (name === 'big.png') {
        await click('一键拆分为 10 小节')
        assert.equal((await read()).length, 10)
        assert.equal((await read())[1].startTime, '07:55')
      } else if (name === 'rest.png') {
        assert.deepEqual(await read(), SCHEDULE_PRESETS[2].sectionTimes)
        await p.getByText(/疑似非上课时段/).click()
        await btn('恢复加入').first().click()
        await click('恢复加入')
        assert.equal((await read()).length, 14)
      } else if (name === 'short.png' || name === 'long.png') {
        assert.equal((await read()).length, name === 'short.png' ? 6 : 16)
        assert.match(await p.locator('.bell-upload').innerText(), /补齐|仅保留/)
      } else assert.deepEqual(await read(), defaults.slice(0, 14))
      const actual=await read()
      assert((await p.locator('.bell-upload [role=status]').innerText()).includes(actual.length+' 节作息（'+actual[0].startTime+'–'+actual.at(-1).endTime+'）'))
      console.log('T56', name, '通过')
    }
    const before = await read()
    for (const bad of [
      'blank.png',
      'none.png',
      { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('a') },
      { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('xx') },
      { name: 'x.png', mimeType: 'image/png', buffer: Buffer.alloc(15728641) },
    ]) {
      await upload.setInputFiles(typeof bad === 'string' ? join(dir, bad) : bad)
      await p.locator('.bell > .warning').waitFor({ timeout: 40000 })
      assert.deepEqual(await read(), before)
      console.log('T57', await p.locator('.bell > .warning').innerText())
    }
    await file('custom.png')
    await p.locator('progress').waitFor()
    assert(await btn('保存设置').isDisabled())
    await click('取消识别')
    assert.deepEqual(await read(), before)
    await file('custom.png')
    await p.locator('progress').waitFor()
    await p.keyboard.press('Escape')
    await p.locator('dialog').waitFor({ state: 'hidden' })
    await click('设置')
    await file('custom.png')
    await success()
    assert.deepEqual(await read(), custom)
    await click('保存设置')
    await p.reload()
    await p.locator('.time').first().waitFor()
    assert.deepEqual((await saved()).config.sectionTimes, custom)
    assert.match(await p.locator('.time').nth(2).innerText(), /10:00/)
    await click('日视图')
    await p.getByText('18 分钟后上课').waitFor()
    await shot('自定义日程')
    await click('周视图')
    await shot('自定义周表')
    for (const [button, ext] of [
      ['导出日历（.ics）', 'ics'],
      ['保存高清图片（PNG）', 'png'],
    ]) {
      await click('导出')
      if (ext === 'png') await click('全部课程')
      const [event] = await Promise.all([p.waitForEvent('download'), click(button)])
      const path = join(out, channel + '-截图作息.' + ext)
      await event.saveAs(path)
      if (ext === 'ics') assert.match(readFileSync(path, 'utf8'), /DTSTART:20261020T100000/)
    }
    await p.evaluate(() => {
      const data = JSON.parse(localStorage.timetable_studio_v1)
      data.timetables[0].courses[0].endSection = 14
      localStorage.timetable_studio_v1 = JSON.stringify(data)
    })
    await p.reload()
    await click('设置')
    await presets.nth(4).click()
    assert(await btn('保存设置').isDisabled())
    await click('保留前 10 节并顺延补齐至 14 节')
    await click('保存设置')
    const cfg = (await saved()).config
    assert.equal(cfg.maxSections, 14)
    assert.deepEqual(cfg.sectionTimes.slice(0, 10), SCHEDULE_PRESETS[4].sectionTimes)
    assert.deepEqual(errors, [])
    assert.deepEqual(outside, [])
    assert.deepEqual(sync, [])
    console.log(
      'T55–58 越界补齐，取消 / Esc / 恢复，刷新持久化，日周、PNG、ICS，访客同步、外网、CSP 错误均为 0',
    )
    await browser.close()
  }
} finally {
  await browser?.close()
  if (child.exitCode === null)
    execFileSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], {
      windowsHide: true,
      stdio: 'ignore',
    })
}
