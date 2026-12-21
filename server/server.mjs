import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { resolve, extname, sep } from 'node:path'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const mime = {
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
  function send(status, body = '', type = 'text/plain; charset=utf-8') {
    res.writeHead(status, {
      'Content-Type': type,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    })
    res.end(req.method === 'HEAD' ? undefined : body)
  }
  if (!['GET', 'HEAD'].includes(req.method)) return send(405)
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    if (path === '/api/network-info')
      return send(200, JSON.stringify({ urls: addresses() }), 'application/json')
    const file = resolve(root, extname(path) ? '.' + path : 'index.html')
    const type = mime[extname(file)]
    if (!file.startsWith(resolve(root) + sep) || !type) return send(404)
    send(200, await readFile(file), type)
  } catch {
    send(404, '找不到文件')
  }
})

let port = Number(process.env.PORT || 4173)
const listen = () => server.listen(port, '0.0.0.0')
server.on('error', (e) => {
  if (['EADDRINUSE', 'EACCES'].includes(e.code) && port > 0 && port < 65535) {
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
  const url = 'http://localhost:' + port + '/'
  console.log('拾课 · 我的课程表\n本机访问  ' + url)
  for (const address of addresses()) console.log('同一 Wi-Fi  ' + address)
  console.log(
    '仅在可信网络使用。各设备独立保存数据，跨端请用 JSON 同步包。\n关闭此窗口或按 Ctrl+C 停止服务。',
  )
  if (process.platform === 'win32' && process.env.SHIKE_NO_OPEN !== '1') {
    const child = spawn('explorer.exe', [url], { detached: true, stdio: 'ignore', windowsHide: true })
    child.on('error', () => console.log('请在浏览器手动打开本机地址。'))
    child.unref()
  }
})
try {
  await readFile(resolve(root, 'index.html'))
  listen()
} catch {
  console.error('缺少 dist/index.html，请使用完整候选包或先运行 npm run build。')
  process.exitCode = 1
}
