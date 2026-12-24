import type { AppStorageData, Timetable } from '../types/schedule'
import type { CloudUserBundle, Deleted, MergeOutcome } from '../types/sync'
import { id } from './sampleData'

function content({ name, config, courses }: Timetable) {
  return JSON.stringify({ name, config, courses }, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  )
}
function combine(
  local: AppStorageData,
  removed: Deleted,
  cloud: CloudUserBundle,
  first: boolean,
): MergeOutcome {
  const stamps = new Map(Object.entries(cloud.deletedIds))
  for (const [key, v] of Object.entries(removed)) {
    if (!stamps.has(key) || Date.parse(v) > Date.parse(stamps.get(key)!)) stamps.set(key, v)
  }
  const tables = new Map<string, Timetable>()
  let conflict = false
  for (const t of [...cloud.timetables, ...local.timetables]) {
    if (!first && Date.parse(stamps.get(t.id) || '') > Date.parse(t.updatedAt)) continue
    const other = tables.get(t.id)
    if (!other) {
      tables.set(t.id, t)
      continue
    }
    const newer = Date.parse(t.updatedAt) > Date.parse(other.updatedAt)
    if (content(t) === content(other)) {
      if (newer) tables.set(t.id, t)
      continue
    }
    conflict = true
    const [keep, copy] = !first && newer ? [t, other] : [other, t]
    tables.set(keep.id, keep)
    const key = id()
    tables.set(key, { ...copy, id: key, name: copy.name + (first ? '（本机副本）' : '（同步冲突副本）') })
  }
  for (const key of tables.keys()) stamps.delete(key)
  const timetables = [...tables.values()]
  const activeTimetableId =
    (first ? [cloud, local] : [local, cloud]).find((d) => tables.has(d.activeTimetableId || ''))
      ?.activeTimetableId ??
    timetables[0]?.id ??
    null
  return {
    data: { schemaVersion: 1, timetables, activeTimetableId },
    deletedIds: Object.fromEntries(stamps),
    conflict,
  }
}
export const mergeBundles = (local: AppStorageData, removed: Deleted, cloud: CloudUserBundle) =>
  combine(local, removed, cloud, false)
export const mergeFirst = (local: AppStorageData, cloud: CloudUserBundle) => combine(local, {}, cloud, true)
