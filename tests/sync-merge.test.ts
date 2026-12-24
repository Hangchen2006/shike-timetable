import { it, expect } from 'vitest'
import { store, sample } from '../src/core/sampleData'
import { mergeBundles, mergeFirst } from '../src/core/syncMerge'
import { normalizeUrl, publicHttp } from '../src/core/syncStore'
const old = { ...sample(), updatedAt: '2026-12-01T00:00:00Z' }
const fresh = { ...old, updatedAt: '2026-12-02T00:00:00Z' }
const cloud = { ...store([old]), revision: 1, deletedIds: {}, updatedAt: old.updatedAt }
it('首次合并同标识冲突保留云端原件和本机副本', () => {
  const { data } = mergeFirst(store([{ ...fresh, name: '新版' }]), cloud)
  expect(data.timetables[0]).toEqual(old)
  expect(data.timetables[1].name).toBe('新版（本机副本）')
  expect(data.timetables[1].id).not.toBe(old.id)
})
it('同内容不同键序只保留较新版本', () => {
  const { data } = mergeBundles(
    store([
      {
        ...fresh,
        config: {
          maxSections: 12,
          ...Object.fromEntries(Object.entries(fresh.config).reverse()),
        } as typeof fresh.config,
      },
    ]),
    {},
    cloud,
  )
  expect(data.timetables).toEqual([fresh])
})
it('409 保留较新的原件、不相交的课表与旧版冲突副本', () => {
  const other = sample()
  const t = { ...fresh, courses: [] }
  const { data, conflict } = mergeBundles(store([t, other]), {}, cloud)
  expect(conflict).toBe(true)
  expect(data.timetables).toHaveLength(3)
  expect(data.timetables[0]).toEqual(t)
  expect(data.timetables[1].courses).toEqual(old.courses)
  expect(data.timetables[1].name).toContain('同步冲突副本')
  expect(data.timetables[2]).toEqual(other)
})
it('墓碑在两端生效，更新的修改可保留', () => {
  const deletedIds = { [old.id]: '2026-12-01T08:30:00Z' }
  expect(mergeBundles(store(), deletedIds, cloud).data).toEqual(store())
  const empty = { ...cloud, ...store(), deletedIds }
  expect(mergeBundles(store([old]), {}, empty).data).toEqual(store())
  expect(mergeBundles(store([fresh]), {}, empty).data).toEqual(store([fresh]))
})
it('地址只接受 http(s) 源，公网明文提示', () => {
  for (const s of [
    'file:///',
    'http://',
    'http://user@localhost',
    'http://localhost/..',
    'http://localhost?x',
    'abc',
  ])
    expect(() => normalizeUrl(s)).toThrow()
  expect(normalizeUrl(' http://LOCALHOST:4173/ ')).toBe('http://localhost:4173')
  expect(publicHttp('http://example.com')).toBe(true)
  expect(publicHttp('http://10.0.2.2:4173')).toBe(false)
})
