import { chromium } from 'playwright-core'
import { randomBytes } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

const [cwd, out, apk] = process.argv.slice(2)
if (!cwd || !out) throw Error('请指定已解压候选目录及证据目录')
mkdirSync(out, { recursive: true })
const dir = mkdtempSync(join(tmpdir(), '拾课 多端 (QA) '))
const password = randomBytes(16).toString('hex')
const cloudPort = process.env.SHIKE_TEST_CLOUD_PORT
const invite = cloudPort && !process.env.SHIKE_TEST_OPEN ? randomBytes(12).toString('hex') : ''
const server = spawn('cmd.exe', ['/d', '/c', '启动课程表.bat'], {
  cwd,
  windowsHide: true,
  env: {
    ...process.env,
    PORT: cloudPort || '0',
    SHIKE_HOST: '127.0.0.1',
    SHIKE_MODE: cloudPort ? 'cloud' : 'local',
    SHIKE_INVITE_CODE: invite,
    SHIKE_ALLOW_REGISTER: '1',
    SHIKE_NO_OPEN: '1',
    SHIKE_DATA_DIR: dir,
  },
})
let url,
  chrome,
  edge,
  errors = 0,
  authCalls = 0,
  conflicts = 0
const log = console.log
const button = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => button(p, name).click()
const fill = (p, name, value) => p.getByLabel(name, { exact: true }).fill(value)
const data = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('timetable_studio_v1')))
const shot = async (p, name) => {
  await sleep(180)
  assert(
    await p.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('dialog')].every((d) => d.scrollWidth <= d.clientWidth),
    ),
  )
  await p.screenshot({ path: join(out, name + '.png') })
}
const inspect = (p) => {
  p.setDefaultTimeout(12000)
  p.on('dialog', async (d) => {
    errors++
    await d.dismiss()
  })
  p.on('pageerror', () => errors++)
  p.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors++
  })
  p.on('response', (r) => {
    if (r.status() === 409 && r.url().endsWith('/sync')) conflicts++
  })
  p.on('request', (r) => {
    if (/\/api\/(health|sync|auth\/)/.test(r.url())) authCalls++
  })
}
async function page(browser, width, height) {
  const p = await browser.newPage({
    viewport: { width, height },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  })
  inspect(p)
  await p.goto(url)
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await button(p, '加载示例课表').waitFor()
  return p
}
const ready = async (p) => {
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await p.waitForFunction(() => {
    const a = JSON.parse(localStorage.getItem('timetable_sync_v1'))
    return a?.token && !a.dirty && !a.lastError && a.lastSyncedAt
  })
}
const sync = async (p) => {
  await click(p, '同步')
  await click(p, '立即同步')
  await p
    .locator('dialog strong')
    .getByText('已同步')
    .or(p.getByText('已同步', { exact: true }))
    .first()
    .waitFor()
  await click(p, '关闭')
  await ready(p)
}
async function credentials(p, name = 'alice_qa') {
  await fill(p, '用户名', name)
  await fill(p, '密码', password)
}
async function login(p, choice) {
  await click(p, '已有账号？登录同步课表')
  await credentials(p)
  await click(p, '登录')
  if (choice) {
    await p.getByText('检测到本机与云端均有课表').waitFor()
    await click(p, choice)
    if (choice === '取消登录') return
  }
  await ready(p)
}
async function logout(p, clear = false) {
  await click(p, '同步')
  await click(p, '退出登录')
  const checkbox = p.locator('dialog').getByRole('checkbox')
  assert(!(await checkbox.isChecked()))
  if (clear) await checkbox.check()
  await click(p, '确认退出')
  await p.locator('dialog').waitFor({ state: 'hidden' })
}
const add = async (p, name) => {
  await click(p, '新建课程')
  await fill(p, '课程名称', name)
  await click(p, '保存课程')
  await p.locator('dialog').waitFor({ state: 'hidden' })
}
const edit = async (p, room, name = '造型基础') => {
  if (await button(p, '周视图').isVisible()) await click(p, '周视图')
  await p.locator('.slot').filter({ hasText: name }).first().click()
  await click(p.locator('article.detail').filter({ hasText: name }), '编辑')
  await fill(p, '教室', room)
  await click(p, '保存课程')
  await p.locator('dialog').waitFor({ state: 'hidden' })
}
const short = '已有账号？登录同步课表'
try {
  url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('启动超时')), 12000)
    server.stdout.on('data', (b) => {
      const m = b.toString().match(/http:\/\/localhost:\d+\//)
      if (cloudPort && b.toString().includes('云同步服务已启动')) {
        clearTimeout(timer)
        resolve('http://localhost:' + cloudPort + '/')
      }
      if (m) {
        clearTimeout(timer)
        resolve(m[0])
      }
    })
  })
  chrome = await chromium.launch({ channel: 'chrome' })
  const a = await page(chrome, 1440, 900)
  log('Chrome', chrome.version(), '1440×900 · 隔离 BAT 启动')
  await shot(a, '桌面首页')
  if (!apk) {
    edge = await chromium.launch({ channel: 'msedge' })
    log('Edge', edge.version())
    for (const [browser, w, h] of [
      [chrome, 820, 1180],
      [edge, 390, 844],
      [chrome, 360, 760],
    ]) {
      const guest = await page(browser, w, h)
      await shot(guest, '空首页' + w)
      if (w < 768)
        assert(
          await guest
            .locator('.bottom button')
            .evaluateAll(
              (bs) => bs.length === 5 && bs.every((b) => b.offsetWidth >= 72 && b.offsetHeight >= 44),
            ),
        )
      if (w === 820) await click(guest, '更多操作')
      await click(guest, '同步')
      assert(!(await guest.getByLabel('同步服务器地址').isVisible()))
      assert(!/Wi-Fi|请保持电脑|局域网/.test(await guest.locator('dialog').innerText()))
      await shot(guest, '同步' + w)
      await click(guest, '关闭')
      await guest.context().setOffline(true)
      await guest.reload()
      await click(guest, '加载示例课表')
      await guest.reload()
      assert((await data(guest)).timetables.length === 1)
      await guest.close()
    }
    assert.equal(authCalls, 0)
    log('访客同步请求 0 · 缓存离线刷新 · 360 / 390 / 820 / 1440 无横向滚动')
  }
  await click(a, short)
  assert(!(await a.getByLabel('同步服务器地址').isVisible()))
  assert.equal(authCalls, 0)
  if (!apk && !process.env.SHIKE_TEST_OPEN) {
    await a.locator('details summary').click()
    const address = (v) => fill(a, '同步服务器地址', v)
    const alert = async (text) => a.locator('dialog [role=alert]').filter({ hasText: text }).waitFor()
    await address('x')
    await click(a, '测试连接')
    await alert('有效')
    await address('http://example.com')
    await alert('HTTPS')
    await address('http://127.0.0.1:1')
    await click(a, '测试连接')
    await alert('无法连接')
    await address(url)
    await click(a, '测试连接')
    await a.getByText('连接成功').waitFor()
    if (cloudPort) {
      await click(a, '恢复默认地址')
      assert.equal(await a.getByLabel('同步服务器地址').inputValue(), 'http://127.0.0.1:' + cloudPort)
      await a.locator('details summary').click()
    }
    await click(a, '注册账号')
    await click(a, '注册并登录')
    await alert('用户名限')
    await fill(a, '用户名', 'alice_qa')
    await click(a, '注册并登录')
    await alert('密码需')
    await credentials(a)
    await click(a, '注册并登录')
    await alert('不一致')
    log('非法地址、不可达、公网 HTTP 提示、注册校验通过')
  } else await click(a, '注册账号')
  await credentials(a)
  await fill(a, '确认密码', password)
  if (invite) {
    await a.getByLabel('注册邀请码').waitFor()
    assert(!(await a.getByLabel('同步服务器地址').isVisible()))
    await shot(a, '邀请码注册')
    for (const code of ['', 'wrong']) {
      await fill(a, '注册邀请码', code)
      const r = a.waitForResponse(
        (r) => r.url().endsWith('/api/auth/register') && r.request().method() === 'POST',
      )
      await click(a, '注册并登录')
      assert.equal((await r).status(), 403)
      await a.getByText('注册邀请码缺失或不正确').waitFor()
    }
    await fill(a, '注册邀请码', invite)
    log('内置地址 · 无邀请码和错误邀请码均 403，正确邀请码注册')
  }
  if (cloudPort && !invite) {
    assert(!(await a.getByLabel('同步服务器地址').isVisible()))
    assert(!(await a.getByLabel('注册邀请码').isVisible()))
    log('内置地址 · 开放注册，未输入服务器地址或邀请码')
  }
  const registration = a.waitForResponse(
    (r) => r.url().endsWith('/api/auth/register') && r.request().method() === 'POST',
  )
  await click(a, '注册并登录')
  assert.equal((await registration).status(), 201)
  await ready(a)
  await click(a, '导入')
  await click(a, '文件导入')
  await a.locator('input[type=file]').setInputFiles('tests/fixtures/pdf/stroked-2p-14sec.pdf')
  await a.locator('.stats').waitFor()
  assert.equal(await a.locator('.review').count(), 20)
  await fill(a, '课表名称', '模拟学期')
  await click(a, '生成课程表')
  await ready(a)
  if (process.env.SHIKE_BELL_IMAGE) {
    await click(a, '设置')
    await a.locator('.bell input[type=file]').setInputFiles(process.env.SHIKE_BELL_IMAGE)
    await a.locator('.bell [role=status]').filter({ hasText: '自动识别 14 节' }).waitFor({ timeout: 90000 })
    await click(a, '保存设置')
    await ready(a)
    assert.deepEqual(
      (await data(a)).timetables[0].config.sectionTimes,
      (await import('./bell-images.mjs')).custom,
    )
    log('电脑截图更新 14 节，每节比默认延后 5 分钟，已同步')
  }
  const original = await data(a)
  const t = original.timetables[0]
  assert.equal(t.config.maxSections, 14)
  assert.deepEqual(
    t.courses.map((c) => [c.name, c.dayOfWeek, c.startSection, c.endSection, c.weeks, c.teacher, c.location]),
    JSON.parse(readFileSync('tests/fixtures/stroked.json', 'utf8')),
  )
  await shot(a, '电脑导入')
  await a.reload()
  await ready(a)
  log('Chrome 注册 → 描边 PDF 20 门 / 14 节逐字段验证 → 刷新保留会话')
  if (apk) {
    const { androidTest } = await import('./sync-android.mjs')
    await androidTest({
      embedded: !!cloudPort,
      a,
      apk,
      url,
      out,
      inspect,
      password,
      click,
      fill,
      data,
      ready,
      shot,
      credentials,
      add,
      edit,
      sync,
      original,
    })
  } else {
    const b = await page(edge, 390, 844)
    await click(b, short)
    await click(b, '注册账号')
    await credentials(b)
    await fill(b, '确认密码', password)
    if (invite) await fill(b, '注册邀请码', invite)
    await click(b, '注册并登录')
    await b.getByText('用户名已被注册').waitFor()
    await click(b, '返回登录')
    await fill(b, '密码', randomBytes(10).toString('hex'))
    await click(b, '登录')
    await b.getByText('用户名或密码错误').waitFor()
    await credentials(b)
    await click(b, '登录')
    await ready(b)
    await b.reload()
    await ready(b)
    assert.deepEqual(await data(b), original)
    await click(b, '周视图')
    await shot(b, '手机周视图')
    await edit(b, '模拟教室改')
    await add(b, '手机新课')
    await b.locator('.top .name').click()
    await b.getByPlaceholder('输入课表名称').fill('第二套')
    await click(b, '新建课表')
    await ready(b)
    await sync(a)
    assert.deepEqual(await data(a), await data(b))
    assert.equal((await data(a)).timetables[1].courses.length, 21)
    await a.locator('.top .name').click()
    await click(a, '删除第二套')
    await click(a, '确认删除')
    await ready(a)
    await sync(b)
    assert.deepEqual(await data(a), await data(b))
    assert.equal((await data(b)).timetables.length, 1)
    log('重复注册、错误密码与双端会话通过 · Edge 逐字段一致，改课 + 加课 + 新建切换课表回传、电脑删除同步')
    const pre = await data(b)
    await logout(b)
    assert.deepEqual(await data(b), pre)
    await sync(a)
    await click(b, '同步')
    await click(b, '注册账号')
    await credentials(b, 'bob_qa')
    await fill(b, '确认密码', password)
    if (invite) await fill(b, '注册邀请码', invite)
    await click(b, '注册并登录')
    await click(b, '使用云端课表覆盖本机')
    await ready(b)
    assert.equal((await data(b)).timetables.length, 0)
    await logout(b, true)
    await login(b)
    assert.deepEqual(await data(b), pre)
    log('单端退出默认保留，另一端会话继续生效；不同账号不自动上传上个账号的课表')
    await a.context().setOffline(true)
    await edit(a, '离线改课')
    await add(a, '离线新课')
    await click(a, '同步')
    await a
      .getByText(/待同步/)
      .first()
      .waitFor()
    await shot(a, '离线排队')
    await click(a, '关闭')
    await a.reload()
    assert.equal((await data(a)).timetables[0].courses.length, 22)
    await edit(b, '在线改课', '版画入门')
    await ready(b)
    await a.context().setOffline(false)
    await a.getByText(/已自动合并/).waitFor()
    await ready(a)
    await shot(a, '并发保护')
    await sync(b)
    const both = await data(b)
    assert.deepEqual(both, await data(a))
    assert(both.timetables.some((t) => t.name.includes('同步冲突副本')))
    for (const s of ['离线改课', '离线新课', '在线改课']) assert(JSON.stringify(both).includes(s))
    assert(conflicts > 0)
    log('离线编辑新增 → 断网重启 → 在线并发 → 409 自动合并，提示与冲突副本、双方课程、双端一致通过')
    const c = await page(chrome, 1440, 900)
    await click(c, '加载示例课表')
    const sample = await data(c)
    const choice = async (name) => {
      await click(c, '同步')
      await credentials(c)
      await click(c, '登录')
      await c.getByText('检测到本机与云端均有课表').waitFor()
      await shot(c, '首次登录选择')
      await click(c, name)
      await c.locator('dialog').waitFor({ state: 'hidden' })
    }
    await choice('取消登录')
    assert.deepEqual(await data(c), sample)
    await choice('合并两端课表（推荐）')
    await ready(c)
    await sync(a)
    assert.deepEqual(await data(c), await data(a))
    assert.equal((await data(c)).timetables.length, 3)
    const other = await page(edge, 390, 844)
    await click(other, '加载示例课表')
    await click(other, '同步')
    await credentials(other)
    await click(other, '登录')
    await click(other, '使用云端课表覆盖本机')
    await ready(other)
    assert.deepEqual(await data(other), await data(a))
    await logout(other, true)
    assert.equal((await data(other)).timetables.length, 0)
    log('首次取消零改动、合并 3 套、覆盖与退出清空本机均通过')
    assert(
      await a.evaluate(async () => {
        for (const k of await caches.keys())
          if ((await (await caches.open(k)).keys()).some((r) => r.url.includes('/api/'))) return false
        return true
      }),
    )
    const before = await data(a)
    writeFileSync(join(dir, 'sessions.json'), '[]')
    await click(a, '同步')
    await click(a, '立即同步')
    await button(a, '重新登录').waitFor()
    assert.deepEqual(await data(a), before)
    await shot(a, '会话过期')
    log('SW 无 API 缓存，吊销后 401 引导重新登录且保留本机')
  }
  assert.equal(errors, 0)
  log('通过 · 页面异常、非网络控制台错误、原生弹窗 0')
} finally {
  await chrome?.close()
  await edge?.close()
  if (server.exitCode === null)
    execFileSync('taskkill.exe', ['/pid', String(server.pid), '/t', '/f'], { windowsHide: true })
  rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
}
