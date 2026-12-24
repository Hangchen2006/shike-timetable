// @vitest-environment node
import { afterAll, beforeAll, expect, it } from 'vitest'
import { randomBytes, createHash } from 'node:crypto'
import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { request } from 'node:http'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { store, sample } from '../src/core/sampleData'
const dir = mkdtempSync(join(tmpdir(), '拾课 API (测试) '))
const password = randomBytes(16).toString('hex')
const file = (name: string) => join(dir, name + '.json')
let proc: ChildProcess, url: string
async function start(options: Record<string, string> = {}) {
  proc = spawn(process.execPath, ['--import', './signal.mjs', 'server/server.mjs'], {
    cwd: dir,
    env: {
      ...process.env,
      SHIKE_MODE: 'local',
      SHIKE_HOST: '127.0.0.1',
      SHIKE_ALLOW_REGISTER: '1',
      SHIKE_INVITE_CODE: '',
      SHIKE_TRUST_PROXY: '0',
      SHIKE_CORS_ORIGINS: '*',
      SHIKE_DATA_DIR: dir,
      PORT: '0',
      SHIKE_NO_OPEN: '1',
      ...options,
    },
    windowsHide: true,
  })
  url = await new Promise<string>((resolve, reject) => {
    proc.stdout!.on('data', (chunk) => {
      const match = chunk.toString().match(/(?:http:\/\/localhost:|云同步服务已启动 · 端口 )(\d+)/)
      if (match) resolve('http://127.0.0.1:' + match[1])
    })
    proc.once('exit', () => reject(Error('启动失败')))
  })
}
async function stop() {
  if (proc.exitCode === null) {
    const exit = once(proc, 'exit')
    proc.kill()
    await exit
  }
}
beforeAll(async () => {
  // Windows 下 child.kill 会直接终止进程。由测试进程在两个 PUT 都在途时触发 Node 的信号事件。
  writeFileSync(
    join(dir, 'signal.mjs'),
    [
      "import { subscribe } from 'node:diagnostics_channel'",
      'let count = 0',
      "subscribe('http.server.request.start', ({request}) => {",
      "  if (request.method === 'PUT' && process.env.TEST_SIGNAL && ++count === 2)",
      '    process.emit(process.env.TEST_SIGNAL)',
      '})',
    ].join('\n'),
  )
  mkdirSync(join(dir, 'server'))
  mkdirSync(join(dir, 'dist'))
  writeFileSync(join(dir, 'dist/index.html'), '<!doctype html>')
  for (const name of ['server', 'auth', 'syncStore', 'validate']) {
    const path = 'server/' + name + '.mjs'
    copyFileSync(path, join(dir, path))
  }
  await start()
})
afterAll(async () => {
  await stop()
  rmSync(dir, { recursive: true, force: true })
})
async function api(status: number, path: string, token = '', body?: object, method = body ? 'POST' : 'GET') {
  const r = await fetch(url + '/api/' + path, {
    method,
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    body: JSON.stringify(body),
  })
  expect(r.status).toBe(status)
  expect(r.headers.get('cache-control')).toBe('no-store')
  return r.json()
}
const creds = { username: 'alice_qa', password }
const table = sample()
const data = { ...store([table]), baseRevision: 0 }
it('健康检查、CORS、静态路径与方法限制', async () => {
  expect((await api(200, 'health')).protocolVersion).toBe(1)
  const r = await fetch(url + '/api/sync', { method: 'OPTIONS' })
  expect(r.status).toBe(204)
  expect(r.headers.get('access-control-allow-headers')).toContain('Authorization')
  expect((await fetch(url, { method: 'POST' })).status).toBe(405)
  const staticResponse = await fetch(url, { method: 'HEAD' })
  expect(staticResponse.headers.has('access-control-allow-origin')).toBe(false)
  expect(staticResponse.headers.get('content-security-policy')).toContain("connect-src 'self' https: http:")
  const code = await new Promise((resolve) =>
    request(url, { path: '/%2e%2e/server/server.mjs' }, (r) => {
      r.resume()
      resolve(r.statusCode)
    }).end(),
  )
  expect(code).toBe(404)
})
it('盐值与令牌摘要、会话隔离、账号隔离、重启持久化、过期吊销', async () => {
  await api(400, 'auth/register', '', { ...creds, username: '无效' })
  const a = await api(201, 'auth/register', '', creds)
  await api(409, 'auth/register', '', creds)
  const b = await api(200, 'auth/login', '', creds)
  const c = await api(201, 'auth/register', '', { ...creds, username: 'bob_qa' })
  const users = readFileSync(file('users'), 'utf8')
  const sessions = readFileSync(file('sessions'), 'utf8')
  expect([a.token, b.token, c.token, password].some((v) => (users + sessions).includes(v))).toBe(false)
  const [u, v] = JSON.parse(users)
  expect(!!u.salt && u.salt !== v.salt && u.passwordHash !== v.passwordHash).toBe(true)
  expect(JSON.parse(sessions)[0].tokenHash === createHash('sha256').update(a.token).digest('hex')).toBe(true)
  await api(401, 'sync')
  await api(200, 'auth/logout', a.token, {})
  await api(401, 'auth/me', a.token)
  await api(200, 'sync', b.token, data, 'PUT')
  expect((await api(200, 'sync', c.token)).timetables).toEqual([])
  await stop()
  await start()
  expect((await api(200, 'auth/me', b.token)).revision).toBe(1)
  expect((await api(200, 'sync', b.token)).timetables).toEqual([table])
  const list = JSON.parse(readFileSync(file('sessions'), 'utf8'))
  list[0].expiresAt = new Date(0).toISOString()
  writeFileSync(file('sessions'), JSON.stringify(list))
  await api(401, 'sync', b.token)
  expect(JSON.parse(readFileSync(file('sessions'), 'utf8'))).toHaveLength(1)
}, 20000)
it('并行提交只接受一个版本，删除记录限量限时', async () => {
  const { token } = await api(201, 'auth/register', '', { username: 'concurrent', password })
  const pair = await Promise.all(
    [1, 2].map(() =>
      fetch(url + '/api/sync', {
        method: 'PUT',
        body: JSON.stringify(data),
        headers: { Authorization: 'Bearer ' + token },
      }),
    ),
  )
  expect(pair.map((r) => r.status).sort()).toEqual([200, 409])
  expect((await pair.find((r) => r.status === 409)!.json()).current.timetables).toEqual([table])
  const deletedIds = Object.fromEntries(
    Array.from({ length: 210 }, (_, i) => ['x' + i, new Date(Date.now() - 10000).toISOString()]),
  )
  const result = await api(
    200,
    'sync',
    token,
    { ...store(), baseRevision: 1, deletedIds: { ...deletedIds, ancient: new Date(0).toISOString() } },
    'PUT',
  )
  expect(result.deletedIds[table.id]).toBeTruthy()
  expect(result.deletedIds.ancient).toBeUndefined()
  expect(Object.keys(result.deletedIds)).toHaveLength(200)
})
it('拒绝超限与非法课程、字段和配置，失败不写入', async () => {
  const { token } = await api(201, 'auth/register', '', { username: 'limits_qa', password })
  for (const t of [
    { ...table, config: null },
    { ...table, courses: [{ ...table.courses[0], weeks: [31] }] },
    { ...table, extra: 1 },
    { ...table, courses: Array.from({ length: 501 }, (_, i) => ({ ...table.courses[0], id: 'c' + i })) },
  ]) {
    await api(400, 'sync', token, { ...data, timetables: [t] }, 'PUT')
  }
  await api(
    400,
    'sync',
    token,
    {
      ...data,
      timetables: Array.from({ length: 51 }, (_, i) => ({ ...table, id: 't' + i })),
      activeTimetableId: 't0',
    },
    'PUT',
  )
  await api(413, 'sync', token, { long: 'x'.repeat(2097152) }, 'PUT')
  expect((await api(200, 'sync', token)).revision).toBe(0)
})
it('同 IP 同账号连续失败限流', async () => {
  for (let i = 0; i < 10; i++)
    await api(401, 'auth/login', '', { ...creds, password: randomBytes(10).toString('hex') })
  await api(429, 'auth/login', '', creds)
}, 30000)

const cloudEnv = { SHIKE_MODE: 'cloud', SHIKE_TRUST_PROXY: '1' }
it('云端隐藏网卡、邀请码与关闭注册、CORS 精确来源和原生来源、重启后旧账号可用', async () => {
  await stop()
  const inviteCode = randomBytes(12).toString('hex')
  await start({
    ...cloudEnv,
    SHIKE_INVITE_CODE: inviteCode,
    SHIKE_CORS_ORIGINS: 'https://sync.example.com, http://localhost:4173',
  })
  expect(await api(200, 'network-info')).toEqual({ urls: [] })
  expect(await api(200, 'health')).toEqual({
    ok: true,
    service: 'shike-sync',
    version: '0.10.0',
    protocolVersion: 1,
    registration: 'invite',
  })
  for (const origin of [
    'https://localhost',
    'https://sync.example.com',
    'http://localhost:4173',
    'https://other.example.com',
  ]) {
    const result = await fetch(url + '/api/sync', { method: 'OPTIONS', headers: { origin } })
    const allowed = !origin.includes('other')
    expect(result.status).toBe(allowed ? 204 : 403)
    expect(result.headers.get('access-control-allow-origin')).toBe(allowed ? origin : null)
  }
  const account = { username: 'invite_qa', password }
  await api(403, 'auth/register', '', account)
  await api(403, 'auth/register', '', { ...account, inviteCode: 'wrong' })
  const session = await api(201, 'auth/register', '', { ...account, inviteCode })
  expect(readFileSync(file('users'), 'utf8').includes(inviteCode)).toBe(false)
  await stop()
  await start({ ...cloudEnv, SHIKE_ALLOW_REGISTER: '0', SHIKE_INVITE_CODE: inviteCode })
  expect((await api(200, 'health')).registration).toBe('closed')
  await api(403, 'auth/register', '', { ...account, inviteCode })
  await api(200, 'sync', session.token)
  await api(200, 'auth/login', '', account)
  const other = spawn(process.execPath, ['server/server.mjs'], {
    cwd: dir,
    windowsHide: true,
    env: {
      ...process.env,
      ...cloudEnv,
      PORT: new URL(url).port,
      SHIKE_HOST: '127.0.0.1',
      SHIKE_DATA_DIR: dir,
    },
  })
  expect((await once(other, 'exit'))[0]).toBe(1)
}, 15000)

it.each(['0', '1'])(
  'SHIKE_TRUST_PROXY=%s 时限流按单层代理策略区分来源',
  async (trust) => {
    await stop()
    await start({ ...cloudEnv, SHIKE_TRUST_PROXY: trust })
    expect((await api(200, 'health')).registration).toBe('open')
    const attempt = async (forwarded: string, real = '') => {
      const r = await fetch(url + '/api/auth/login', {
        method: 'POST',
        headers: { 'X-Forwarded-For': forwarded, 'X-Real-IP': real },
        body: JSON.stringify({ username: 'proxy_test', password }),
      })
      await r.text()
      return r.status
    }
    for (let i = 0; i < 10; i++) expect(await attempt('192.0.2.1')).toBe(401)
    expect(await attempt('192.0.2.2, 192.0.2.1')).toBe(429)
    expect(await attempt('192.0.2.2', '192.0.2.1')).toBe(429)
    expect(await attempt('192.0.2.2')).toBe(trust === '1' ? 401 : 429)
  },
  30000,
)

it.each(['SIGINT', 'SIGTERM'])(
  '%s 关闭监听并等在途写入完成，重启后版本和课表一致',
  async (signal) => {
    await stop()
    await start({ ...cloudEnv, TEST_SIGNAL: signal })
    const sessions = await Promise.all(
      [1, 2].map((i) => api(201, 'auth/register', '', { username: signal + i, password })),
    )
    const exit = once(proc, 'exit')
    await Promise.all(sessions.map((s) => api(200, 'sync', s.token, data, 'PUT')))
    expect((await exit)[0]).toBe(0)
    await start(cloudEnv)
    for (const s of sessions)
      expect(await api(200, 'sync', s.token)).toMatchObject({ revision: 1, timetables: [table] })
  },
  15000,
)
