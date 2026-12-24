import { mkdirSync, mkdtempSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync, spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import AdmZip from 'adm-zip'

const [zipPath, apkPath, outDir, serial = 'emulator-5598'] = process.argv.slice(2)
if (!zipPath || !apkPath || !outDir) {
  console.error('用法: node tests/swipe-week-android.mjs <候选ZIP> <Debug314 APK> <证据目录> [serial]')
  process.exit(1)
}
mkdirSync(outDir, { recursive: true })

const sdk = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA, 'ShikeBuildTools', 'sdk')
const adbExe = join(sdk, 'platform-tools', 'adb.exe')
const adb = (...args) =>
  execFileSync(adbExe, ['-s', serial, ...args], { windowsHide: true, maxBuffer: 16e6 }).toString().trim()
const shell = (cmd) => adb('shell', cmd)
const app = 'local.shike.timetable'
const logs = []
const note = (msg) => {
  console.log(msg)
  logs.push(msg)
  writeFileSync(join(outDir, 'Android15自测报告.txt'), logs.join('\n') + '\n')
}
const screencap = (name) => {
  writeFileSync(
    join(outDir, name + '.png'),
    execFileSync(adbExe, ['-s', serial, 'exec-out', 'screencap', '-p'], { windowsHide: true, maxBuffer: 16e6 }),
  )
}

async function setOnline(enable) {
  shell(
    enable
      ? 'cmd connectivity airplane-mode disable; svc wifi enable; svc data enable'
      : 'cmd connectivity airplane-mode enable; svc wifi disable; svc data disable',
  )
  for (let i = 0; i < 25; i++) {
    await sleep(1000)
    const active = /Active default network: \d+/.test(
      shell('dumpsys connectivity | grep Active.default.network'),
    )
    if (active === enable) return
  }
  throw Error('网络状态切换超时: ' + enable)
}

let browser, page, fwdPort, serverProc
const pageErrors = []

async function disconnect() {
  if (browser?.isConnected()) await browser.close()
  browser = undefined
  page = undefined
  if (fwdPort) {
    try {
      adb('forward', '--remove', 'tcp:' + fwdPort)
    } catch {
      /* ignore */
    }
    fwdPort = undefined
  }
}

async function launchApp() {
  await disconnect()
  shell('am force-stop ' + app)
  shell('am start -W -n ' + app + '/.MainActivity')
  await sleep(2800)
  const pid = shell('pidof ' + app)
  assert(pid, '无法获取应用 PID')
  fwdPort = adb('forward', 'tcp:0', 'localabstract:webview_devtools_remote_' + pid)
  browser = await chromium.connectOverCDP('http://127.0.0.1:' + fwdPort, { timeout: 20000, noDefaults: true })
  page = browser.contexts()[0].pages()[0]
  page.on('pageerror', (e) => pageErrors.push('pageerror: ' + e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') pageErrors.push('console: ' + m.text())
  })
  page.setDefaultTimeout(15000)
  await page.locator('.top').waitFor()
}

const version = (code) =>
  assert(
    shell('dumpsys package ' + app + ' | grep versionCode').includes('versionCode=' + code),
    '期望 versionCode=' + code,
  )

const readData = () => page.evaluate(() => JSON.parse(localStorage.timetable_studio_v1))

try {
  const release = shell('getprop ro.build.version.release')
  const avd = shell('getprop ro.boot.qemu.avd_name')
  note(`环境: Android ${release} AVD=${avd} (${serial})`)
  assert.equal(release, '15')

  if (shell('pm list packages ' + app)) {
    adb('uninstall', app)
  }
  adb('logcat', '-c')
  await setOnline(false)
  assert.equal(shell('settings get global airplane_mode_on'), '1')
  note('已切换飞行模式断网')

  // === 1. T69 飞行模式原地升级 Debug 313 -> 314 ===
  assert(adb('install', '-r', 'release/v0.9.0/拾课-v0.9.0-Android-Debug.apk').includes('Success'))
  version(313)
  await launchApp()
  await page.getByRole('button', { name: '加载示例课表', exact: true }).click()
  await page.locator('.schedule').waitFor()
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.locator('.bell-summary').click()
  await page.getByRole('button', { name: '第1节上课', exact: true }).click()
  await page.getByRole('button', { name: '+5分', exact: true }).click()
  await page.getByRole('button', { name: '+1分', exact: true }).click()
  await page.getByRole('button', { name: '完成', exact: true }).click()
  await page.getByRole('button', { name: '保存设置', exact: true }).click()
  const beforeUpgrade = await readData()
  assert.equal(beforeUpgrade.timetables[0].config.sectionTimes[0].startTime, '08:06')
  await sleep(1200)
  await disconnect()

  assert(adb('install', '-r', apkPath).includes('Success'))
  version(314)
  await launchApp()
  assert.deepEqual(await readData(), beforeUpgrade)
  note('T69 飞行模式原地升级 313 → 314 通过：14 门课与 08:06 自定义作息完整保留')

  // === 2. T68 全新安装飞行模式：原生触摸滑切日/周、边缘保护、28px 选周浮层、硬件返回键与冷重启 ===
  await disconnect()
  assert(adb('uninstall', app).includes('Success'))
  adb('logcat', '-c')
  assert(adb('install', '-r', apkPath).includes('Success'))
  version(314)
  await launchApp()
  assert(await page.evaluate(() => window.Capacitor.isNativePlatform()))

  // 监听访客模式下 CapacitorHttp 调用为 0
  await page.evaluate(() => {
    window.__httpCalls = 0
    const orig = window.Capacitor.nativePromise
    window.Capacitor.nativePromise = function (plugin, ...rest) {
      if (plugin === 'CapacitorHttp') window.__httpCalls++
      return orig.call(this, plugin, ...rest)
    }
  })

  await page.getByRole('button', { name: '加载示例课表', exact: true }).click()
  await page.locator('.day-panel').waitFor()
  const weekBtn = () => page.getByRole('button', { name: '选择周次', exact: true })
  assert.equal(await page.locator('.week-tools select').count(), 0)
  assert.match(await weekBtn().innerText(), /第 1 周/)

  // 物理触摸坐标转换辅助
  const metrics = await page.evaluate(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
    dpr: window.devicePixelRatio,
  }))
  const phys = (cssX, cssY) => [Math.round(cssX * metrics.dpr), Math.round(cssY * metrics.dpr)]
  const touchSwipe = async (x1, y1, x2, y2, ms = 240) => {
    const [px1, py1] = phys(x1, y1)
    const [px2, py2] = phys(x2, y2)
    shell(`input swipe ${px1} ${py1} ${px2} ${py2} ${ms}`)
    await sleep(650)
  }

  // 先点击周日（第 7 天），再真触控向左滑跨入第 2 周周一
  await page.locator('.date-strip button').nth(6).click()
  await sleep(250)
  const agendaBox = await page.locator('.agenda-swipe-stage').boundingBox()
  await touchSwipe(
    agendaBox.x + agendaBox.width * 0.8,
    agendaBox.y + 120,
    agendaBox.x + agendaBox.width * 0.18,
    agendaBox.y + 120,
  )
  assert.equal(await page.locator('dialog[open]').count(), 0, '原生触摸日视图滑动不应误弹详情')
  assert.match(await weekBtn().innerText(), /第 2 周/)
  assert.equal(await page.locator('.date-strip button').nth(0).getAttribute('aria-pressed'), 'true')

  // 屏幕最左边缘 <= 22px 保护：向右滑不触发应用切回上周（由系统手势处理或被应用忽略）
  await touchSwipe(8, agendaBox.y + 120, agendaBox.width * 0.7, agendaBox.y + 120)
  assert.match(await weekBtn().innerText(), /第 2 周/, '最左缘 8px 触摸不应被应用接管翻页')

  // 中间区域向右滑回到第 1 周周日
  await touchSwipe(
    agendaBox.x + agendaBox.width * 0.22,
    agendaBox.y + 120,
    agendaBox.x + agendaBox.width * 0.82,
    agendaBox.y + 120,
  )
  assert.match(await weekBtn().innerText(), /第 1 周/)
  assert.equal(await page.locator('.date-strip button').nth(6).getAttribute('aria-pressed'), 'true')
  note('T68 Android 15 日视图原生触摸跨周滑动（周日↔第2周周一）与左边缘保护通过')

  // 切周视图真触控左右滑切周
  await page.getByRole('button', { name: '周视图', exact: true }).click()
  await page.locator('.week-swipe-stage').waitFor()
  const weekBox = await page.locator('.week-swipe-stage').boundingBox()
  await touchSwipe(
    weekBox.x + weekBox.width * 0.82,
    weekBox.y + 180,
    weekBox.x + weekBox.width * 0.18,
    weekBox.y + 180,
  )
  assert.equal(await page.locator('dialog[open]').count(), 0)
  assert.match(await weekBtn().innerText(), /第 2 周/)
  await touchSwipe(
    weekBox.x + weekBox.width * 0.18,
    weekBox.y + 180,
    weekBox.x + weekBox.width * 0.82,
    weekBox.y + 180,
  )
  assert.match(await weekBtn().innerText(), /第 1 周/)
  note('T68 Android 15 周视图原生触摸左右滑切周且不误弹课程详情通过')

  // 打开四角圆润选周浮层，验证安全区留白、28px 四角圆润、系统截屏与硬件返回键
  await weekBtn().click()
  const sheet = page.locator('.week-picker-sheet')
  await sheet.waitFor()
  await sleep(300)
  const geo = await sheet.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      top: r.top,
      left: r.left,
      rightGap: window.innerWidth - r.right,
      bottomGap: window.innerHeight - r.bottom,
      radius: getComputedStyle(el).borderRadius,
      cellRadius: getComputedStyle(el.querySelector('.week-cell')).borderRadius,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }
  })
  assert(geo.top >= 11.9 && geo.left >= 11.9 && geo.rightGap >= 11.9 && geo.bottomGap >= 15.9, JSON.stringify(geo))
  assert.equal(geo.radius, '28px')
  assert.equal(geo.cellRadius, '16px')
  assert(geo.overflow <= 1)
  screencap('01-Android15-选周浮层浅色')

  // 硬件返回键优先仅关闭选周浮层，保持第 1 周且不弹「再按一次退出拾课」
  shell('input keyevent 4')
  await sheet.waitFor({ state: 'hidden' })
  assert.equal(await page.getByText('再按一次退出拾课').count(), 0)
  assert.match(await weekBtn().innerText(), /第 1 周/)

  // 切深色模式打开选周浮层系统截屏并选中第 6 周
  await page.getByRole('button', { name: '设置', exact: true }).click()
  await page.getByRole('button', { name: '深色', exact: true }).click()
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await weekBtn().click()
  await sheet.waitFor()
  await sheet.locator('.week-cell').nth(5).click()
  await sheet.waitFor({ state: 'hidden' })
  assert.match(await weekBtn().innerText(), /第 6 周/)
  await weekBtn().click()
  await sheet.waitFor()
  await sleep(300)
  screencap('02-Android15-选周浮层深色')
  shell('input keyevent 4')
  await sheet.waitFor({ state: 'hidden' })

  assert.equal(await page.evaluate(() => window.__httpCalls), 0, '访客模式下原生 HTTP 调用必须为 0')
  note(
    `T68 Android 15 选周浮层几何=${JSON.stringify(geo)}，硬件返回键仅关浮层，深色选周与访客 0 请求通过`,
  )

  // 强杀冷重启验证持久化
  const savedGuest = await readData()
  await launchApp()
  assert.deepEqual(await readData(), savedGuest)
  note('T68 Android 15 飞行模式强杀冷重启持久化通过')

  // === 3. 联网跨端同步回归 ===
  const tempRoot = mkdtempSync(join(tmpdir(), '拾课 安卓同步 (自测) '))
  new AdmZip(zipPath).extractAllTo(tempRoot)
  const serverDir = join(tempRoot, new AdmZip(zipPath).getEntries()[0].entryName.split('/')[0])
  serverProc = spawn('cmd.exe', ['/d', '/c', '启动课程表.bat'], {
    cwd: serverDir,
    windowsHide: true,
    env: {
      ...process.env,
      PORT: '0',
      SHIKE_NO_OPEN: '1',
      SHIKE_DATA_DIR: join(tempRoot, 'sync-data'),
    },
  })
  const hostUrl = await new Promise((resolve, reject) => {
    serverProc.stdout.on('data', (d) => {
      const m = String(d).match(/http:\/\/localhost:(\d+)/)
      if (m) resolve('http://10.0.2.2:' + m[1])
    })
    serverProc.on('exit', () => reject(Error('宿主同步服务启动失败')))
  })
  await setOnline(true)
  await sleep(1800)
  await page.getByRole('button', { name: '同步', exact: true }).click()
  await page.getByLabel('同步服务器地址').fill(hostUrl)
  await page.getByRole('button', { name: '测试连接', exact: true }).click()
  await page.getByText('连接成功').waitFor()
  await page.getByRole('button', { name: '注册账号', exact: true }).click()
  await page.getByLabel('用户名').fill('qa_v010')
  await page.getByLabel('密码', { exact: true }).fill('TestPass123!')
  await page.getByLabel('确认密码').fill('TestPass123!')
  await page.getByRole('button', { name: '注册并登录', exact: true }).click()
  await page.waitForFunction(() => {
    const s = JSON.parse(localStorage.timetable_sync_v1 || '{}')
    return s.username === 'qa_v010' && s.lastSyncedRevision >= 1 && !s.dirty
  })
  note('T68 Android 15 联网注册并经 CapacitorHttp 同步至宿主机服务通过（revision>=1, dirty=false）')

  const logcat = adb('logcat', '-d', '-v', 'brief', 'Capacitor/Console:E', 'AndroidRuntime:E', '*:S')
  assert(!/FATAL EXCEPTION|Uncaught|E\/Capacitor\/Console/.test(logcat), 'logcat 发现错误:\n' + logcat)
  assert.deepEqual(pageErrors, [], 'WebView 控制台错误: ' + pageErrors.join('; '))
  note('T68 logcat 零崩溃、WebView 零控制台/页面错误')
} finally {
  await disconnect()
  try {
    await setOnline(true)
  } catch {
    /* ignore */
  }
  if (serverProc && serverProc.exitCode === null) {
    execFileSync('taskkill.exe', ['/pid', String(serverProc.pid), '/t', '/f'], {
      windowsHide: true,
      stdio: 'ignore',
    })
  }
}
