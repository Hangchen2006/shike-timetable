import { mkdir, readFile, rename, writeFile, unlink } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { ApiError, maxBytes, validate } from './validate.mjs'

export const dataDir = resolve(
  process.env.SHIKE_DATA_DIR ||
    (process.platform === 'win32'
      ? join(process.env.LOCALAPPDATA || homedir(), 'ShikeTimetable', 'sync-data')
      : join(homedir(), '.shike-timetable', 'sync-data')),
)

// 同一进程内所有读改写串行执行，每次读取磁盘以支持重启和手动撤销会话。
let queue = Promise.resolve()
export const drain = () => queue
export function serial(work) {
  const task = queue.then(work)
  queue = task.catch(() => {})
  return task
}
export async function read(file, fallback) {
  try {
    return JSON.parse(await readFile(join(dataDir, file + '.json'), 'utf8'))
  } catch (err) {
    if (err.code === 'ENOENT') return fallback
    throw err
  }
}
export async function write(file, value) {
  await mkdir(join(dataDir, 'bundles'), { recursive: true, mode: 0o700 })
  const path = join(dataDir, file + '.json')
  const temp = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(temp, JSON.stringify(value), { flag: 'wx', mode: 0o600, flush: true })
    await rename(temp, path)
  } finally {
    await unlink(temp).catch(() => {})
  }
}
export const bundle = (id) =>
  read('bundles/' + id, {
    schemaVersion: 1,
    revision: 0,
    updatedAt: null,
    activeTimetableId: null,
    timetables: [],
    deletedIds: {},
  })

export async function put(id, current, input) {
  validate(input)
  if (input.baseRevision !== current.revision) return [409, { error: '云端版本已更新', current }]
  const now = new Date().toISOString()
  const removed = new Map(Object.entries(current.deletedIds))
  for (const [key, stamp] of Object.entries(input.deletedIds || {})) {
    if (!removed.has(key) || Date.parse(stamp) > Date.parse(removed.get(key))) removed.set(key, stamp)
  }
  const ids = new Set(input.timetables.map((t) => t.id))
  for (const t of current.timetables) if (!ids.has(t.id) && !removed.has(t.id)) removed.set(t.id, now)
  const cutoff = Date.now() - 90 * 86400000
  const deletedIds = Object.fromEntries(
    [...removed]
      .filter(([k, v]) => !ids.has(k) && Date.parse(v) >= cutoff)
      .sort((a, b) => Date.parse(b[1]) - Date.parse(a[1]))
      .slice(0, 200),
  )
  const next = {
    schemaVersion: 1,
    revision: current.revision + 1,
    updatedAt: now,
    activeTimetableId: input.activeTimetableId,
    timetables: input.timetables,
    deletedIds,
  }
  if (Buffer.byteLength(JSON.stringify(next)) > maxBytes) throw new ApiError(413, '同步数据超过 2 MB 上限')
  await write('bundles/' + id, next)
  return [200, next]
}
