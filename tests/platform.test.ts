import { afterEach, expect, it, vi } from 'vitest'
import { Capacitor } from '@capacitor/core'
import { Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { App } from '@capacitor/app'
import { StatusBar } from '@capacitor/status-bar'
import { exportFile } from '../src/platform/exportFile'
import { backHandler, connectAndroid, setStatusBar } from '../src/platform/nativeHooks'
import { networkAddresses, platformKind, registerOfflineCache } from '../src/platform/runtime'
import { key, load } from '../src/core/storage'
import { sync } from '../src/exporters/jsonSync'
import { sample, store } from '../src/core/sampleData'

const saveDocument = vi.hoisted(() => vi.fn())
vi.mock('@capacitor/core', () => ({
  registerPlugin: () => ({ save: saveDocument }),
  Capacitor: { getPlatform: vi.fn(() => 'android'), isNativePlatform: () => true },
}))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Filesystem: { writeFile: vi.fn() },
}))
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }))
vi.mock('@capacitor/app', () => ({ App: { exitApp: vi.fn(async () => {}), addListener: vi.fn() } }))
vi.mock('@capacitor/status-bar', () => ({
  Style: { Light: 'LIGHT', Dark: 'DARK' },
  StatusBar: { setStyle: vi.fn(async () => {}), setBackgroundColor: vi.fn(async () => {}) },
}))
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

it('选择保存到文件时不依赖分享目标，分别处理保存、取消和失败', async () => {
  vi.mocked(Filesystem.writeFile).mockResolvedValue({ uri: 'file:///cache/shike/test.json' })
  const save = () => exportFile('备份.json', new Blob(['{}']), true)
  saveDocument
    .mockResolvedValueOnce({ saved: true })
    .mockResolvedValueOnce({ saved: false })
    .mockRejectedValueOnce(Error('read-only'))
  expect(await save()).toBe('saved')
  expect(saveDocument).toHaveBeenCalledWith({ path: vi.mocked(Filesystem.writeFile).mock.calls[0][0].path })
  expect(await save()).toBe('cancelled')
  await expect(save()).rejects.toThrow('目标位置')
  expect(Share.share).not.toHaveBeenCalled()
})

it.each(['png', 'ics', 'json', 'csv'])('原生 %s 导出保留字节，清洗路径并传递缓存 URI', async (ext) => {
  const uri = 'file:///cache/shike/1/课表.' + ext
  vi.mocked(Filesystem.writeFile).mockResolvedValueOnce({ uri })
  const raw = new Uint8Array([0, 255, 1, 42])
  expect(await exportFile('../课:表?*.' + ext, new Blob([raw]))).toBe('shared')
  const options = vi.mocked(Filesystem.writeFile).mock.calls[0][0]
  expect(options).toMatchObject({
    directory: 'CACHE',
    recursive: true,
    data: Buffer.from(raw).toString('base64'),
  })
  expect(options.path).toMatch(/^shike\/\d+\/_课_表__\.\w+$/)
  expect(Share.share).toHaveBeenCalledWith({
    url: uri,
    title: '_课_表__.' + ext,
    dialogTitle: '保存或分享课表',
  })
})

it('分享取消与写入、分享出错分别反馈，保留原数据', async () => {
  const before = JSON.stringify(store([sample()]))
  localStorage.setItem(key, before)
  const file = () => exportFile('备份.json', new Blob([before]))
  vi.mocked(Filesystem.writeFile).mockRejectedValueOnce(Error('space'))
  await expect(file()).rejects.toThrow('剩余空间')
  expect(Share.share).not.toHaveBeenCalled()
  vi.mocked(Filesystem.writeFile).mockResolvedValue({ uri: 'file:///cache/test.json' })
  vi.mocked(Share.share)
    .mockRejectedValueOnce(Error('Share canceled'))
    .mockRejectedValueOnce(Error('unavailable'))
  expect(await file()).toBe('cancelled')
  await expect(file()).rejects.toThrow('分享面板')
  expect(localStorage.getItem(key)).toBe(before)
})

it('T28 离线设置不访问局域网接口，恢复联网后可再次查询', async () => {
  vi.mocked(Capacitor.getPlatform).mockReturnValueOnce('web').mockReturnValueOnce('web')
  vi.stubGlobal('navigator', { onLine: false })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: true, json: async () => ({ urls: ['http://localhost/'] }) })),
  )
  expect(await networkAddresses()).toEqual([])
  expect(fetch).not.toHaveBeenCalled()
  vi.stubGlobal('navigator', { onLine: true })
  expect(await networkAddresses()).toEqual(['http://localhost/'])
  expect(fetch).toHaveBeenCalledOnce()
})

it('Android 无 SW 注册、无局域网请求，使用浅色状态栏并解绑监听', async () => {
  const register = vi.fn()
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('navigator', { serviceWorker: { register } })
  vi.stubGlobal('fetch', vi.fn())
  expect(platformKind()).toBe('android-app')
  await registerOfflineCache(true)
  expect(await networkAddresses()).toEqual([])
  expect(register).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
  const remove = vi.fn()
  vi.mocked(App.addListener).mockResolvedValueOnce({ remove })
  const disconnect = connectAndroid(() => false, vi.fn())
  setStatusBar(false)
  expect(StatusBar.setStyle).toHaveBeenCalledWith({ style: 'LIGHT' })
  setStatusBar(true)
  expect(StatusBar.setBackgroundColor).toHaveBeenCalledWith({ color: '#111415' })
  expect(StatusBar.setStyle).toHaveBeenCalledWith({ style: 'DARK' })
  expect(App.addListener).toHaveBeenCalledWith('backButton', expect.any(Function))
  disconnect?.()
  await vi.waitFor(() => expect(remove).toHaveBeenCalledOnce())
})

it('先逐层返回，超过 2 秒重新提示，2 秒内连续返回才退出', () => {
  const layers = ['校对', '编辑', '确认']
  const notify = vi.fn()
  const back = backHandler(() => !!layers.pop(), notify)
  back()
  expect(layers).toEqual(['校对', '编辑'])
  back()
  back()
  expect(notify).not.toHaveBeenCalled()
  const clock = vi.spyOn(performance, 'now').mockReturnValue(10)
  back()
  expect(notify).toHaveBeenCalledWith('再按一次退出拾课')
  clock.mockReturnValue(2011)
  back()
  expect(notify).toHaveBeenCalledTimes(2)
  expect(App.exitApp).not.toHaveBeenCalled()
  clock.mockReturnValue(4010)
  back()
  expect(App.exitApp).toHaveBeenCalledOnce()
})

it('浏览器不绑定原生事件，存储键与 v1 兼容', () => {
  vi.mocked(Capacitor.getPlatform).mockReturnValueOnce('web')
  expect(connectAndroid(() => false, vi.fn())).toBeUndefined()
  expect(App.addListener).not.toHaveBeenCalled()
  const previous = store([sample()])
  expect(previous.schemaVersion).toBe(1)
  const raw = JSON.stringify(previous)
  localStorage.setItem('timetable_studio_v1', raw)
  expect(load().data).toEqual(previous)
  expect(sync(raw)).toEqual(previous)
})
