import type { AppStorageData } from './schedule'
export type Deleted = Record<string, string>
export interface SyncAccountState {
  schemaVersion: 1
  serverUrl: string
  customServer?: boolean
  username: string
  token: string
  deviceId: string
  ownerId: string
  lastSyncedRevision: number
  lastSyncedAt: string | null
  dirty: boolean
  deletedIds: Deleted
  lastError: string | null
}
export interface CloudUserBundle extends AppStorageData {
  revision: number
  updatedAt: string | null
  deletedIds: Deleted
}
export type FirstSyncChoice = 'merge' | 'replace' | 'cancel'
export type SyncStatus = 'guest' | 'pending' | 'ok' | 'error'
export interface MergeOutcome {
  data: AppStorageData
  deletedIds: Deleted
  conflict: boolean
}
export interface Session {
  user: { id: string; username: string }
  token: string
}
