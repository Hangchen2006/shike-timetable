import { parseArgs } from 'node:util'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import AdmZip from 'adm-zip'
import { normalizeUrl } from '../src/core/serverUrl.ts'

function build() {
  const { values } = parseArgs({
    options: {
      url: { type: 'string' },
      'web-only': { type: 'boolean' },
      'allow-insecure-http': { type: 'boolean' },
    },
  })
  const url = normalizeUrl(values.url || '')
  const { hostname, protocol } = new URL(url)
  if (protocol === 'http:' && !['localhost', '127.0.0.1', '10.0.2.2'].includes(hostname)) {
    if (!values['allow-insecure-http'])
      throw Error('非本机地址请使用 HTTPS。仅在明确接受明文风险的临时测试中添加 --allow-insecure-http。')
    console.warn('警告：HTTP 会明文传输密码和课表，请勿使用真实数据。')
  }
  mkdirSync('candidate', { recursive: true })
  const dest = mkdtempSync(join('candidate', 'cloud-'))
  const env = { ...process.env, VITE_SYNC_SERVER_URL: url, SHIKE_CANDIDATE_DIR: dest }
  function run(cmd, args) {
    const result = spawnSync(cmd, args, { env, stdio: 'inherit', windowsHide: true })
    if (result.status !== 0) throw result.error || Error('构建步骤失败，请检查上方输出')
  }
  const windows = process.platform === 'win32'
  run(windows ? 'cmd.exe' : 'npm', windows ? ['/d', '/c', 'npm.cmd run build'] : ['run', 'build'])
  const main = readFileSync('dist/index.html', 'utf8').match(/src="\/(assets\/[^"]+\.js)"/)?.[1]
  if (!main || !readFileSync(join('dist', main)).includes(url)) throw Error('前端入口未写入目标地址')
  run(process.execPath, ['scripts/candidate.mjs'])
  if (!values['web-only']) {
    // 同步刚刚验证过的同一份 dist，避免二次 Vite 构建。
    run(process.execPath, ['node_modules/@capacitor/cli/bin/capacitor', 'sync', 'android'])
    run(process.execPath, ['scripts/verify-android.mjs'])
    run(process.execPath, ['scripts/build-apk.mjs'])
  }
  console.log('内置同步地址 ' + url)
  for (const ext of values['web-only'] ? ['.zip'] : ['.zip', '.apk']) {
    const name = readdirSync(dest).find((n) => n.endsWith(ext))
    if (!name) throw Error('缺少候选文件 ' + ext)
    const path = join(dest, name)
    const bytes = readFileSync(path)
    const zip = new AdmZip(bytes)
    if (
      zip
        .getEntries()
        .some((e) => /(^|\/)(sync-data|bundles|users\.json|sessions\.json|\.env)(\/|$)/i.test(e.entryName))
    )
      throw Error('候选包包含私有数据路径，请勿分发')
    const prefix = ext === '.apk' ? 'assets/public/' : zip.getEntries()[0].entryName.split('/')[0] + '/dist/'
    if (!zip.readFile(prefix + main)?.equals(readFileSync(join('dist', main))))
      throw Error('包内入口校验失败')
    console.log(path + '\nSHA-256 ' + createHash('sha256').update(bytes).digest('hex'))
  }
}

try {
  build()
} catch (error) {
  console.error('云端打包失败：' + (error.code?.startsWith('ERR_PARSE_ARGS') ? '参数无效' : error.message))
  console.error('用法：npm run build:cloud -- --url https://sync.example.com [--web-only]')
  process.exitCode = 1
}
