import type { AppStorageData, Timetable } from '../types/schedule'
import { decode } from '../core/storage'
import { id, store } from '../core/sampleData'

export function sync(raw: string) {
  const data = decode(raw)
  if (!data.timetables.length) throw new Error('同步包中没有课表')
  return data
}
export function combine(data: AppStorageData, incoming: AppStorageData, replace: boolean) {
  const existing = data.timetables.filter((t) => !replace || t.id !== data.activeTimetableId)
  const active = incoming.timetables.findIndex((t) => t.id === incoming.activeTimetableId)
  const added = incoming.timetables.map((t) => ({
    ...t,
    id: existing.some((v) => v.id === t.id) ? id() : t.id,
  }))
  return { ...store([...existing, ...added]), activeTimetableId: added[active].id }
}
export function serialize(data: AppStorageData, current?: Timetable) {
  return JSON.stringify(current ? store([current]) : data, null, 2)
}
