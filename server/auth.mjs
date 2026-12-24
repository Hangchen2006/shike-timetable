import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { isIP } from 'node:net'
import { read, write, bundle, put, serial } from './syncStore.mjs'
import { ApiError, readBody } from './validate.mjs'

const derive = promisify(scrypt)
const hash = (token) => createHash('sha256').update(token).digest('hex')
const publicInfo = ({ id, username }) => ({ id, username })
const attempts = new Map()
const invite = process.env.SHIKE_INVITE_CODE
export const registration = process.env.SHIKE_ALLOW_REGISTER === '0' ? 'closed' : invite ? 'invite' : 'open'

function clientIp(req) {
  if (process.env.SHIKE_TRUST_PROXY === '1') {
    // 只支持一层可信代理。若代理追加转发链，最右一项才是它看到的来源。
    const real = req.headers['x-real-ip']?.trim()
    const forwarded = req.headers['x-forwarded-for']?.split(',').at(-1)?.trim()
    if (real && isIP(real)) return real
    if (forwarded && isIP(forwarded)) return forwarded
  }
  return req.socket.remoteAddress
}

function limit(key) {
  const now = Date.now()
  for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k)
  const entry = attempts.get(key) || { count: 0, until: now + 300000 }
  if (entry.count >= 10) throw new ApiError(429, '尝试次数过多，请 5 分钟后重试')
  return (code, msg) => {
    entry.count++
    attempts.set(key, entry)
    throw new ApiError(code, msg)
  }
}

async function authenticate(register, ip, body, sessions) {
  if (register && registration === 'closed') throw new ApiError(403, '当前服务器已关闭新用户注册')
  if (register && invite) {
    const key = 'invite/' + ip
    const fail = limit(key)
    const supplied = typeof body.inviteCode === 'string' ? body.inviteCode : ''
    if (!timingSafeEqual(Buffer.from(hash(supplied), 'hex'), Buffer.from(hash(invite), 'hex')))
      fail(403, '注册邀请码缺失或不正确')
    attempts.delete(key)
  }
  const { password, deviceName } = body
  const username = typeof body.username === 'string' ? body.username.trim() : ''
  if (
    !/^[\w.@-]{3,32}$/.test(username) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 64
  )
    throw new ApiError(400, '用户名需为 3–32 位字母、数字或 _.@-，密码需为 8–64 位')
  const key = ip + '/' + username.toLowerCase()
  const fail = limit(key)
  const users = await read('users', [])
  let user = users.find((u) => u.username.toLowerCase() === username.toLowerCase())
  if (register && user) fail(409, '用户名已被注册')
  const salt = user?.salt || randomBytes(16).toString('hex')
  const derived = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
  if (register) {
    user = { id: randomUUID(), username, salt, passwordHash: derived.toString('hex') }
    await write('users', [...users, user])
  } else if (!user || !timingSafeEqual(derived, Buffer.from(user.passwordHash, 'hex')))
    fail(401, '用户名或密码错误')
  attempts.delete(key)
  const token = randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + 30 * 86400000).toISOString()
  const revision = (await bundle(user.id)).revision
  await write('sessions', [
    ...sessions,
    {
      tokenHash: hash(token),
      userId: user.id,
      deviceName: typeof deviceName === 'string' ? deviceName.slice(0, 80) : '',
      expiresAt,
    },
  ])
  return [register ? 201 : 200, { user: publicInfo(user), token, expiresAt, revision }]
}

export async function api(req, path) {
  const route = req.method + ' ' + path
  const auth = ['POST /api/auth/register', 'POST /api/auth/login'].includes(route)
  if (
    !auth &&
    !['GET /api/auth/me', 'POST /api/auth/logout', 'GET /api/sync', 'PUT /api/sync'].includes(route)
  )
    throw new ApiError(404, '接口不存在')
  const body = auth || req.method === 'PUT' ? await readBody(req) : null
  return serial(async () => {
    const all = await read('sessions', [])
    const sessions = all.filter((s) => Date.parse(s.expiresAt) > Date.now())
    if (all.length !== sessions.length) await write('sessions', sessions)
    if (auth) return authenticate(path.endsWith('/register'), clientIp(req), body, sessions)
    const token = /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.authorization || '')?.[1]
    const digest = token && hash(token)
    const session = sessions.find((s) => s.tokenHash === digest)
    const user = session && (await read('users', [])).find((u) => u.id === session.userId)
    if (!user) throw new ApiError(401, '登录已过期或无效，请重新登录')
    if (route === 'POST /api/auth/logout') {
      await write(
        'sessions',
        sessions.filter((s) => s !== session),
      )
      return [200, { ok: true }]
    }
    const current = await bundle(user.id)
    if (route === 'GET /api/auth/me')
      return [200, { user: publicInfo(user), revision: current.revision, updatedAt: current.updatedAt }]
    return req.method === 'PUT' ? put(user.id, current, body) : [200, current]
  })
}
