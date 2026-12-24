import { afterEach, expect, it, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import { store } from '../src/core/sampleData'

const cloud = 'https://sync.example.com'
const local = 'http://10.0.2.2:4173'
async function config(url = '', native = false) {
  vi.resetModules()
  vi.stubEnv('VITE_SYNC_SERVER_URL', url)
  vi.doMock('../src/platform/runtime', () => ({ isNativeApp: () => native }))
  return import('../src/core/syncConfig')
}
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.doUnmock('../src/platform/runtime')
  localStorage.clear()
  vi.resetModules()
})

it('通用包 Web 同源、Android 不猜地址、内置地址统一规范化', async () => {
  expect((await config()).resolvedDefaultUrl()).toBe(location.origin)
  expect((await config('', true)).resolvedDefaultUrl()).toBe('')
  expect((await config(' HTTPS://SYNC.EXAMPLE.COM:443/ ', true)).defaultCloudUrl).toBe(cloud)
  expect((await config(cloud)).resolvedDefaultUrl()).toBe(cloud)
})

it('旧访客迁移保留设备和数据归属，测试过的地址可记住并恢复默认', async () => {
  const { isCustomServer } = await config(cloud, true)
  const { persist, guest, loadAccount } = await import('../src/core/syncStore')
  const { SyncClient } = await import('../src/core/syncClient')
  for (const url of ['', local, 'https://old.example.com']) {
    const old = guest(url, 'device', 'owner')
    persist(old)
    expect(loadAccount()).toEqual({ ...old, serverUrl: cloud })
  }
  const c = new SyncClient(store(), vi.fn(), vi.fn())
  c.selectServer(local)
  expect(isCustomServer(loadAccount().serverUrl)).toBe(true)
  c.selectServer(cloud)
  expect(isCustomServer(loadAccount().serverUrl)).toBe(false)
})

it('旧会话只发往原地址，退出后恢复默认，不允许带会话切换地址', async () => {
  await config(cloud)
  const { persist, guest, loadAccount } = await import('../src/core/syncStore')
  const { SyncClient } = await import('../src/core/syncClient')
  const old = { ...guest(local), token: crypto.randomUUID(), username: 'test_qa' }
  persist(old)
  const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }))
  vi.stubGlobal('fetch', fetch)
  const c = new SyncClient(store(), vi.fn(), vi.fn())
  expect(c.account).toEqual(old)
  expect(() => c.selectServer(cloud)).toThrow('退出')
  await c.logout(false)
  expect(fetch.mock.calls[0][0]).toBe(local + '/api/auth/logout')
  expect(loadAccount()).toMatchObject({ token: '', serverUrl: cloud })
})

it('无 registration 的旧健康接口保持开放，未知服务拒绝连接', async () => {
  const { testHealth } = await import('../src/core/syncClient')
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ ok: true, protocolVersion: 1, service: 'shike-sync' }))
    .mockResolvedValueOnce(Response.json({ ok: true }))
  vi.stubGlobal('fetch', fetch)
  expect((await testHealth(local)).registration).toBe('open')
  await expect(testHealth(local)).rejects.toThrow('兼容')
})

it.each([
  'bad',
  'ftp://example.com',
  'https://x@y',
  'https://example.com/path',
  'https://example.com?x',
  'https://example.com:0',
  'https://-bad.example.com',
  'http://example.com',
  'http://192.168.1.5:4173',
])('内置地址脚本拒绝 %s，构建前非零退出', (url) => {
  const r = spawnSync(process.execPath, ['scripts/build-cloud.mjs', '--url', url, '--web-only'], {
    encoding: 'utf8',
    windowsHide: true,
  })
  expect(r.status).toBe(1)
  expect(r.stderr).toContain(url.startsWith('http:') ? '--allow-insecure-http' : '有效的同步服务器根地址')
})
