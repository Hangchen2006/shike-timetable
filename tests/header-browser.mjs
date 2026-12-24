import { chromium } from 'playwright-core'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import AdmZip from 'adm-zip'

const [file, out] = process.argv.slice(2)
if (!file || !out) throw Error('请传入 Windows 候选 ZIP 与验证记录目录')
mkdirSync(out, { recursive: true })
const root = mkdtempSync(join(tmpdir(), '拾课 顶栏 (回归) '))
const zip = new AdmZip(file)
const cwd = join(root, zip.getEntries()[0].entryName.split('/')[0])
zip.extractAllTo(root)
const server = spawn('cmd.exe', ['/d', '/c', '启动课程表.bat'], {
  cwd,
  windowsHide: true,
  env: {
    ...process.env,
    SHIKE_HOST: '127.0.0.1',
    SHIKE_NO_OPEN: '1',
    PORT: '0',
    SHIKE_DATA_DIR: join(root, 'data'),
  },
})
const results = []
const names = ['示例课表', '2026年秋季学期课表', '2026秋季计算机科学与技术专业14节大课表']
const widths = [320, 390, 767, 768, 820, 900, 1023, 1024, 1100, 1180, 1200, 1440]
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('启动超时')), 15000)
    server.stdout.on('data', (data) => {
      const m = String(data).match(/http:\/\/localhost:\d+/)
      if (m) {
        clearTimeout(timer)
        resolve(m[0])
      }
    })
    server.once('exit', () => {
      clearTimeout(timer)
      reject(Error('启动器退出'))
    })
  })
  for (const channel of ['chrome', 'msedge']) {
    const browser = await chromium.launch({ channel })
    try {
      const page = await browser.newPage({ timezoneId: 'Asia/Shanghai', colorScheme: 'dark' })
      page.setDefaultTimeout(6000)
      const click = (name) => page.getByRole('button', { name, exact: true }).click()
      await page.clock.setFixedTime(new Date('2026-10-21T09:00:00+08:00'))
      await page.goto(url)
      await click('加载示例课表')
      await page.locator('.schedule').waitFor()
      for (const name of names) {
        await page.evaluate((name) => {
          const data = JSON.parse(localStorage.timetable_studio_v1)
          const t = data.timetables[0]
          t.name = name
          t.config.startDate = '2026-08-31'
          t.config.showNonCurrentWeek = true
          const c = t.courses[0]
          t.courses = [
            [1, 2, 9],
            [2, 2, 8],
            [2, 4, 8],
            [5, 6, 8],
          ].map(([startSection, endSection, week], i) => ({
            ...c,
            id: 'wed' + i,
            name: '测试课' + i,
            dayOfWeek: 3,
            startSection,
            endSection,
            weeks: [week],
          }))
          localStorage.timetable_studio_v1 = JSON.stringify(data)
        }, name)
        await page.reload()
        await page.locator('.name').getByText(name, { exact: true }).waitFor()
        for (const view of ['日视图', '周视图']) {
          await click(view)
          await page.mouse.move(0, 0)
          for (const width of widths) {
            const height = { 390: 844, 768: 1024, 820: 1180, 1024: 768, 1180: 820 }[width] || 900
            await page.setViewportSize({ width, height })
            const info = await page.evaluate(() => {
              const top = document.querySelector('.shell').getBoundingClientRect()
              const bad = []
              const buttons = [...document.querySelectorAll('.top button')].filter((b) => b.clientWidth)
              for (const b of buttons) {
                const r = b.getBoundingClientRect()
                if (
                  r.top < top.top ||
                  r.bottom > top.bottom ||
                  r.left < 0 ||
                  r.right > innerWidth ||
                  r.height > 46 ||
                  b.scrollWidth > b.clientWidth + 1
                )
                  bad.push([b.textContent || b.ariaLabel, r.top, r.height])
              }
              const add = document.querySelector('.top .add').getBoundingClientRect()
              const style = getComputedStyle(document.querySelector('button.today'))
              return {
                bad,
                add: [add.top, add.height],
                actions: buttons.filter((b) => b.closest('.actions, .more')).length,
                nameWidth: document.querySelector('.name span').clientWidth,
                overflow: document.documentElement.scrollWidth > innerWidth,
                theme: document.documentElement.dataset.theme,
                today: [style.backgroundColor, style.borderTopColor],
                times: [...document.querySelectorAll('.period b')].map((b) => b.textContent),
              }
            })
            const issues = []
            const expectedActions = width >= 1024 ? 4 : width >= 768 ? 1 : 0
            if (info.bad.length || !info.add[1] || info.actions !== expectedActions || info.overflow || !info.nameWidth)
              issues.push('B16')
            if (view === '日视图' && info.times.join() !== '08:00,08:55,08:55,11:45') issues.push('B17')
            if (info.theme !== 'dark' || info.today.some((v) => v !== 'rgba(0, 0, 0, 0)')) issues.push('B18')
            results.push({ channel, name, view, width, height, issues, ...info })
            if (
              channel === 'chrome' &&
              name === names[2] &&
              (view === '周视图' ? [768, 820, 1024, 1180].includes(width) : width === 390)
            )
              await page.screenshot({ path: join(out, view + width + '.png') })
          }
        }
      }
      await page.emulateMedia({ colorScheme: 'light' })
      await page.locator('html[data-theme=light]').waitFor()
      for (const width of [768, 1024]) {
        await page.setViewportSize({ width, height: 900 })
        await click('新建课程')
        await page.locator('dialog').waitFor()
        await page.keyboard.press('Escape')
        await page.locator('dialog').waitFor({ state: 'hidden' })
        if (width === 768) await click('更多操作')
        await click('设置')
        await page.locator('dialog').getByText('课表设置', { exact: true }).waitFor()
        await click('关闭')
        await page.locator('dialog').waitFor({ state: 'hidden' })
      }
      console.log(channel, browser.version(), '浅色 768/1024 新建、设置通过')
    } finally {
      await browser.close()
    }
  }
} finally {
  if (server.exitCode === null)
    execFileSync('taskkill', ['/pid', String(server.pid), '/t', '/f'], { windowsHide: true })
  writeFileSync(join(out, '顶栏与日程.json'), JSON.stringify(results, null, 2))
}
console.log(
  results.length,
  '检查，各项失败数',
  ['B16', 'B17', 'B18'].map((id) => results.filter((r) => r.issues.includes(id)).length),
)
assert(!results.some((r) => r.issues.length))
