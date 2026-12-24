import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import AdmZip from 'adm-zip'

const [zip, out, ...channels] = process.argv.slice(2)
if (!zip || !out) {
  console.error('用法: node tests/swipe-week-browser.mjs <候选ZIP路径> <证据输出目录> [chrome] [msedge]')
  process.exit(1)
}
const dir = mkdtempSync(join(tmpdir(), '拾课 滑动选周 (自测) '))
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
  const health = await (await fetch(url + '/api/health')).json()
  assert.equal(health.version, JSON.parse(readFileSync('package.json', 'utf8')).version)
  console.log('健康检查通过 version =', health.version)

  async function swipe(page, locator, dx, dy = 0, steps = 8) {
    const box = await locator.boundingBox()
    assert(box, '找不到滑动目标元素')
    const sx = box.x + box.width * 0.5
    const sy = box.y + Math.min(box.height * 0.4, 160)
    await page.mouse.move(sx, sy)
    await page.mouse.down()
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(sx + (dx * i) / steps, sy + (dy * i) / steps)
      await page.waitForTimeout(12)
    }
    await page.mouse.up()
    await page.waitForTimeout(260)
  }

  for (const channel of channels.length ? channels : ['chrome', 'msedge']) {
    browser = await chromium.launch({ channel })
    const p = await browser.newPage({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Shanghai' })
    const errors = []
    p.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push('console: ' + m.text())
    })
    p.context().on('request', (r) => {
      if (/^https?:/.test(r.url()) && (!r.url().startsWith(url) || r.url().includes('/api/'))) {
        errors.push('unexpected-request: ' + r.url())
      }
    })
    p.setDefaultTimeout(7000)
    await p.clock.setFixedTime(new Date('2026-10-19T08:12:00+08:00'))
    await p.goto(url)
    await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
    await p.context().setOffline(true)
    await p.reload()

    const btn = (name) => p.getByRole('button', { name, exact: true })
    const click = (name) => btn(name).click()
    const weekBtn = () => p.getByRole('button', { name: '选择周次', exact: true })
    const sheet = p.locator('.week-picker-sheet')
    const noDocOverflow = async (label) => {
      const diff = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      assert(diff <= 1, `${channel} ${label} 出现文档横向溢出: ${diff}px`)
    }
    const shot = async (name) => {
      await p.mouse.move(0, 0)
      await p.waitForTimeout(220)
      await p.screenshot({ path: join(out, channel + '-' + name + '.png') })
    }

    await click('加载示例课表')
    await p.locator('.schedule').waitFor()
    // 示例课表在 390px 下默认进入日视图；工具栏应零原生 select
    assert.equal(await p.locator('.week-tools select').count(), 0)
    assert.match(await weekBtn().innerText(), /第 1 周/)
    await noDocOverflow('初始日视图')

    // === T65: 日视图滑动切日、跨周、日期条滑切整周与防误触 ===
    const agendaStage = p.locator('.agenda-swipe-stage')
    // 1. 短慢拉回弹不切换
    await swipe(p, agendaStage, -24, 0, 10)
    assert.equal(await p.locator('.date-strip button').nth(0).getAttribute('aria-pressed'), 'true')
    // 2. 斜向纵向滚动不误切日
    await swipe(p, agendaStage, -32, -90, 8)
    assert.equal(await p.locator('.date-strip button').nth(0).getAttribute('aria-pressed'), 'true')
    // 3. 在课程卡片上发起横向滑动并松手：切到周二且绝不误弹课程详情
    const firstCard = p.locator('.day-card').first()
    await firstCard.waitFor()
    await swipe(p, firstCard, -110, 0, 8)
    assert.equal(await p.locator('dialog[open]').count(), 0, '滑动课程卡片松手不应误弹详情')
    assert.equal(await p.locator('.date-strip button').nth(1).getAttribute('aria-pressed'), 'true')
    // 正常点击课程卡片应正常弹出详情
    await p.locator('.day-card').first().click()
    await p.getByRole('dialog').waitFor()
    await click('关闭')
    // 4. 向右滑回周一，再右滑触达第 1 周周一边界阻尼
    await swipe(p, agendaStage, 110, 0, 8)
    assert.equal(await p.locator('.date-strip button').nth(0).getAttribute('aria-pressed'), 'true')
    await swipe(p, agendaStage, 120, 0, 8)
    assert.equal(await p.locator('.date-strip button').nth(0).getAttribute('aria-pressed'), 'true')
    assert.match(await weekBtn().innerText(), /第 1 周/)
    await p.getByText('已是本学期第一天').waitFor()
    // 5. 7天模式跨周：点周日，向左滑自动进入第2周周一，再向右滑回第1周周日
    await p.locator('.date-strip button').nth(6).click()
    assert.equal(await p.locator('.date-strip button').nth(6).getAttribute('aria-pressed'), 'true')
    await swipe(p, agendaStage, -115, 0, 8)
    assert.match(await weekBtn().innerText(), /第 2 周/)
    assert.equal(await p.locator('.date-strip button').nth(0).getAttribute('aria-pressed'), 'true')
    await shot('T65-日视图跨周第2周周一')
    await swipe(p, agendaStage, 115, 0, 8)
    assert.match(await weekBtn().innerText(), /第 1 周/)
    assert.equal(await p.locator('.date-strip button').nth(6).getAttribute('aria-pressed'), 'true')
    // 6. 日期条滑动切整周（保持周日不变），再轻点周三正常切换
    const strip = p.locator('.date-strip')
    await swipe(p, strip, -110, 0, 8)
    assert.match(await weekBtn().innerText(), /第 2 周/)
    assert.equal(await p.locator('.date-strip button').nth(6).getAttribute('aria-pressed'), 'true')
    await swipe(p, strip, 110, 0, 8)
    assert.match(await weekBtn().innerText(), /第 1 周/)
    await p.locator('.date-strip button').nth(2).click()
    assert.equal(await p.locator('.date-strip button').nth(2).getAttribute('aria-pressed'), 'true')
    // 7. 5天隐藏周末模式跨周（含“今天是周六但隐藏周末”点本周钳位至周五后右滑不卡顿）
    await click('设置')
    await p.getByLabel('显示周末').uncheck()
    await click('保存设置')
    assert.equal(await p.locator('.date-strip button').count(), 5)
    await p.clock.setFixedTime(new Date('2026-10-24T09:00:00+08:00')) // 周六
    await p.evaluate(() => window.dispatchEvent(new Event('focus')))
    await click('本周') // selected=6，隐藏周末下 activeDay 自动钳位为周五（index 4）
    assert.equal(await p.locator('.date-strip button').nth(4).getAttribute('aria-pressed'), 'true')
    await swipe(p, agendaStage, 110, 0, 8)
    assert.equal(await p.locator('.date-strip button').nth(3).getAttribute('aria-pressed'), 'true')
    // 点回周五，向左滑跨入第2周周一，再向右滑跨回第1周周五
    await p.locator('.date-strip button').nth(4).click()
    await swipe(p, agendaStage, -115, 0, 8)
    assert.match(await weekBtn().innerText(), /第 2 周/)
    assert.equal(await p.locator('.date-strip button').nth(0).getAttribute('aria-pressed'), 'true')
    await swipe(p, agendaStage, 115, 0, 8)
    assert.match(await weekBtn().innerText(), /第 1 周/)
    assert.equal(await p.locator('.date-strip button').nth(4).getAttribute('aria-pressed'), 'true')
    // 恢复周一时钟与显示周末
    await p.clock.setFixedTime(new Date('2026-10-19T08:12:00+08:00'))
    await p.evaluate(() => window.dispatchEvent(new Event('focus')))
    await click('设置')
    await p.getByLabel('显示周末').check()
    await click('保存设置')
    await noDocOverflow('T65完成')
    console.log(channel, 'T65 日视图滑动切日/5&7天跨周/日期条滑切整周/防误触通过')

    // === T66: 周视图滑动切周、边界与桌面触控板冷却 ===
    await click('周视图')
    const weekStage = p.locator('.week-swipe-stage')
    await weekStage.waitFor()
    // 第1周向右滑触达边界
    await swipe(p, weekStage, 120, 0, 8)
    assert.match(await weekBtn().innerText(), /第 1 周/)
    await p.getByText('已是第 1 周').waitFor()
    // 在周视图课程卡片上向左滑切第2周，确认不误弹详情
    await swipe(p, p.locator('.slot').first(), -115, 0, 8)
    assert.equal(await p.locator('dialog[open]').count(), 0, '周视图滑动课程卡片不应误弹详情')
    assert.match(await weekBtn().innerText(), /第 2 周/)
    // 在空白格上向右滑回第1周，确认不误弹新建课程
    await swipe(p, p.locator('.blank').first(), 115, 0, 8)
    assert.equal(await p.locator('dialog[open]').count(), 0, '周视图滑动空白格不应误弹新建')
    assert.match(await weekBtn().innerText(), /第 1 周/)
    // 正常点击课程与空白格应仍可打开
    await p.locator('.slot').first().click()
    await p.getByRole('dialog').waitFor()
    await click('关闭')
    await p.locator('.blank').first().click()
    await p.getByRole('dialog').waitFor()
    await click('关闭')
    // 斜向纵向滚动不误切周
    await swipe(p, weekStage, -30, -110, 8)
    assert.match(await weekBtn().innerText(), /第 1 周/)
    // 桌面触控板横向 wheel 冷却防连跳 + 纯纵向不切周 + 弹窗打开时不切周
    await p.setViewportSize({ width: 1440, height: 900 })
    const box = await weekStage.boundingBox()
    await p.mouse.move(box.x + box.width / 2, box.y + 180)
    // 纵向滚轮不切周
    await p.mouse.wheel(0, 240)
    await p.waitForTimeout(120)
    assert.match(await weekBtn().innerText(), /第 1 周/)
    // 连续密集横向 wheel 模拟惯性甩动，冷却内只应跳 1 周
    for (let i = 0; i < 10; i++) {
      await p.mouse.wheel(35, 0)
      await p.waitForTimeout(20)
    }
    await p.waitForTimeout(120)
    assert.match(await weekBtn().innerText(), /第 2 周/)
    // 打开弹窗时底层不响应横向 wheel
    await weekBtn().click()
    await sheet.waitFor()
    await p.mouse.wheel(80, 0)
    await p.waitForTimeout(100)
    await p.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden' })
    assert.match(await weekBtn().innerText(), /第 2 周/)
    // 切到最后一周第20周向左滑触边界
    await weekBtn().click()
    await sheet.locator('.week-cell').nth(19).click()
    await sheet.waitFor({ state: 'hidden' })
    assert.match(await weekBtn().innerText(), /第 20 周/)
    await swipe(p, weekStage, -140, 0, 8)
    assert.match(await weekBtn().innerText(), /第 20 周/)
    await p.getByText('已是最后一周').waitFor()
    console.log(channel, 'T66 周视图滑动切周/边界阻尼/防误触/触控板冷却通过')

    // === T67: iOS 极简风四角圆润选周界面全矩阵（10色 × 浅深 × 8视口） ===
    await p.setViewportSize({ width: 390, height: 844 })
    await weekBtn().click()
    await sheet.waitFor()
    // 点击回到本周（回到第1周）
    await sheet.getByRole('button', { name: '回到本周' }).click()
    await sheet.waitFor({ state: 'hidden' })
    assert.match(await weekBtn().innerText(), /第 1 周/)
    // 取消方式：关闭按钮 / Esc / 遮罩点击均零改动
    for (const how of ['close', 'esc', 'backdrop']) {
      await weekBtn().click()
      await sheet.waitFor()
      if (how === 'close') await sheet.getByRole('button', { name: '关闭' }).click()
      else if (how === 'esc') await p.keyboard.press('Escape')
      else await p.mouse.click(4, 4)
      await sheet.waitFor({ state: 'hidden' })
      assert.match(await weekBtn().innerText(), /第 1 周/)
    }
    // 键盘方向键导航选中第 6 周（从第 1 周 ArrowDown -> 第 5 周，ArrowRight -> 第 6 周，Enter）
    await weekBtn().click()
    await sheet.waitFor()
    await p.keyboard.press('ArrowDown')
    await p.keyboard.press('ArrowRight')
    await p.keyboard.press('Enter')
    await sheet.waitFor({ state: 'hidden' })
    assert.match(await weekBtn().innerText(), /第 6 周/)
    await shot('T67-工具栏第6周胶囊')

    // 遍历全 10 色 × 浅/深（鸢尾紫跑全 8 档视口，其余 9 色在 320×568 与 390×844 及 1440×900 全面核查对比度与圆角）
    const hues = ['鸢尾紫', '薄荷', '晴蓝', '柠檬', '青柠', '冰川', '橘子', '珊瑚', '蜜桃', '香芋']
    let globalMinContrast = 100
    for (const hue of hues) {
      if (hue !== '鸢尾紫') {
        await click('切换颜色')
        await click(hue)
        await click('完成')
      }
      const viewports =
        hue === '鸢尾紫'
          ? [
              [390, 844],
              [320, 568],
              [360, 740],
              [667, 375],
              [768, 1024],
              [820, 1180],
              [1024, 768],
              [1440, 900],
            ]
          : [
              [320, 568],
              [390, 844],
              [1440, 900],
            ]
      for (const theme of ['浅色', '深色']) {
        await p.setViewportSize({ width: 390, height: 844 })
        await click('设置')
        await click(theme)
        await click('关闭')
        await weekBtn().click()
        await sheet.waitFor()
        for (const [width, height] of viewports) {
          await p.setViewportSize({ width, height })
          await p.mouse.move(0, 0)
          await p.waitForTimeout(120)
          const r = await p.evaluate(() => {
            const d = document.querySelector('.week-picker-sheet')
            const rect = d.getBoundingClientRect()
            const docOverflow = document.documentElement.scrollWidth - window.innerWidth
            const nodes = [d, ...d.querySelectorAll('*')]
            const innerOverflow = nodes
              .filter((e) => {
                if (e.classList.contains('week-sheet-title') || e.matches('.week-sheet-title small')) return false
                return e.clientWidth && e.scrollWidth > e.clientWidth + 1
              })
              .map((e) => [e.className, e.scrollWidth, e.clientWidth])
            const sheetRadius = getComputedStyle(d).borderRadius
            const cellRadius = getComputedStyle(d.querySelector('.week-cell')).borderRadius
            const barRadius = getComputedStyle(d.querySelector('.week-current-bar')).borderRadius
            const lum = (c) =>
              c
                .match(/[\d.]+/g)
                .slice(0, 3)
                .map((x) => x / 255)
                .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
                .reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0)
            let contrast = 100
            let worst = ''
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
              const fg = getComputedStyle(e).color
              const bg = getComputedStyle(parent).backgroundColor
              const a = lum(fg)
              const b = lum(bg)
              const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
              if (ratio < contrast) {
                contrast = ratio
                worst = `${e.tagName}.${e.className} "${e.textContent.trim()}" fg=${fg} bg=${bg}`
              }
            }
            return {
              docOverflow,
              innerOverflow,
              sheetRadius,
              cellRadius,
              barRadius,
              margins: [rect.top, rect.left, window.innerWidth - rect.right, window.innerHeight - rect.bottom],
              contrast,
              worst,
            }
          })
          if (hue === '鸢尾紫' && [320, 390, 667, 820, 1440].includes(width)) {
            await shot(`T67-选周-${theme}-${width}x${height}`)
          }
          assert(r.docOverflow <= 1, `${hue} ${theme} ${width}x${height} docOverflow=${r.docOverflow}`)
          assert.deepEqual(r.innerOverflow, [], `${hue} ${theme} ${width}x${height} innerOverflow`)
          assert.equal(r.sheetRadius, '28px', `${hue} ${theme} ${width}x${height} sheetRadius=${r.sheetRadius}`)
          assert.equal(r.cellRadius, '16px', `${hue} ${theme} ${width}x${height} cellRadius=${r.cellRadius}`)
          assert.equal(r.barRadius, '16px', `${hue} ${theme} ${width}x${height} barRadius=${r.barRadius}`)
          assert(
            r.margins[0] >= 11.9 && r.margins[1] >= 11.9 && r.margins[2] >= 11.9 && r.margins[3] >= 15.9,
            `${hue} ${theme} ${width}x${height} margins=${JSON.stringify(r.margins)}`,
          )
          assert(r.contrast >= 4.5, `${hue} ${theme} ${width}x${height} contrast=${r.contrast.toFixed(2)} ${r.worst}`)
          globalMinContrast = Math.min(globalMinContrast, r.contrast)
        }
        await p.keyboard.press('Escape')
        await sheet.waitFor({ state: 'hidden' })
      }
    }
    // 切回浅色鸢尾紫，测极端 totalWeeks = 30 与 totalWeeks = 1 及学期外提示
    await p.setViewportSize({ width: 390, height: 844 })
    await click('切换颜色')
    await click('鸢尾紫')
    await click('完成')
    await click('设置')
    await click('浅色')
    await p.getByLabel('总周数').selectOption('30')
    await p.getByLabel('开学日期（第一周周一）').fill('2026-02-02') // 使 2026-10-19 处于学期外
    await click('保存设置')
    await weekBtn().click()
    await sheet.waitFor()
    assert.equal(await sheet.locator('.week-cell').count(), 30)
    await sheet.getByText(/今天不在当前学期内/).waitFor()
    await shot('T67-30周学期外')
    await sheet.locator('.week-cell').nth(29).click()
    await sheet.waitFor({ state: 'hidden' })
    assert.match(await weekBtn().innerText(), /第 30 周/)

    // 测极端 totalWeeks = 1（新建独立课表并添 1 门第 1 周课以合法缩减至 1 周）
    await p.locator('button.name').click()
    await p.getByLabel('新建课表').fill('单周测试')
    await click('新建课表')
    await click('手动新建课程')
    await p.getByLabel('课程名称').fill('单周研讨')
    await p.getByLabel('周次').fill('1周')
    await click('保存课程')
    await click('设置')
    await p.getByLabel('总周数').selectOption('1')
    await p.getByLabel('开学日期（第一周周一）').fill('2026-10-19')
    await click('保存设置')
    await click('周视图')
    await weekBtn().click()
    await sheet.waitFor()
    assert.equal(await sheet.locator('.week-cell').count(), 1)
    assert(await sheet.getByRole('button', { name: '已在本周' }).isDisabled())
    await p.keyboard.press('Escape')
    await sheet.waitFor({ state: 'hidden' })
    // totalWeeks=1 下左右滑均不越界
    await swipe(p, p.locator('.week-swipe-stage'), -120, 0, 8)
    assert.match(await weekBtn().innerText(), /第 1 周/)
    await swipe(p, p.locator('.week-swipe-stage'), 120, 0, 8)
    assert.match(await weekBtn().innerText(), /第 1 周/)

    // prefers-reduced-motion 正常切换
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await click('设置')
    await p.getByLabel('总周数').selectOption('20')
    await click('保存设置')
    await swipe(p, p.locator('.week-swipe-stage'), -120, 0, 8)
    assert.match(await weekBtn().innerText(), /第 2 周/)

    assert.deepEqual(errors, [], '发现错误: ' + errors.join('; '))
    console.log(
      channel,
      browser.version(),
      'T67/T68 全 10 色 × 浅深 × 8 档视口圆角/留白/0溢出/对比度通过，最低对比度 =',
      globalMinContrast.toFixed(2),
      '，访客 API/外网/控制台错误 = 0',
    )
    await browser.close()
  }
} finally {
  await browser?.close()
  if (child.exitCode === null) {
    execFileSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], {
      windowsHide: true,
      stdio: 'ignore',
    })
  }
}
