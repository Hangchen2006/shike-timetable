import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { resolve, extname, sep } from 'node:path'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { api, registration } from './auth.mjs'
import { ApiError } from './validate.mjs'
import { dataDir, drain } from './syncStore.mjs'

const cloud = process.env.SHIKE_MODE === 'cloud'
const desktopCloud = process.env.SHIKE_DESKTOP_CLOUD === '1'
const host = process.env.SHIKE_HOST || (desktopCloud ? '127.0.0.1' : '0.0.0.0')
const origins = new Set(
  (process.env.SHIKE_CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
)
const allowAll = !origins.size || origins.has('*')
origins.add('https://localhost')
const root = fileURLToPath(new URL('../dist/', import.meta.url))
const mime = {
  '.wasm': 'application/wasm',
  '.gz': 'application/octet-stream',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.bcmap': 'application/octet-stream',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}
const addresses = () =>
  Object.values(networkInterfaces())
    .flat()
    .filter((ip) => ip && ip.family === 'IPv4' && !ip.internal)
    .map((ip) => 'http://' + ip.address + ':' + port + '/')
const server = createServer(async (req, res) => {
  const isAPI = req.url.startsWith('/api/')
  const origin = req.headers.origin
  const denied = !allowAll && origin && !origins.has(origin)
  function send(status, body = '', type = 'text/plain; charset=utf-8') {
    if (!server.listening) res.setHeader('Connection', 'close')
    res.writeHead(status, {
      'Content-Type': type,
      'Cache-Control': isAPI ? 'no-store' : 'no-cache',
      ...(isAPI
        ? {
            Vary: 'Origin',
            ...(allowAll || (origin && !denied)
              ? { 'Access-Control-Allow-Origin': allowAll ? '*' : origin }
              : {}),
            'Access-Control-Allow-Headers': 'Content-Type, Authorization',
            'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
          }
        : {}),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https: http:; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    })
    res.end(req.method === 'HEAD' ? undefined : body)
  }
  const json = (status, value) => send(status, JSON.stringify(value), 'application/json; charset=utf-8')
  if (isAPI) {
    if (denied) return json(403, { error: '来源不在允许列表中' })
    if (req.method === 'OPTIONS') return send(204)
    const path = req.url.split('?')[0]
    if (req.method === 'GET' && path === '/api/health')
      return json(200, {
        ok: true,
        service: 'shike-sync',
        version: '0.10.0',
        protocolVersion: 1,
        registration,
      })
    if (req.method === 'GET' && path === '/api/network-info')
      return json(200, { urls: cloud || desktopCloud ? [] : addresses() })
    try {
      return json(...(await api(req, path)))
    } catch (error) {
      return error instanceof ApiError
        ? json(error.status, { error: error.message })
        : json(500, { error: '同步服务读写失败，请检查数据目录' })
    }
  }
  if (!['GET', 'HEAD'].includes(req.method)) return send(405)
  try {
    const path = decodeURIComponent(req.url.split('?')[0])
    if (!path.startsWith('/') || /[\\:\0]/.test(path) || path.split('/').includes('..')) return send(404)
    const file = resolve(root, extname(path) ? '.' + path : 'index.html')
    const type = mime[extname(file)]
    if (!file.startsWith(resolve(root) + sep) || !type) return send(404)
    send(200, await readFile(file), type)
  } catch {
    send(404, '找不到文件')
  }
})

let port = Number(process.env.PORT || 4173)
const listen = () => server.listen(port, host)
server.on('error', (e) => {
  if (!cloud && ['EADDRINUSE', 'EACCES'].includes(e.code) && port > 0 && port < 65535) {
    console.log('端口 ' + port + ' 不可用，正在尝试下一端口。不同端口使用独立的浏览器存储。')
    port++
    listen()
  } else {
    console.error('无法启动服务，请检查网络与端口设置。')
    process.exitCode = 1
  }
})
server.once('listening', () => {
  port = server.address().port
  let closing = false
  const shutdown = () => {
    if (closing) return
    closing = true
    setTimeout(() => process.exit(1), 5000).unref()
    server.close(async () => {
      await drain()
      process.exit(0)
    })
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
  if (cloud) {
    console.log('拾课云同步服务已启动 · 端口 ' + port)
    return
  }
  const url = 'http://localhost:' + port + '/'
  console.log('拾课 · 我的课程表\n本机访问  ' + url)
  if (desktopCloud) console.log('已内置同步地址。请直接登录拾课账号。按 Ctrl+C 可关闭本机页面服务。')
  else {
    for (const address of addresses()) console.log('同一 Wi-Fi  ' + address)
    console.log(
      '同步数据目录  ' +
        dataDir +
        '\n仅在可信网络使用。手机填写同一 Wi-Fi 地址，登录同一账号同步。HTTP 未加密，请勿暴露到公网。\n关闭此窗口或按 Ctrl+C 停止服务。',
    )
  }
  if (process.platform === 'win32' && process.env.SHIKE_NO_OPEN !== '1') {
    const child = spawn('explorer.exe', [url], { detached: true, stdio: 'ignore', windowsHide: true })
    child.on('error', () => console.log('请在浏览器手动打开本机地址。'))
    child.unref()
  }
})
try {
  await readFile(resolve(root, 'index.html'))
  if ((dataDir + sep).toLowerCase().startsWith(root.toLowerCase())) {
    console.error('同步数据目录不能位于 dist 内。')
    process.exitCode = 1
  } else listen()
} catch {
  console.error('缺少 dist/index.html，请使用完整候选包或先运行 npm run build。')
  process.exitCode = 1
}
