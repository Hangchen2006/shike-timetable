import { setTime } from './time-input.mjs'
import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import AdmZip from 'adm-zip'

import { defaults } from '../src/core/schedulePresets.ts'

const [zip, out, ...channels] = process.argv.slice(2)
const dir = mkdtempSync(join(tmpdir(), '拾课 作息 (自测) '))
new AdmZip(zip).extractAllTo(dir)
const cwd = join(dir, new AdmZip(zip).getEntries()[0].entryName.split('/')[0])
mkdirSync(out, { recursive: true })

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
  assert.equal(
    (await (await fetch(url + '/api/health')).json()).version,
    JSON.parse(readFileSync('package.json')).version,
  )
  for (const channel of channels.length ? channels : ['chrome', 'msedge']) {
    browser = await chromium.launch({ channel })
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Shanghai' })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    p.context().on('request', (r) => {
      if (/^https?:/.test(r.url()) && (!r.url().startsWith(url) || r.url().includes('/api/')))
        errors.push(new URL(r.url()).pathname)
    })
    p.setDefaultTimeout(6000)
    await p.clock.setFixedTime(new Date('2026-10-19T08:12:00+08:00'))
    await p.goto(url)
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await p.context().setOffline(true)
    await p.reload()
    const btn = (name) => p.getByRole('button', { name, exact: true })
    const click = (name) => btn(name).click()
    const sheet = p.locator('.time-picker-sheet')
    const top = p.locator('.bell-summary')
    const shot = async (name) => {
      await p.mouse.move(0, 0)
      await p.waitForTimeout(220)
      await p.screenshot({ path: join(out, channel + '-' + name + '.png') })
    }
    const preview = async (text) =>
      assert((await sheet.locator('.picker-nav small').innerText()).includes(text), await sheet.innerText())
    const saved = () =>
      p.evaluate(() => JSON.parse(localStorage.timetable_studio_v1).timetables[0].config.sectionTimes)
    const read = async (n) => Promise.all(['上课', '下课'].map((f) => btn('第' + n + '节' + f).innerText()))
    const type = async (value) => {
      await click('键盘输入')
      const el = p.getByLabel('输入时间')
      await el.fill(value)
      await el.press('Enter')
    }
    await click('加载示例课表')
    await click('设置')
    assert.equal(await top.getAttribute('aria-expanded'), 'false')
    assert.match(await top.innerText(), /每日 14 节 · 08:00–20:45/)
    await top.click()
    assert.equal(await p.locator('input[type=time],.bell-delete').count(), 0)
    assert.deepEqual(await p.locator('.bell-group h4').allTextContents(), ['上午', '下午', '晚上'])
    await top.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await shot('分组')
    for (const hue of ['鸢尾紫', '薄荷', '晴蓝', '柠檬', '青柠', '冰川', '橘子', '珊瑚', '蜜桃', '香芋']) {
      if (hue !== '鸢尾紫') {
        await click('关闭')
        await click('切换颜色')
        await click(hue)
        await click('完成')
        await click('设置')
        await top.click()
      }
      for (const theme of ['浅色', '深色']) {
        await click(theme)
        await click('第1节上课')
        let min = 100
        for (const width of [390, 320, 360, 768, 820, 1024, 1440]) {
          await p.setViewportSize({ width, height: width === 320 ? 568 : 844 })
          await p.mouse.move(0, 0)
          await p.waitForTimeout(180)
          const r = await p.evaluate(() => {
            const q = (s) => document.querySelector(s)
            const d = q('.time-picker-sheet')
            const { top, left, right, bottom } = d.getBoundingClientRect()
            const nodes = [...document.querySelectorAll('.bell, .bell *')]
            const overflow = nodes
              .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
              .map((e) => [e.className, e.scrollWidth, e.clientWidth])
            const radii = [
              '.time-picker-sheet',
              '.bell-times-card',
              '.bell-group-card',
              '.time-pill',
              '.bell-presets button',
              '.bell-upload',
            ].map((s) => getComputedStyle(q(s)).borderRadius)
            const lum = (c) =>
              c
                .match(/[\d.]+/g)
                .slice(0, 3)
                .map((x) => x / 255)
                .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
                .reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0)
            let contrast = 100
            for (const e of nodes) {
              if (
                !e.clientHeight ||
                e.matches(':disabled') ||
                ![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
              )
                continue
              let parent = e
              while (parent && getComputedStyle(parent).backgroundColor === 'rgba(0, 0, 0, 0)')
                parent = parent.parentElement
              const a = lum(getComputedStyle(e).color)
              const b = lum(getComputedStyle(parent).backgroundColor)
              contrast = Math.min(contrast, (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05))
            }
            if (q('.duration-lock').getBoundingClientRect().bottom > bottom) overflow.push('switch')
            return {
              overflow,
              radii,
              margins: [top, left, innerWidth - right, innerHeight - bottom],
              contrast,
            }
          })
          if (hue === '鸢尾紫' && [320, 390, 820, 1440].includes(width)) await shot(theme + width)
          assert.deepEqual(r.overflow, [])
          assert.deepEqual(r.radii, ['28px', '22px', '18px', '12px', '18px', '20px'])
          assert(r.margins.every((x) => x >= 11.9) && r.margins[3] >= 15.9, JSON.stringify(r))
          assert(r.contrast >= 4.5, JSON.stringify(r))
          min = Math.min(min, r.contrast)
        }
        console.log(channel, browser.version(), hue, theme, '七档圆角、留白、溢出通过，最低对比度', min)
        await click('取消')
      }
    }
    await click('浅色')
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await click('第14节上课')
    assert(await btn('下一节').isDisabled())
    await click('下课 20:45')
    assert.equal(await sheet.getByRole('spinbutton', { name: '分钟' }).evaluate(el=>el.scrollTop),45*44)
    await click('取消')
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await click('管理')
    for (let i = 14; i > 6; i--) await click('删除第' + i + '节')
    assert(await btn('删除第6节').isDisabled())
    await click('完成')
    for (let i = 6; i < 16; i++) await click('新增一节')
    assert(await btn('新增一节').isDisabled())
    await click('恢复修改前作息')
    for (const mode of ['取消', 'Esc', '遮罩']) {
      await click('第1节下课')
      assert.equal(await btn('下课 08:45').getAttribute('aria-pressed'), 'true')
      await click('+1分')
      if (mode === '取消') await click(mode)
      else if (mode === 'Esc') await p.keyboard.press('Escape')
      else await p.mouse.click(4, 5)
      await sheet.waitFor({ state: 'hidden' })
      assert.deepEqual(await read(1), ['08:00', '08:45'])
    }
    await click('第1节下课')
    await type('0800')
    assert((await btn('完成').isDisabled()) && (await btn('下一节').isDisabled()))
    await click('-1分')
    await sheet.getByText('下课时间须晚于上课时间').waitFor()
    await p.waitForFunction(() => [...document.querySelectorAll('.time-wheel')].every(
      el => Math.abs(el.scrollTop-Number(el.getAttribute('aria-valuenow'))*44)<1))
    await shot('非法')
    await sheet.locator('.bell-notice button').click()
    await preview('08:00 – 08:45')
    await type('24:00')
    assert(await btn('完成').isDisabled())
    await click('取消')
    await click('第1节上课')
    await sheet.getByRole('switch').click()
    await type('09:10')
    await preview('09:10 – 09:55')
    await click('完成')
    assert(await p.locator('.bell-row[data-overlap=true]').count())
    await click('一键顺延重叠节次')
    assert.deepEqual(await read(2), ['09:55', '10:40'])
    assert.deepEqual(await read(7), ['13:40', '14:25'])
    await click('恢复修改前作息')
    await setTime(p, '第13节下课', '23:55')
    await setTime(p, '第13节上课', '23:45')
    await click('一键顺延重叠节次')
    await p.getByText(/临近午夜，已调整/).waitFor()
    assert.deepEqual(await read(14), ['23:55', '23:59'])
    await click('关闭')
    assert.deepEqual(await saved(), defaults.slice(0, 14))
    console.log('T62 取消/Esc/遮罩、管理上下界、非法与修复、连续顺延、午夜及关闭恢复通过')
    await click('设置')
    await top.click()
    await click('第1节上课')
    const minute = p.getByRole('spinbutton', { name: '分钟' })
    assert(await btn('上一节').isDisabled())
    await minute.getByText('01', { exact: true }).click()
    await preview('08:01')
    for (const key of ['ArrowUp', 'PageDown', 'PageUp', 'End', 'Home', 'ArrowDown']) await minute.press(key)
    await preview('08:01')
    await p.waitForTimeout(500)
    await minute.hover()
    await p.mouse.wheel(0, 44)
    await p.waitForTimeout(650)
    await preview('08:02')
    for (const label of ['+10分', '-10分', '+5分', '-5分', '+1分', '-1分', '-1分', '-1分', '+10分'])
      await click(label)
    await preview('08:10 – 08:45')
    await sheet.getByRole('switch').click()
    await type('08:30')
    await preview('08:30 – 09:15')
    await click('下课 09:15')
    await click('+1分')
    await preview('08:30 – 09:16')
    await click('-1分')
    await click('下一节')
    await click('上一节')
    await preview('08:30 – 09:15')
    await click('下一节')
    await sheet.getByRole('switch').click()
    await type('0915')
    await click('完成')
    assert.deepEqual(await read(1), ['08:30', '09:15'])
    assert.deepEqual(await read(2), ['09:15', '10:00'])
    await p.getByText(/自定义作息/).waitFor()
    await click('一键顺延重叠节次')
    await click('保存设置')
    await p.reload()
    await p.locator('.time').first().waitFor()
    assert.match(await p.locator('.time').first().innerText(), /08:30/)
    assert.equal((await saved())[1].endTime, '10:00')
    await click('日视图')
    await p.getByText('18 分钟后上课').waitFor()
    await shot('倒计时')
    await click('周视图')
    for (const ext of ['ics', 'png']) {
      await click('导出')
      if (ext === 'png') await click('全部课程')
      const [event] = await Promise.all([
        p.waitForEvent('download'),
        click(ext === 'png' ? '保存高清图片（PNG）' : '导出日历（.ics）'),
      ])
      const path = join(out, channel + '-微调.' + ext)
      await event.saveAs(path)
      if (ext === 'ics')
        assert.match(readFileSync(path, 'utf8'), /DTSTART:20261019T083000[\s\S]*?DTEND:20261019T100000/)
    }
    assert.deepEqual(errors, [])
    console.log(
      'T61/63/64 滚轮、点选、键盘、步进、连切、保持课时、断网保存、刷新、日周与导出通过，访客 API、外网和错误为 0',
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
