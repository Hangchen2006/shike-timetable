export const maxBytes = 2 * 1024 * 1024
export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
const record = (v) => v && typeof v === 'object' && !Array.isArray(v)
const only = (o, keys) => record(o) && Object.keys(o).every((k) => keys.includes(k))
const string = (s) => typeof s === 'string'
const id = (s) => string(s) && /^[\w-]{1,128}$/.test(s) && !Object.hasOwn(Object.prototype, s)
const name = (s) => string(s) && s.trim()
const int = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
const stamp = (s) => string(s) && s.length <= 40 && Number.isFinite(Date.parse(s))
const time = (s) => string(s) && /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
const list = (items, max, valid) =>
  Array.isArray(items) &&
  items.length <= max &&
  items.every((t) => record(t) && id(t.id) && valid(t)) &&
  new Set(items.map((t) => t.id)).size === items.length

// 与本地 storage.ts 对齐，网络输入额外限制字段与条数。
function validTable(t) {
  const s = t.config
  if (
    !only(t, ['id', 'name', 'updatedAt', 'config', 'courses']) ||
    !name(t.name) ||
    !stamp(t.updatedAt) ||
    !only(s, [
      'startDate',
      'totalWeeks',
      'maxSections',
      'showWeekend',
      'showNonCurrentWeek',
      'sectionTimes',
    ]) ||
    !string(s.startDate) ||
    !/^[1-9]\d{3}-\d\d-\d\d$/.test(s.startDate) ||
    new Date(s.startDate).getUTCDay() !== 1 ||
    new Date(s.startDate).toISOString().slice(0, 10) !== s.startDate ||
    !int(s.totalWeeks, 1, 30) ||
    !int(s.maxSections, 6, 16) ||
    typeof s.showWeekend !== 'boolean' ||
    typeof s.showNonCurrentWeek !== 'boolean' ||
    !Array.isArray(s.sectionTimes) ||
    s.sectionTimes.length !== s.maxSections
  )
    return false
  if (
    !s.sectionTimes.every(
      (v, i, a) =>
        only(v, ['section', 'startTime', 'endTime']) &&
        v.section === i + 1 &&
        time(v.startTime) &&
        time(v.endTime) &&
        v.startTime < v.endTime &&
        (!i || a[i - 1].endTime <= v.startTime),
    )
  )
    return false
  return list(
    t.courses,
    500,
    (c) =>
      only(c, [
        'id',
        'name',
        'location',
        'teacher',
        'dayOfWeek',
        'startSection',
        'endSection',
        'weeks',
        'weeksRaw',
        'note',
        'color',
      ]) &&
      name(c.name) &&
      string(c.location) &&
      string(c.teacher) &&
      ['note', 'weeksRaw'].every((k) => c[k] === undefined || string(c[k])) &&
      (c.color === undefined ||
        ['blue', 'mint', 'orange', 'purple', 'rose', 'aqua', 'lime', 'gold'].includes(c.color)) &&
      int(c.dayOfWeek, 1, 7) &&
      int(c.startSection, 1, s.maxSections) &&
      int(c.endSection, c.startSection, s.maxSections) &&
      Array.isArray(c.weeks) &&
      c.weeks.length > 0 &&
      c.weeks.every((w, i, a) => int(w, i ? a[i - 1] + 1 : 1, s.totalWeeks)),
  )
}
export function validate(body) {
  if (
    !only(body, ['schemaVersion', 'baseRevision', 'activeTimetableId', 'timetables', 'deletedIds']) ||
    body.schemaVersion !== 1 ||
    !int(body.baseRevision, 0, Number.MAX_SAFE_INTEGER - 1) ||
    !list(body.timetables, 50, validTable) ||
    !(body.timetables.length
      ? body.timetables.some((t) => t.id === body.activeTimetableId)
      : body.activeTimetableId === null) ||
    (body.deletedIds !== undefined &&
      (!record(body.deletedIds) || !Object.entries(body.deletedIds).every(([k, v]) => id(k) && stamp(v))))
  )
    throw new ApiError(400, '课表数据校验失败，最多 50 套课表，每套最多 500 门课')
}
export async function readBody(req) {
  const chunks = []
  let size = 0
  const oversized = () => new ApiError(413, '同步数据超过 2 MB 上限')
  if (Number(req.headers['content-length']) > maxBytes) throw oversized()
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > maxBytes) throw oversized()
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (record(value)) return value
  } catch {}
  throw new ApiError(400, '请提交有效的 JSON 对象')
}
