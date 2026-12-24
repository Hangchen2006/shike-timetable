import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'

const [cwd, out] = process.argv.slice(2)
if (!cwd || !out) throw Error('请传入内置回环地址的 Web 解压目录和证据目录')
mkdirSync(out, { recursive: true })
const dir = mkdtempSync(join(tmpdir(), 'shike-cloud-'))
const port = process.env.SHIKE_TEST_CLOUD_PORT || '4257'
const origin = 'http://localhost:' + port
const target = 'http://127.0.0.1:' + port
const password = randomBytes(16).toString('hex')
let child, browser
async function launch(old) {
  child = spawn(process.execPath, ['server/server.mjs'], {
    cwd: old ? 'release/v0.4.0' : cwd,
    windowsHide: true,
    env: {
      ...process.env,
      PORT: port,
      SHIKE_NO_OPEN: '1',
      SHIKE_MODE: old ? 'local' : 'cloud',
      SHIKE_HOST: '127.0.0.1',
      SHIKE_DATA_DIR: dir,
      SHIKE_ALLOW_REGISTER: old ? '1' : '0',
    },
  })
  const [b] = await Promise.race([
    once(child.stdout, 'data'),
    once(child, 'exit').then(() => {
      throw Error('服务启动失败')
    }),
  ])
  assert(b.toString().includes(old ? origin : '云同步服务已启动 · 端口 ' + port))
}
async function stop() {
  if (child && child.exitCode === null && !child.killed) {
    const exit = once(child, 'exit')
    child.kill()
    await exit
  }
}

try {
  await launch(true)
  browser = await chromium.launch({ channel: 'chrome' })
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
  p.setDefaultTimeout(10000)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const state = () => p.evaluate(() => JSON.parse(localStorage.timetable_sync_v1))
  const screen = (name) => p.screenshot({ path: join(out, name + '.png') })
  const credentials = async () => {
    await p.getByLabel('用户名', { exact: true }).fill('migration_qa')
    await p.getByLabel('密码', { exact: true }).fill(password)
  }
  const ready = async () => {
    await p.locator('dialog').waitFor({ state: 'hidden' })
    await p.waitForFunction(() => JSON.parse(localStorage.timetable_sync_v1 || 'null')?.token)
  }
  await p.goto(origin)
  await click('同步')
  await click('注册账号')
  await credentials()
  await p.getByLabel('确认密码').fill(password)
  await click('注册并登录')
  await ready()
  const old = await state()
  assert.equal(old.serverUrl, origin)
  await stop()
  await launch(false)
  const res = p.waitForResponse((r) => r.url() === origin + '/api/sync' && r.status() === 200)
  await p.reload()
  await res
  assert((await state()).token === old.token)
  await click('同步')
  await p.getByText('已连接自定义服务器').waitFor()
  await screen('旧会话')
  await click('退出登录')
  await click('确认退出')
  await p.locator('dialog').waitFor({ state: 'hidden' })
  assert.equal((await state()).serverUrl, target)
  console.log('0.4.0 实际注册，0.8.0 同端口重启，旧会话仍向原服务同步，退出后切换默认地址')
  let calls = []
  p.on('request', (r) => {
    if (r.url().includes('/api/')) calls.push(r.url())
  })
  for (const address of ['', 'http://10.0.2.2:4173']) {
    await p.evaluate((url) => {
      const s = JSON.parse(localStorage.timetable_sync_v1)
      delete s.customServer
      s.serverUrl = url
      localStorage.timetable_sync_v1 = JSON.stringify(s)
    }, address)
    await p.reload()
    await click('同步')
    assert(!(await p.getByLabel('同步服务器地址').isVisible()))
    await p.locator('details summary').click()
    assert.equal(await p.getByLabel('同步服务器地址').inputValue(), target)
    await screen('高级设置')
    await p.locator('details summary').click()
    await click('关闭')
  }
  await click('同步')
  assert.deepEqual(calls, [])
  await click('注册账号')
  await p.getByText(/当前服务器已关闭新用户注册/).waitFor()
  assert.deepEqual(calls, [target + '/api/health'])
  assert(await p.getByRole('button', { name: '注册并登录' }).isDisabled())
  await screen('关闭注册')
  await click('返回登录')
  await credentials()
  await click('登录')
  await ready()
  assert.equal((await state()).serverUrl, target)
  await click('设置')
  await p.getByText('管理与切换课表').waitFor()
  assert.equal(await p.getByText('同一 Wi-Fi 访问').count(), 0)
  await screen('云端设置')
  console.log(
    '旧访客空地址 / 局域网地址均已迁移，打开首页及登录框请求 0，注册探测 1，关闭时禁用提交，已有账号可登录，设置无 Wi-Fi 卡片',
  )
} finally {
  await browser?.close()
  await stop()
  rmSync(dir, { recursive: true, force: true })
}
