import { afterEach, beforeEach, it, expect, vi } from 'vitest'
import { SyncClient } from '../src/core/syncClient'
import { guest, persist, loadAccount } from '../src/core/syncStore'
import { sample, store, id } from '../src/core/sampleData'
import { save, load } from '../src/core/storage'
import type { AppStorageData } from '../src/types/schedule'
const local = store([sample()])
const response = (data: AppStorageData, revision: number) =>
  Response.json({ ...data, revision, deletedIds: {}, updatedAt: new Date().toISOString() })
beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  persist({ ...guest(), username: 'test_qa', token: id(), lastSyncedRevision: 1 })
  save(local)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
})
it('拉取过程中有新编辑，延迟响应不能覆盖编辑，须用原版本补推', async () => {
  let resolve!: (r: Response) => void
  const pending = new Promise<Response>((done) => {
    resolve = done
  })
  const next = store([sample()])
  const fetch = vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(response(next, 2))
  vi.stubGlobal('fetch', fetch)
  const sync = new SyncClient(local, vi.fn(), vi.fn())
  const pull = sync.syncNow()
  save(next)
  sync.changed(next)
  resolve(response(store(), 2))
  await pull
  await vi.advanceTimersByTimeAsync(10)
  expect(load().data).toEqual(next)
  expect(JSON.parse(fetch.mock.calls[1][1].body).baseRevision).toBe(1)
  expect(loadAccount().dirty).toBe(false)
})
it('推送中继续修改，第二次提交基于刚刚确认的版本', async () => {
  let resolve!: (r: Response) => void
  const pending = new Promise<Response>((done) => {
    resolve = done
  })
  const next = store([sample()])
  const fetch = vi.fn().mockReturnValueOnce(pending).mockResolvedValueOnce(response(next, 3))
  vi.stubGlobal('fetch', fetch)
  const sync = new SyncClient(local, vi.fn(), vi.fn())
  sync.changed(local)
  const push = sync.syncNow()
  sync.changed(next)
  resolve(response(local, 2))
  await push
  await vi.advanceTimersByTimeAsync(50)
  const body = JSON.parse(fetch.mock.calls[1][1].body)
  expect(body.baseRevision).toBe(2)
  expect(body.timetables).toEqual(next.timetables)
  expect(loadAccount().lastSyncedRevision).toBe(3)
})
it('没有 online 事件也会重试，连续编辑 800 ms 后仅提交一次', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(Error()).mockResolvedValueOnce(response(store(), 2))
  vi.stubGlobal('fetch', fetch)
  const sync = new SyncClient(local, vi.fn(), vi.fn())
  sync.changed(local)
  await vi.advanceTimersByTimeAsync(500)
  sync.changed(store())
  await vi.advanceTimersByTimeAsync(799)
  expect(fetch).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(2)
  expect(loadAccount().dirty).toBe(true)
  expect(loadAccount().deletedIds[local.timetables[0].id]).toBeTruthy()
  await vi.advanceTimersByTimeAsync(3000)
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(loadAccount().dirty).toBe(false)
})
