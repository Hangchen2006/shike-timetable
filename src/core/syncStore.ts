import { defaultCloudUrl, resolvedDefaultUrl } from './syncConfig'
import { normalizeUrl } from './serverUrl'
import type { SyncAccountState } from '../types/sync'
import { id } from './sampleData'

export const syncKey = 'timetable_sync_v1'
export { normalizeUrl }
export function publicHttp(input: string) {
  try {
    const { hostname, protocol } = new URL(normalizeUrl(input))
    return (
      protocol === 'http:' &&
      !/^(localhost|\[::1\]|(?:127|10)\.\d+\.\d+\.\d+|(?:192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+)$/.test(
        hostname,
      )
    )
  } catch {
    return false
  }
}
export function guest(serverUrl = resolvedDefaultUrl(), deviceId = id(), ownerId = ''): SyncAccountState {
  return {
    schemaVersion: 1,
    serverUrl,
    deviceId,
    ownerId,
    username: '',
    token: '',
    lastSyncedRevision: 0,
    lastSyncedAt: null,
    dirty: false,
    deletedIds: {},
    lastError: null,
  }
}
export function loadAccount(): SyncAccountState {
  try {
    const s = JSON.parse(localStorage.getItem(syncKey) || 'null')
    if (
      s?.schemaVersion === 1 &&
      typeof s.token === 'string' &&
      typeof s.username === 'string' &&
      typeof s.deviceId === 'string' &&
      Number.isSafeInteger(s.lastSyncedRevision) &&
      s.lastSyncedRevision >= 0 &&
      typeof s.dirty === 'boolean' &&
      s.deletedIds &&
      typeof s.deletedIds === 'object' &&
      // 旧会话继续使用最初经 URL.origin 保存的原地址（包括带尾点的旧主机名）。
      ((s.serverUrl === '' && !s.token) ||
        (typeof s.serverUrl === 'string' &&
          /^https?:\/\//.test(s.serverUrl) &&
          new URL(s.serverUrl).origin === s.serverUrl))
    ) {
      if (!s.token && defaultCloudUrl && (!s.serverUrl || s.customServer !== true))
        s.serverUrl = defaultCloudUrl
      return s
    }
  } catch {
    /* 同步配置损坏时保留本地课表 */
  }
  return guest()
}
export function persist(s: SyncAccountState) {
  try {
    localStorage.setItem(syncKey, JSON.stringify(s))
  } catch {
    throw new Error('无法保存同步状态，请检查本机存储空间')
  }
}
