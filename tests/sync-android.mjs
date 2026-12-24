import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'

// 只允许在本轮专用的一次性空模拟器中安装、重装和切换网络。
export async function androidTest({
  embedded,
  out,
  a,
  apk,
  url,
  inspect,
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
}) {
  const adb = (...args) =>
    execFileSync(join(process.env.ANDROID_HOME, 'platform-tools/adb.exe'), ['-s', 'emulator-5596', ...args], {
      windowsHide: true,
      maxBuffer: 16e6,
    })
      .toString()
      .trim()
  const shell = (s) => adb('shell', s)
  const app = 'local.shike.timetable'
  assert.equal(shell('getprop ro.boot.qemu.avd_name'), 'Picker090')
  assert.equal(shell('getprop ro.build.version.release'), '15')
  assert.equal(shell('pm list packages ' + app), '')
  const online = async (value) => {
    shell(
      value
        ? 'cmd connectivity airplane-mode disable; svc wifi enable; svc data enable'
        : 'cmd connectivity airplane-mode enable; svc wifi disable; svc data disable',
    )
    for (let i = 0; i < 25; i++) {
      await sleep(1000)
      if (
        /Active default network: \d+/.test(shell('dumpsys connectivity | grep Active.default.network')) ===
        value
      )
        return
    }
    throw Error('网络切换超时')
  }
  let p, browser, port
  const disconnect = async () => {
    if (browser?.isConnected()) await browser.close()
    if (port) {
      adb('forward', '--remove', 'tcp:' + port)
      port = undefined
    }
  }
  const start = async () => {
    await disconnect()
    shell('am force-stop ' + app)
    shell('am start -W -n ' + app + '/.MainActivity')
    await sleep(2700)
    const pid = shell('pidof ' + app)
    assert(pid)
    port = adb('forward', 'tcp:0', 'localabstract:webview_devtools_remote_' + pid)
    browser = await chromium.connectOverCDP('http://127.0.0.1:' + port, { timeout: 20000, noDefaults: true })
    p = browser.contexts()[0].pages()[0]
    inspect(p)
    p.setDefaultTimeout(22000)
    await p.locator('.top').waitFor()
  }
  const version = (n) =>
    assert(shell('dumpsys package ' + app + ' | grep versionCode').includes('versionCode=' + n))
  const install = (file) => assert(adb('install', '-r', file).includes('Success'))
  try {
    if (process.env.SHIKE_BELL_IMAGE) {
      adb('push', process.env.SHIKE_BELL_IMAGE, '/sdcard/Pictures/Practice080.png')
      shell(
        'am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Pictures/Practice080.png',
      )
    }
    adb('logcat', '-c')
    await online(false)
    if (!process.env.SHIKE_FRESH_ONLY) {
      if (process.env.SHIKE_APK_310) {
        install(process.env.SHIKE_APK_310)
        version(310)
        await start()
        await click(p, '加载示例课表')
        await click(p, '切换颜色')
        await click(p, '薄荷')
        await click(p, '高亮')
        await click(p, '完成')
        const before = await data(p)
        assert.equal(before.timetables[0].courses.length, 14)
        await sleep(4000)
        await disconnect()
        install(apk)
        version(313)
        await start()
        await p.locator('[data-treatment=bright] .day-panel').waitFor()
        assert.equal(
          await p.evaluate(() => document.documentElement.style.getPropertyValue('--tone').trim()),
          '#55e9b3',
        )
        assert.deepEqual(await data(p), before)
        await shot(p, '310升级313')
        console.log('Android 15 · 飞行模式 310 → 313，14 门课和薄荷高亮保留')
        await disconnect()
        assert(adb('uninstall', app).includes('Success'))
      }
      install('release/v0.8.0/拾课-v0.8.0-Android-Debug.apk')
      version(312)
      await start()
      await click(p, '加载示例课表')
      await click(p, '设置')
      await p.locator('.bell-times summary').click()
      await fill(p, '第1节上课', '07:43')
      await click(p, '保存设置')
      const previous = await data(p)
      assert.equal(previous.timetables[0].config.sectionTimes[0].startTime, '07:43')
      await sleep(1200)
      await disconnect()
      install(apk)
      version(313)
      await start()
      assert.deepEqual(await data(p), previous)
      assert.equal(shell('settings get global airplane_mode_on'), '1')
      await shot(p, '升级312至313')
      console.log('T64 飞行模式 312 → 313，含 07:43 的自定义作息与全部课程一致')
      await disconnect()
      assert(adb('uninstall', app).includes('Success'))
      install('release/v0.7.0/拾课-v0.7.0-Android-Debug.apk')
      version(311)
      await start()
      await click(p, '加载示例课表')
      const old = await data(p)
      assert.equal(old.timetables[0].courses.length, 14)
      await sleep(4000)
      await start()
      assert.deepEqual(await data(p), old)
      await disconnect()
      install(apk)
      version(313)
      await start()
      assert.deepEqual(await data(p), old)
      assert.equal(old.timetables[0].config.maxSections, 12)
      await shot(p, '升级313')
      console.log('Android 15 · 飞行模式原地升级 311 → 313，14 门课程逐字段保留')
      await click(p, '切换颜色')
      await click(p, '薄荷')
      await click(p, '高亮')
      await shot(p, '原生调色')
      shell('input keyevent 4')
      await p.locator('dialog').waitFor({ state: 'hidden' })
      await start()
      await p.locator('[data-treatment=bright] .day-panel').waitFor()
      assert.equal(
        await p.evaluate(() => document.documentElement.style.getPropertyValue('--tone').trim()),
        '#55e9b3',
      )
      assert.deepEqual(await data(p), old)
      console.log('薄荷高亮 · 原生返回键关闭，飞行模式冷启动保留颜色及原课表')
      await click(p, '设置')
      await click(p, '深色')
      await click(p, '关闭')
      await p.locator('[data-theme=dark] .day-panel').waitFor()
      for (const view of ['周视图', '日视图']) {
        await click(p, view)
        assert(
          await p.locator('button.today').evaluate((b) => {
            const style = getComputedStyle(b)
            return [style.backgroundColor, style.borderTopColor].every((v) => v === 'rgba(0, 0, 0, 0)')
          }),
        )
      }
      await shot(p, '原生深色')
      await start()
      await p.locator('[data-theme=dark] .day-panel').waitFor()
      assert.deepEqual(await data(p), old)
      if (process.env.SHIKE_BELL_IMAGE) {
        await p.locator('button.name').click()
        await fill(p, '新建课表', '新学期')
        await click(p, '新建课表')
        assert.equal((await data(p)).timetables[0].config.maxSections, 14)
        console.log('311 → 313 旧 12 节完整保留，新建第 2 套 14 节')
        await click(p, '设置')
        const choose = async () => {
          await click(p, '上传作息时间表截图')
          await sleep(1500)
          shell('uiautomator dump /sdcard/bell-ui.xml')
          const xml = shell('cat /sdcard/bell-ui.xml')
          const target = xml
            .split('<node ')
            .find((s) => /Practice080|:id\/icon_thumb|:id\/icon_thumbnail|:id\/thumbnail/.test(s))
          if (!target) throw Error('找不到练习图')
          const [x, y, x2, y2] = target
            .match(/bounds="([^"]+)"/)[1]
            .match(/\d+/g)
            .map(Number)
          shell('input tap ' + Math.floor((x + x2) / 2) + ' ' + Math.floor((y + y2) / 2))
          await p.locator('.bell progress').waitFor()
        }
        await choose()
        shell('input keyevent 4')
        await p.locator('dialog').waitFor({ state: 'hidden' })
        assert.equal((await data(p)).timetables[0].config.sectionTimes[0].startTime, '08:00')
        console.log('系统图片选择器，返回键取消，原作息未变')
        await click(p, '设置')
        await choose()
        await shot(p, '识别中')
        const result = p
          .locator('.bell-upload [role=status]')
          .filter({ hasText: '已从截图' })
          .or(p.locator('.bell > .warning'))
        await result.waitFor({ timeout: 95000 })
        console.log(await result.innerText())
        assert.match(await result.innerText(), /自动识别 14 节/)
        await shot(p, '识别完成')
        await click(p, '保存设置')
        const next = await data(p)
        assert.deepEqual(next.timetables[0].config.sectionTimes, (await import('./bell-images.mjs')).custom)
        await sleep(2000)
        await start()
        assert.deepEqual(await data(p), next)
        assert(
          !/FATAL EXCEPTION|Uncaught|E\/Capacitor\/Console/.test(
            adb('logcat', '-d', '-v', 'brief', 'Capacitor/Console:E', 'AndroidRuntime:E', '*:S'),
          ),
        )
        console.log('飞行模式系统选图、识别保存与冷重启逐节一致，logcat 崩溃和 JS 错误 0')
      }
      await disconnect()
      assert(adb('uninstall', app).includes('Success'))
    }
    adb('logcat', '-c')
    install(apk)
    version(313)
    await start()
    assert(await p.evaluate(() => window.Capacitor.isNativePlatform()))
    assert.equal(shell('settings get global airplane_mode_on'), '1')
    console.log(
      '系统飞行模式，活动网络无，WebView navigator.onLine =',
      await p.evaluate(() => navigator.onLine),
    )
    await click(p, '加载示例课表')
    await click(p, '设置')
    await fill(p, '学期名称（课表名）', '测试学期')
    await p.locator('.bell-summary').click()
    assert.equal(await p.locator('.time-pill').count(), 28)
    assert.equal(await p.locator('.bell-delete,.bell input[type=time]').count(), 0)
    assert((await p.locator('.time-pill').allInnerTexts()).every((v) => /^\d\d:\d\d$/.test(v)))
    await p.locator('.bell-summary').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await shot(p, '原生分组')
    await click(p, '第1节上课')
    const sheet = p.locator('.time-picker-sheet')
    const geo = await sheet.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return [
        innerWidth,
        innerHeight,
        r.left,
        r.top,
        innerWidth - r.right,
        innerHeight - r.bottom,
        getComputedStyle(el).borderRadius,
      ]
    })
    console.log('浮层视口、四边距与圆角', geo)
    assert(geo.slice(2, 6).every((x) => x >= 11.9) && geo[6] === '28px')
    // WebView 的 CDP 截图可能扭曲带渐变遮罩的滚动层，保留系统合成的画面。
    await sleep(400)
    writeFileSync(
      join(out, '系统微调.png'),
      execFileSync(
        join(process.env.ANDROID_HOME, 'platform-tools/adb.exe'),
        ['-s', 'emulator-5596', 'exec-out', 'screencap', '-p'],
        { windowsHide: true, maxBuffer: 16e6 },
      ),
    )
    const [x, y, d] = await p.getByRole('spinbutton', { name: '分钟' }).evaluate((el) => {
      const r = el.getBoundingClientRect()
      return [r.left + r.width / 2, r.top + r.height / 2, devicePixelRatio]
    })
    shell('input swipe ' + [x, y + 60, x, y - 30].map((v) => Math.round(v * d)).join(' ') + ' 450')
    await sleep(1400)
    const scrolled = await sheet.locator('.picker-nav small').innerText()
    assert(!scrolled.includes('08:00'), scrolled)
    console.log('原生触摸滚轮', scrolled)
    await click(p, '+1分')
    shell('input keyevent 4')
    await sheet.waitFor({ state: 'hidden' })
    assert.equal(await p.getByLabel('学期名称（课表名）').inputValue(), '测试学期')
    assert.equal(await p.getByLabel('第1节上课', { exact: true }).innerText(), '08:00')
    await click(p, '第1节上课')
    await p.getByRole('spinbutton', { name: '分钟' }).getByText('01', { exact: true }).click()
    await click(p, '+5分')
    await click(p, '完成')
    await click(p, '保存设置')
    await sleep(1300)
    await start()
    const guest = (await data(p)).timetables[0]
    assert.equal(guest.name, '测试学期')
    assert.equal(guest.config.sectionTimes[0].startTime, '08:06')
    console.log('T63 全新安装 24 小时制、返回保留学期名与原时刻、点选+步进保存及冷重启 08:06 通过')
    await p.locator('.top .name').click()
    await click(p, '删除测试学期')
    await click(p, '确认删除')
    await p.evaluate(() => {
      window.nativeSyncCount = 0
      const invoke = window.Capacitor.nativePromise
      window.Capacitor.nativePromise = function (plugin, ...rest) {
        if (plugin === 'CapacitorHttp') window.nativeSyncCount++
        return invoke.call(this, plugin, ...rest)
      }
    })
    await click(p, '同步')
    assert.equal(await p.getByLabel('同步服务器地址').isVisible(), !embedded)
    if (!embedded) await p.getByText(/当前为通用包/).waitFor()
    await shot(p, '原生登录')
    shell('input keyevent 4')
    await p.locator('dialog').waitFor({ state: 'hidden' })
    await click(p, '加载示例课表')
    await p.locator('.top .name').click()
    await click(p, '删除示例课表')
    await click(p, '确认删除')
    await sleep(900)
    assert.equal(await p.evaluate(() => window.nativeSyncCount), 0)
    console.log('全新安装 · 飞行模式访客返回键与增删示例课表，原生 HTTP 调用 0')
    await online(true)
    await sleep(2000)
    await click(p, '已有账号？登录同步课表')
    if (embedded) {
      assert(!(await p.getByLabel('同步服务器地址').isVisible()))
      assert(!/Wi-Fi|局域网|电脑服务/.test(await p.locator('dialog').innerText()))
    } else {
      await fill(p, '同步服务器地址', 'http://10.0.2.2:' + new URL(url).port)
      await click(p, '测试连接')
      await p.getByText('连接成功').waitFor()
    }
    await credentials(p)
    await click(p, '登录')
    await ready(p)
    assert.deepEqual(await data(p), original)
    assert.equal(await p.evaluate(() => window.nativeSyncCount), embedded ? 2 : 3)
    await click(p, '周视图')
    await shot(p, '原生20门')
    console.log(
      embedded ? '内置地址，仅用户名和密码登录，无探测请求' : '通用包测试连接、登录',
      'CapacitorHttp 拉取 20 门 / 14 节完整一致',
    )
    await click(p, '设置')
    await p.locator('.bell-summary').click()
    await click(p, '第1节上课')
    await click(p, '+5分')
    await click(p, '完成')
    await click(p, '保存设置')
    await ready(p)
    await sync(a)
    const edited = await data(a)
    assert.deepEqual(edited, await data(p))
    assert.equal(
      edited.timetables[0].config.sectionTimes[0].startTime,
      process.env.SHIKE_BELL_IMAGE ? '08:10' : '08:05',
    )
    console.log('T63 Android 上课时间 +5 分，电脑端课表和作息全量一致')
    await add(p, '原生新课')
    await ready(p)
    await sync(a)
    const courses = await data(a)
    assert.equal(courses.timetables[0].courses.length, 21)
    assert.deepEqual(courses, await data(p))
    console.log('Android 新建课程 → Chrome 21 门逐字段一致')
    await online(false)
    await start()
    assert.deepEqual(await data(p), courses)
    await edit(p, '飞行模式教室')
    await click(p, '同步')
    await p
      .getByText(/待同步/)
      .first()
      .waitFor()
    await shot(p, '飞行模式待同步')
    await click(p, '关闭')
    await sleep(3000)
    await start()
    assert(await p.evaluate(() => JSON.parse(localStorage.timetable_sync_v1).dirty))
    await online(true)
    await ready(p)
    await sync(a)
    assert.deepEqual(await data(a), await data(p))
    assert(JSON.stringify(await data(a)).includes('飞行模式教室'))
    await shot(p, '恢复联网')
    const logs = adb('logcat', '-d', '-v', 'brief', 'Capacitor/Console:E', 'AndroidRuntime:E', '*:S')
    assert(!/FATAL EXCEPTION|Uncaught|E\/Capacitor\/Console/.test(logs))
    console.log(
      '飞行模式冷启动保留 21 门，离线编辑再次冷启动 dirty 保留，重连自动补推一致。logcat 崩溃和 JS 错误 0',
    )
  } finally {
    await disconnect()
    await online(true)
  }
}
