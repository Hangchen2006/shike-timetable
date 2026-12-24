import type { AppStorageData } from '../types/schedule'
import type { CloudUserBundle, FirstSyncChoice, Session, SyncAccountState, SyncStatus } from '../types/sync'
import { HttpError, request } from '../platform/httpClient'
import { guest, loadAccount, normalizeUrl, persist } from './syncStore'
import { defaultCloudUrl, isCustomServer } from './syncConfig'
import { mergeBundles, mergeFirst } from './syncMerge'
import { now, store } from './sampleData'
import { decode, save } from './storage'

function checked(input: unknown) {
  const b = input as CloudUserBundle
  try {
    if (
      b.schemaVersion !== 1 ||
      !Number.isSafeInteger(b.revision) ||
      b.revision < 0 ||
      !b.deletedIds ||
      Array.isArray(b.deletedIds) ||
      typeof b.deletedIds !== 'object' ||
      Object.values(b.deletedIds).some((v) => !Number.isFinite(Date.parse(v)))
    )
      throw new Error()
    const data = decode(
      JSON.stringify({ schemaVersion: 1, activeTimetableId: b.activeTimetableId, timetables: b.timetables }),
    )
    return { data, cloud: b }
  } catch {
    throw new Error('服务器课表格式异常，本机课表已保留')
  }
}
export type Registration = 'open' | 'invite' | 'closed'
export async function testHealth(address: string) {
  const url = normalizeUrl(address)
  const info = await request<{
    ok: boolean
    service: string
    protocolVersion: number
    registration?: Registration
  }>(url, 'health')
  if (!info.ok || info.service !== 'shike-sync' || info.protocolVersion !== 1)
    throw new Error('该地址不是兼容的拾课同步服务')
  return { url, registration: info.registration ?? 'open' }
}
async function revoke(url: string, token: string) {
  if (navigator.onLine) await request(url, 'auth/logout', 'POST', token, {}).catch(() => {})
}

export class SyncClient {
  account = loadAccount()
  busy = false
  pending?: { session: Session; url: string; cloud: CloudUserBundle }
  private timer?: number
  private retryDelay = 3000
  private paused = false
  private deferred = false
  private listeners = new Set<() => void>()
  private version = 0
  snapshot = () => this.version
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  constructor(
    public data: AppStorageData,
    private apply: (d: AppStorageData) => void,
    private notify: (message: string) => void,
  ) {}
  private emit() {
    this.version++
    this.listeners.forEach((fn) => fn())
  }
  get status(): SyncStatus {
    const a = this.account
    if (!a.token) return a.lastError ? 'error' : 'guest'
    if (a.lastError && (!a.dirty || !/^(当前离线|无法连接)/.test(a.lastError))) return 'error'
    return a.dirty ? 'pending' : 'ok'
  }
  get label() {
    if (this.busy) return '同步中…'
    if (this.status === 'pending') return this.account.lastError ? '待同步（离线）' : '待同步'
    return { ok: '已同步', error: this.account.token ? '同步失败' : '请重新登录', guest: '未登录' }[
      this.status
    ]
  }
  private update(changes: Partial<SyncAccountState>) {
    const next = { ...this.account, ...changes }
    persist(next)
    this.account = next
    this.emit()
  }
  private replace(data: AppStorageData) {
    try {
      save(data)
    } catch {
      throw new Error('保存失败，请检查本机存储空间')
    }
    this.data = data
    this.apply(data)
  }
  changed(next: AppStorageData) {
    const prev = this.data
    this.data = next
    const a = this.account
    if (!a.token) return
    const deletedIds = { ...a.deletedIds }
    for (const t of prev.timetables) if (!next.timetables.some((v) => v.id === t.id)) deletedIds[t.id] = now()
    for (const t of next.timetables) delete deletedIds[t.id]
    try {
      this.update({
        dirty: true,
        deletedIds,
        lastError: navigator.onLine ? null : '当前离线，联网后自动补推',
      })
    } catch {
      this.account = { ...a, dirty: true, deletedIds, lastError: '无法保存同步状态，请检查存储空间' }
      this.emit()
    }
    window.clearTimeout(this.timer)
    this.retryDelay = 3000
    this.timer = window.setTimeout(this.syncNow, 800)
  }
  pause(value: boolean) {
    this.paused = value
    if (!value && this.deferred && !this.busy) void this.syncNow()
  }
  start() {
    const visible = () => {
      if (document.visibilityState === 'visible') void this.syncNow()
    }
    window.addEventListener('online', this.syncNow)
    document.addEventListener('visibilitychange', visible)
    void this.syncNow()
    return () => {
      window.removeEventListener('online', this.syncNow)
      document.removeEventListener('visibilitychange', visible)
      window.clearTimeout(this.timer)
    }
  }
  selectServer(address: string) {
    if (this.account.token || this.pending) throw new Error('请先退出登录再切换服务器')
    const serverUrl = normalizeUrl(address)
    this.update({ serverUrl, customServer: isCustomServer(serverUrl) })
  }
  async login(address: string, username: string, password: string, register: boolean, inviteCode?: string) {
    const url = normalizeUrl(address)
    const session = await request<Session>(url, register ? 'auth/register' : 'auth/login', 'POST', '', {
      username,
      password,
      deviceName: this.account.deviceId,
      ...(register && inviteCode ? { inviteCode } : {}),
    })
    if (!session.user?.id || typeof session.user.username !== 'string' || !session.token)
      throw new Error('登录响应无效，请检查服务器地址')
    try {
      const { cloud } = checked(await request(url, 'sync', 'GET', session.token))
      this.pending = { session, url, cloud }
      if (
        this.data.timetables.length &&
        (cloud.revision > 0 ||
          cloud.timetables.length ||
          (this.account.ownerId && this.account.ownerId !== session.user.id))
      ) {
        this.emit()
        return false
      }
      return await this.choose(this.data.timetables.length ? 'merge' : 'replace')
    } catch (error) {
      this.pending = undefined
      void revoke(url, session.token)
      throw error
    }
  }
  async choose(choice: FirstSyncChoice) {
    const { session, url, cloud } = this.pending!
    if (choice === 'cancel') {
      await revoke(url, session.token)
      this.pending = undefined
      this.emit()
      return false
    }
    const merge = choice === 'merge'
    const next = merge ? mergeFirst(this.data, cloud).data : checked(cloud).data
    this.replace(next)
    this.update({
      ...guest(url, this.account.deviceId, session.user.id),
      customServer: isCustomServer(url),
      username: session.user.username,
      token: session.token,
      lastSyncedRevision: cloud.revision,
      lastSyncedAt: merge ? null : now(),
      dirty: merge,
    })
    this.pending = undefined
    if (merge) await this.syncNow()
    this.notify(this.account.lastError || '已同步云端 ' + next.timetables.length + ' 套课表')
    return true
  }
  async logout(clear: boolean) {
    const { serverUrl, token, deviceId, ownerId } = this.account
    window.clearTimeout(this.timer)
    this.busy = true
    this.emit()
    try {
      await revoke(serverUrl, token)
      this.update(guest(defaultCloudUrl || serverUrl, deviceId, clear ? '' : ownerId))
      if (clear) this.replace(store())
      this.notify(clear ? '已退出并清空本机课表' : '已退出，本机课表已保留')
    } finally {
      this.busy = false
      this.emit()
    }
  }
  private stale(sent: AppStorageData) {
    if (this.paused || sent !== this.data) {
      this.deferred = true
      return true
    }
    return false
  }
  private async transfer() {
    const a = this.account
    const url = a.serverUrl
    if (!navigator.onLine) throw new Error('当前离线，联网后自动同步')
    if (!a.dirty) {
      const sent = this.data
      const { data, cloud } = checked(await request(url, 'sync', 'GET', a.token))
      if (this.stale(sent)) return
      if (cloud.revision < a.lastSyncedRevision) throw new Error('服务器版本较旧，请检查数据目录')
      if (cloud.revision > a.lastSyncedRevision) this.replace(data)
      this.update({ lastSyncedRevision: cloud.revision, lastSyncedAt: now(), lastError: null })
      return
    }
    for (let attempt = 0; attempt <= 2; attempt++) {
      const sent = this.data
      const { lastSyncedRevision, deletedIds } = this.account
      try {
        const { cloud } = checked(
          await request(url, 'sync', 'PUT', a.token, {
            ...sent,
            baseRevision: lastSyncedRevision,
            deletedIds,
          }),
        )
        const same = this.data === sent
        this.update({
          lastSyncedRevision: cloud.revision,
          lastSyncedAt: now(),
          dirty: !same,
          deletedIds: same ? {} : this.account.deletedIds,
          lastError: null,
        })
        if (!same) this.deferred = true
        return
      } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 409) throw error
        if (this.stale(sent)) return
        const { cloud } = checked(error.current)
        if (cloud.revision <= lastSyncedRevision) throw new Error('服务器版本异常，已保留本机课表')
        const merged = mergeBundles(sent, deletedIds, cloud)
        this.replace(merged.data)
        this.update({ lastSyncedRevision: cloud.revision, deletedIds: merged.deletedIds })
        if (merged.conflict) this.notify('检测到双端同时修改，已自动合并并保留冲突副本')
      }
    }
    throw new Error('云端频繁变动，已保留本机修改，请稍后重试')
  }
  syncNow = async () => {
    if (!this.account.token) return
    if (this.paused || this.busy) {
      this.deferred = true
      return
    }
    window.clearTimeout(this.timer)
    this.busy = true
    this.deferred = false
    this.emit()
    try {
      await this.transfer()
      this.retryDelay = 3000
    } catch (error) {
      const expired = error instanceof HttpError && error.status === 401
      const lastError = error instanceof Error ? error.message : '同步失败，请重试'
      const changes = expired ? { token: '', lastError } : { lastError }
      try {
        this.update(changes)
      } catch {
        this.account = { ...this.account, ...changes }
      }
      if (expired) this.notify(lastError)
      // 仅有 INTERNET 权限的 Android WebView 可能在飞行模式仍报告在线，恢复时也不会触发 online。
      if (error instanceof HttpError && (error.status === 0 || error.status >= 500)) {
        this.timer = window.setTimeout(this.syncNow, this.retryDelay)
        this.retryDelay = Math.min(60000, this.retryDelay * 2)
      }
    } finally {
      this.busy = false
      this.emit()
      if (this.deferred && !this.paused) void this.syncNow()
    }
  }
}
