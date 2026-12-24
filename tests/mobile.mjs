import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { selectWeek } from './week-input.mjs'

// 在生产包载入前注入测试替身，实际执行 Capacitor JS 分发逻辑，不连接真实手机。
function prepare(mode) {
  if (mode === 'standalone') {
    const media = window.matchMedia.bind(window)
    window.matchMedia = (query) => {
      const result = media(query)
      if (query === '(display-mode: standalone)') Object.defineProperty(result, 'matches', { value: true })
      return result
    }
  }
  if (mode === 'safari') {
    Object.defineProperty(navigator, 'userAgent', {
      value:
        'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
    })
  }
  if (mode !== 'android') return
  window.calls = []
  window.androidBridge = {}
  window.Capacitor = {
    PluginHeaders: Object.entries({
      App: ['addListener', 'exitApp', 'removeListener'],
      StatusBar: ['setStyle', 'setBackgroundColor'],
      Filesystem: ['writeFile'],
      ShikeDocuments: ['save'],
      Share: ['share'],
    }).map(([name, methods]) => ({
      name,
      methods: methods.map((m) => ({ name: m, rtype: m === 'addListener' ? 'callback' : 'promise' })),
    })),
    nativeCallback(plugin, method, options, callback) {
      if (options.eventName === 'backButton') window.pressBack = callback
      return '1'
    },
    async nativePromise(plugin, method, options) {
      window.calls.push({ plugin, method, options })
      if (method === 'writeFile') {
        if (window.failure === 'write') throw Error('ENOSPC')
        return { uri: 'file:///cache/' + options.path }
      }
      if (method === 'share' && window.failure === 'cancel') throw Error('Share canceled')
      if (method === 'save') return { saved: true }
      return {}
    },
  }
}

export async function checkMobile({ setup, root, out, report, manifest }) {
  assert.equal(manifest.id, '/')
  assert.equal(manifest.orientation, 'any')
  assert(manifest.icons.find((i) => i.purpose === 'maskable' && i.sizes === '512x512'))
  const requests = []
  let p
  const start = async (w, h, mode) => {
    p = await setup(w, h, true, async (page) => {
      await page.addInitScript(prepare, mode)
      if (mode === 'android') page.on('request', (r) => requests.push(new URL(r.url()).pathname))
    })
    await p.locator('.privacy').waitFor()
    await p.addStyleTag({ content: ':root {--safe-top: 38px; --safe-bottom: 26px}' })
  }
  const btn = (name, scope = p) => scope.getByRole('button', { name, exact: true })
  const click = (name, scope) => btn(name, scope).click()
  const label = (name) =>
    p.getByLabel(name, { exact: true }).or(p.getByRole('combobox', { name, exact: true }))
  const data = () => p.evaluate(() => JSON.parse(localStorage.getItem('timetable_studio_v1')))
  const shot = async (name) => p.screenshot({ path: join(out, name + '.png'), animations: 'disabled' })
  const hideToast = async () => {
    const toast = p.locator('.toast')
    if (await toast.isVisible()) await toast.click()
  }
  const overflow = async () =>
    assert.deepEqual(
      await p.evaluate(() =>
        [
          document.documentElement,
          ...document.querySelectorAll(
            'dialog,.body,.slot,.day-card,.shell,.tabs,dialog button,footer,nav,.install,.review',
          ),
        ]
          .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
          .map((e) => e.className),
      ),
      [],
    )
  const nav = async (name) => {
    await hideToast()
    if (p.viewportSize().width === 820) await click('更多操作')
    await click(name)
    await p.locator('dialog').waitFor()
  }
  const slot = (name) => p.locator('.slot').filter({ hasText: name })
  const load = async (file) => {
    await click('从教务导入')
    await click('文件导入')
    await p.locator('input[type=file]').setInputFiles(join(root, 'examples', file))
    await p.locator('.stats').waitFor()
    assert.equal(await p.locator('.review').count(), 4)
    await overflow()
  }
  await start(390, 844, 'browser')
  for (const [name, expected] of Object.entries({
    'apple-mobile-web-app-capable': 'yes',
    'mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-title': '拾课',
    'apple-mobile-web-app-status-bar-style': 'default',
  })) {
    assert.equal(await p.locator('meta[name="' + name + '"]').getAttribute('content'), expected)
  }
  assert.match(await p.locator('.privacy').innerText(), /当前浏览器/)
  await p.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    event.prompt = async () => {
      window.prompted = true
    }
    event.userChoice = Promise.resolve({ outcome: 'dismissed' })
    window.dispatchEvent(event)
    if (!event.defaultPrevented) throw Error('未拦截安装事件')
  })
  await nav('设置')
  await shot('T18-安装入口')
  await click('安装到桌面 / 主屏幕')
  assert(await p.evaluate(() => window.prompted))
  await p.getByText('已取消安装。').waitFor()
  await p.evaluate(() => window.dispatchEvent(new Event('appinstalled')))
  await p.getByText('已安装，请从桌面或应用列表打开拾课。').waitFor()
  await p.context().close()
  await start(820, 1180, 'safari')
  await nav('设置')
  assert.equal(await p.locator('.install li').count(), 2)
  assert.match(await p.locator('.install').innerText(), /添加到主屏幕/)
  await overflow()
  await shot('T18-iPad指引')
  await p.context().close()
  report(
    'T18',
    '独立应用 meta、manifest、maskable、安装请求与取消、安装完成和 iPad Safari 两步指引通过（模拟）',
  )

  for (const [w, h, file] of [
    [390, 844, 'sample-zhengfang.html'],
    [820, 1180, 'sample-list.csv'],
  ]) {
    await start(w, h, 'standalone')
    assert.match(await p.locator('.privacy').innerText(), /本机应用中/)
    assert.deepEqual(
      await p.evaluate(() => {
        const top = document.querySelector('.top')
        const bottom = document.querySelector('.bottom')
        return [
          getComputedStyle(top).paddingTop,
          getComputedStyle(bottom).paddingBottom,
          getComputedStyle(top).userSelect,
          getComputedStyle(document.documentElement).overscrollBehaviorY,
        ]
      }),
      ['38px', w === 390 ? '26px' : '0px', 'none', 'none'],
    )
    await shot('T19-' + w + '-首页')
    await nav('设置')
    assert.match(await p.locator('.install').innerText(), /当前已以独立应用方式运行/)
    assert.equal(
      await p
        .locator('dialog input')
        .first()
        .evaluate((e) => getComputedStyle(e).userSelect),
      'text',
    )
    await click('关闭')
    await load(file)
    await shot('T19-' + w + '-校对')
    await click('生成课程表')
    await p.locator('.schedule').waitFor()
    await hideToast()
    const original = await data()
    assert.equal(original.timetables[0].courses.length, 4)
    await selectWeek(p, 1)
    await click('日视图')
    await p.locator('.date-strip button').filter({ hasText: '周一' }).tap()
    await p.locator('.day-card').filter({ hasText: '高等数学' }).waitFor()
    await overflow()
    await click('周视图')
    await click('新建课程')
    await label('课程名称').fill('移动开发')
    await label('星期').selectOption('3')
    await click('保存课程')
    await hideToast()
    await slot('移动开发').tap()
    assert.equal(
      await p
        .locator('.detail p')
        .first()
        .evaluate((e) => getComputedStyle(e).userSelect),
      'text',
    )
    await click('编辑')
    await label('教室').fill('东楼 201')
    await click('保存课程')
    await hideToast()
    assert.match(await slot('移动开发').innerText(), /东楼 201/)
    await slot('移动开发').tap()
    await click('删除')
    const confirm = p.getByRole('alertdialog')
    await confirm.waitFor()
    await overflow()
    const bounds = await btn('确认删除', confirm).boundingBox()
    assert(bounds && bounds.y + bounds.height <= h - 26 && bounds.y >= 38)
    const description = await confirm.locator('p').boundingBox()
    const footer = await confirm.locator('footer').boundingBox()
    assert(description.y + description.height <= footer.y, '确认按钮遮挡风险说明')
    await shot('T15-' + w + '-确认')
    await click('取消', confirm)
    await click('删除')
    await click('确认删除', confirm)
    assert.deepEqual((await data()).timetables[0].courses, original.timetables[0].courses)
    await hideToast()
    await shot('T19-' + w + '-周表')
    for (const [name, extension] of [
      ['保存高清图片（PNG）', 'png'],
      ['导出日历（.ics）', 'ics'],
      ['导出同步包（.json）', 'json'],
    ]) {
      await nav('导出')
      await overflow()
      const [item] = await Promise.all([p.waitForEvent('download'), click(name)])
      assert(item.suggestedFilename().endsWith('.' + extension))
      const path = join(out, 'T19-' + w + '.' + extension)
      await item.saveAs(path)
      const raw = readFileSync(path)
      if (extension === 'png') assert.equal(raw.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
      if (extension === 'ics') assert.equal(raw.toString().match(/BEGIN:VEVENT/g).length, 35)
      if (extension === 'json') assert.deepEqual(JSON.parse(raw.toString()), await data())
    }
    report(
      'T19',
      w +
        '×' +
        h +
        ' 模拟独立窗口，安全区 38/26 px，' +
        file +
        ' 4 门，日周切换、增改删、取消、PNG/ICS 35 个日程/JSON、可复制详情和输入、布局检查通过',
    )
    await p.context().close()
  }

  await start(390, 844, 'android')
  const back = async () => {
    await p.evaluate(() => window.pressBack({ canGoBack: false }))
    await p.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
  }
  await nav('设置')
  await p.getByText(/独立应用离线运行中/).waitFor()
  await shot('T16-模拟安卓设置')
  await back()
  await load('sample-list.csv')
  await click('编辑高等数学')
  await label('课程名称').fill('不保存的修改')
  await back()
  await btn('编辑高等数学').waitFor()
  await back()
  await btn('下载标准 CSV 模板').waitFor()
  await click('下载标准 CSV 模板')
  await p.waitForFunction(() => window.calls.some((c) => c.method === 'share'))
  await click('保存模板到文件')
  await p.getByText('模板已保存到所选位置').waitFor()
  await back()
  await load('sample-list.csv')
  await click('生成课程表')
  await hideToast()
  const before = await data()
  await click('周视图')
  await slot('高等数学').tap()
  await click('编辑')
  await back()
  await click('删除')
  await back()
  await btn('删除').waitFor()
  await back()
  assert.equal(await p.locator('dialog').count(), 0)
  await nav('导出')
  await p.evaluate(() => {
    window.failure = 'write'
  })
  await click('导出同步包（.json）')
  await p.getByRole('alert').waitFor()
  assert.match(await p.getByRole('alert').innerText(), /剩余空间/)
  await shot('T16-模拟缓存不足')
  await p.evaluate(() => {
    window.failure = 'cancel'
  })
  await click('导出同步包（.json）')
  await p.getByText('已取消分享').waitFor()
  await p.evaluate(() => {
    window.failure = ''
  })
  for (const name of ['保存高清图片（PNG）', '导出日历（.ics）', '导出同步包（.json）']) {
    await nav('导出')
    await click(name)
    await p.getByText('已交给系统分享').waitFor()
    await nav('导出')
    await click('保存到文件')
    await click(name)
    await p.getByText('已保存到所选位置').waitFor()
  }
  assert.deepEqual(await data(), before)
  await hideToast()
  await back()
  await p.getByText('再按一次退出拾课').waitFor()
  await back()
  const events = await p.evaluate(() => window.calls)
  assert.deepEqual(
    events.filter((c) => c.method === 'share').map((c) => c.options.url.split('.').pop()),
    ['csv', 'json', 'png', 'ics', 'json'],
  )
  assert.equal(events.filter((c) => c.method === 'exitApp').length, 1)
  assert.deepEqual(
    events.filter((c) => c.method === 'save').map((c) => c.options.path.split('.').pop()),
    ['csv', 'png', 'ics', 'json'],
  )
  assert(events.some((c) => c.method === 'setStyle' && c.options.style === 'LIGHT'))
  assert(!requests.includes('/api/network-info'))
  assert.equal(await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0)
  report(
    'T16',
    '模拟 Android 桥接，状态栏 LIGHT、无 SW 与局域网请求，校对编辑/详情编辑/删除确认逐层返回，主页二次退出，CSV/PNG/ICS/JSON 缓存分享与保存到文件，写入失败与取消不改课表',
  )
  await p.context().close()
}
