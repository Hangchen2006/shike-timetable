import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, basename } from 'node:path'
import { tmpdir } from 'node:os'

const [oldDir, newDir] = process.argv.slice(2)
if (!oldDir || !newDir) throw Error('请指定旧版目录与解压后的新版目录')
const root = mkdtempSync(join(tmpdir(), '拾课 升级与重启 (临时) '))
mkdirSync('工作流/验证记录', { recursive: true })
const out = mkdtempSync('工作流/验证记录/' + basename(newDir) + '-升级-' + (process.env.CHANNEL || 'chrome') + '-')
console.log('证据目录', out)
const log = []
function save(msg) {
  console.log(msg)
  log.push(msg)
  writeFileSync(join(out, '结果.txt'), log.join('\n') + '\n')
}
const profile = join(root, '浏览器')
const original = join(root, '更新前')
const revised = join(root, '更新后')
cpSync(oldDir, original, { recursive: true })
cpSync(newDir, revised, { recursive: true })
let url, child, ctx, page
const errors = []
async function start(dir) {
  child = spawn('cmd.exe', ['/d', '/c', '启动课程表.bat'], {
    cwd: dir,
    windowsHide: true,
    env: { ...process.env, PORT: url ? new URL(url).port : '0', SHIKE_NO_OPEN: '1' },
  })
  const origin = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('启动超时')), 10000)
    let chunks = ''
    child.stdout.on('data', (b) => {
      chunks += b.toString()
      const match = /http:\/\/localhost:\d+\//.exec(chunks)
      if (match) {
        clearTimeout(timer)
        resolve(match[0])
      }
    })
    child.once('exit', () => reject(Error('服务提前退出')))
  })
  url ??= origin
  assert.equal(origin, url)
  ctx = await chromium.launchPersistentContext(profile, {
    channel: process.env.CHANNEL || 'chrome',
    headless: true,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    viewport: { width: 1440, height: 900 },
  })
  page = ctx.pages()[0] || (await ctx.newPage())
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.setDefaultTimeout(6000)
  await page.goto(url)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.locator('.shell').waitFor()
}
async function stop() {
  try {
    await ctx?.close()
  } finally {
    ctx = undefined
    if (child && child.exitCode === null)
      execFileSync('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], {
        windowsHide: true,
        stdio: 'ignore',
      })
    child = undefined
  }
}
const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('timetable_studio_v1')))
const click = (label) => page.getByRole('button', { name: label, exact: true }).click()
const expectedScript = readFileSync(join(revised, 'dist', 'index.html'), 'utf8').match(
  /src="(\/assets\/[^"]+\.js)"/,
)[1]
try {
  await start(original)
  save(
    'Windows · ' +
      (process.env.CHANNEL || 'chrome') +
      ' ' +
      ctx.browser().version() +
      ' · ' +
      new Date().toISOString(),
  )
  await click('加载示例课表')
  await page.locator('.schedule').waitFor()
  if (basename(oldDir)==='v0.8.0') {
    await click('设置')
    await page.locator('.bell-times summary').click()
    await page.getByLabel('第1节上课',{exact:true}).fill('07:43')
    await click('保存设置')
    assert.equal((await data()).timetables[0].config.sectionTimes[0].startTime,'07:43')
    save('旧版设置第 1 节自定义上课时间 07:43')
  }
  const before = await data()
  assert.equal(before.timetables[0].courses.length, 14)
  await click('导出')
  await page.getByLabel('包含全部课表').check()
  const [backup] = await Promise.all([page.waitForEvent('download'), click('导出同步包（.json）')])
  const previous = join(out, '旧版课表.json')
  await backup.saveAs(previous)
  assert.deepEqual(JSON.parse(readFileSync(previous, 'utf8')), before)
  save('旧包 ' + basename(oldDir) + ' 启动并存入 14 条模拟课程，随后关闭浏览器和 BAT 服务')
  await stop()

  await start(revised)
  await page.locator('.schedule').waitFor()
  assert.deepEqual(await data(), before)
  const reloads = (await page.locator('script[src="' + expectedScript + '"]').count()) ? 0 : 1
  if (reloads) {
    const startTime = Date.now()
    const cacheName = readFileSync(join(revised, 'dist', 'sw.js'), 'utf8').match(
      /const cacheName = '([^']+)'/,
    )[1]
    // 不强制更新或清缓存。等浏览器完成后台更新，再模拟用户刷新。
    const inspect = () => page.evaluate(() => caches.keys())
    let names = await inspect()
    while (names.join() !== cacheName && Date.now() - startTime < 30000) {
      await page.waitForTimeout(500)
      names = await inspect()
    }
    assert.deepEqual(names, [cacheName])
    save('首次显示旧缓存，等待后台完成缓存更新 ' + (Date.now() - startTime) + ' 毫秒')
    await page.reload()
  }
  await page.locator('.shell').waitFor()
  const cachedScript = await page.evaluate(async () => {
    const cache = await caches.match('/index.html')
    return (await cache?.text())?.match(/src="([^"]+)"/)?.[1]
  })
  assert.equal(cachedScript, expectedScript)
  await page.locator('script[src="' + expectedScript + '"]').waitFor({ state: 'attached' })
  await page.locator('.schedule').waitFor()
  assert.deepEqual(await data(), before)
  save(
    '同一隔离配置和端口启动 ' +
      basename(newDir) +
      '，刷新 ' +
      reloads +
      ' 次后确认新版资源 ' +
      expectedScript +
      '，原有字段和课程逐项一致',
  )
  if (basename(oldDir) === 'v0.7.0') {
    assert.equal(before.timetables[0].config.maxSections, 12)
    await page.locator('button.name').click()
    await page.getByLabel('新建课表', { exact: true }).fill('新学期')
    await click('新建课表')
    const created = (await data()).timetables[0]
    assert.equal(created.config.maxSections, 14)
    assert.equal(created.config.sectionTimes[2].startTime, '09:55')
    await page.locator('button.name').click()
    await click('删除新学期')
    await click('确认删除')
    assert.deepEqual(await data(), before)
    save('T59 升级后旧表 12 节，新建第二套 14 节，删除新表后原数据完整')
  }
  await click('导入')
  await page.locator('textarea').fill('线性代数◇星期二◇第1-2节◇1-16周◇理教101◇王明')
  await click('开始解析')
  await page.locator('.stats').waitFor()
  assert.equal(await page.locator('.review').count(), 1)
  await page.getByLabel('课表名称', { exact: true }).fill('升级回归')
  await click('生成课程表')
  await page.locator('dialog').waitFor({ state: 'hidden' })
  const after = await data()
  assert.equal(after.timetables.length, 2)
  assert.deepEqual(after.timetables[0], before.timetables[0])
  assert.equal(after.timetables[1].courses[0].dayOfWeek, 2)
  save('B07 单条菱形文本新建课表成功，旧表 14 条未变')
  await stop()

  await start(revised)
  await page.locator('.slot').filter({ hasText: '线性代数' }).waitFor()
  assert.deepEqual(await data(), after)
  await click('导出')
  const [download] = await Promise.all([page.waitForEvent('download'), click('导出日历（.ics）')])
  const target = join(out, '重启后导出.ics')
  await download.saveAs(target)
  const ics = readFileSync(target, 'utf8')
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 16)
  assert(ics.includes('SUMMARY:线性代数') && ics.includes('LOCATION:理教101'))
  save('同端口再次启动，两套课表与激活状态完整保留，重启后导出 16 个线性代数日程，地点为理教101')
  // 仅在这次测试的隔离浏览器配置中清空数据。
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await click('从教务导入')
  await click('同步包')
  await page.locator('input[type=file]').setInputFiles(previous)
  await click('导入同步包')
  await page.locator('.schedule').waitFor()
  assert.deepEqual(await data(), before)
  save('T20 导入旧版实际导出的 JSON，完整存储、14 门课程、ID 与时间逐项一致')
  assert.deepEqual(errors, [])
  save('升级、重启、恢复全过程页面和控制台错误 0')
} finally {
  await stop()
}
