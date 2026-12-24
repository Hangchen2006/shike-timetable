import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import AdmZip from 'adm-zip'
import { doctor, gradle, windows } from './android-doctor.mjs'

function verify(apk, env, tools) {
  const zip = new AdmZip(apk)
  for (const key of [
    'AndroidManifest.xml',
    'classes.dex',
    'assets/public/index.html',
    'assets/capacitor.config.json',
    'assets/capacitor.plugins.json',
  ]) {
    assert(zip.getEntry(key)?.header.size, 'APK 缺少 ' + key)
  }
  const files = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  for (const file of files) {
    const path = join(file.parentPath, file.name)
    const key = 'assets/public/' + path.slice(5).replaceAll('\\', '/')
    assert(zip.readFile(key)?.equals(readFileSync(path)), key + ' 内容不符')
  }
  const options = { env, windowsHide: true, encoding: 'utf8' }
  execFileSync('java', ['-jar', join(tools, 'lib/apksigner.jar'), 'verify', '--verbose', apk], options)
  const info = execFileSync(join(tools, windows ? 'aapt.exe' : 'aapt'), ['dump', 'badging', apk], options)
  assert(info.includes("package: name='local.shike.timetable'"))
  const version = JSON.parse(readFileSync('package.json', 'utf8')).version
  assert(info.includes("versionName='" + version + "'"))
  assert(info.includes("versionCode='314'"))
  assert(info.includes("launchable-activity: name='local.shike.timetable.MainActivity'"))
  const permissions = [...info.matchAll(/uses-permission: name='([^']+)'/g)].map((m) => m[1])
  assert(
    permissions.every((p) =>
      [
        'android.permission.INTERNET',
        'local.shike.timetable.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION',
      ].includes(p),
    ),
    '发现额外权限 ' + permissions,
  )
  console.log(
    'APK 签名校验成功 · 包名、版本、启动入口、Manifest、classes.dex、内置资源 ' +
      files.length +
      '/' +
      files.length +
      ' 通过',
  )
  console.log('权限  ' + permissions.join(', '))
}

function build() {
  const { env, buildTools } = doctor()
  const unsafe = (path) => /[^\x21-\x7e]/.test(path)
  const isolated = unsafe(process.cwd())
  let base, temp
  try {
    let cwd = resolve('android')
    if (isolated) {
      base = [
        tmpdir(),
        env.LOCALAPPDATA,
        process.env.SystemRoot && join(process.env.SystemRoot, 'Temp'),
      ].find((p) => p && !unsafe(p) && existsSync(p))
      if (!base) throw Error('请将 TEMP 设为纯英文且不含空格的可写目录后再试')
      temp = mkdtempSync(join(base, 'shike-android-'))
      cwd = join(temp, 'android')
      const copy = (path) =>
        cpSync(path, join(temp, path), {
          recursive: true,
          filter: (src) => !['.gradle', '.idea', 'build', 'local.properties'].includes(basename(src)),
        })
      copy('android')
      // capacitor.settings.gradle 引用同级 node_modules 内的五个 Gradle 模块。
      const settings = readFileSync('android/capacitor.settings.gradle', 'utf8')
      for (const [, path] of settings.matchAll(
        /new File\('\.\.\/(node_modules\/@capacitor\/[\w-]+\/(?:android|capacitor))'\)/g,
      ))
        copy(path)
      console.log('检测到中文或空格路径，已镜像到独立 ASCII 临时目录')
    }
    const result = gradle(cwd, env, ['assembleDebug', '--console=plain', '--max-workers=4'], 'inherit')
    if (result.status !== 0) throw result.error || Error('Gradle 构建失败，未发布 APK')
    const apk = join(cwd, 'app/build/outputs/apk/debug/app-debug.apk')
    verify(apk, env, buildTools)
    const version = JSON.parse(readFileSync('package.json', 'utf8')).version
    const data = readFileSync(apk)
    const sha = createHash('sha256').update(data).digest('hex')
    const dest = process.env.SHIKE_CANDIDATE_DIR || 'candidate'
    mkdirSync(dest, { recursive: true })
    const output = join(dest, '拾课-v' + version + '-debug-' + sha.slice(0, 12) + '.apk')
    if (!existsSync(output)) writeFileSync(output, data, { flag: 'wx' })
    assert(readFileSync(output).equals(data))
    console.log('Android 调试候选包 ' + output + ' · ' + data.length + ' 字节\nSHA-256 ' + sha)
  } finally {
    if (temp && dirname(temp) === resolve(base) && /^shike-android-[a-zA-Z0-9]{6}$/.test(basename(temp))) {
      rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 })
    }
  }
}
try {
  build()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
