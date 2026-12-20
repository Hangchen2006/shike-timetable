export const days = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
export const normalize = (value: string) =>
  value
    .normalize('NFKC')
    .replace(/[~～—–至到−－]/g, '-')
    .replace(/[，、;；]/g, ',')
    .replace(/\u00a0/g, ' ')

export function parseWeeks(raw: string, limit = 20): number[] {
  const parts = normalize(raw)
    .replace(/\s/g, '')
    .replace(/第/g, '')
    .replace(/\((单|双)周?\)/g, '$1')
    .replace(/周/g, '')
    .split(',')
  const found = new Set<number>()
  for (const part of parts) {
    const spec = /^(\d{1,2})(?:-(\d{1,2}))?([单双])?$/.exec(part)
    const all = /^(每|全|单|双)$/.test(part)
    if (!spec && !all) return []
    const from = spec ? +spec[1] : 1
    const to = spec ? +(spec[2] ?? spec[1]) : limit
    const parity = spec ? spec[3] : part
    if (from < 1 || to < from || to > Math.min(limit, 30)) return []
    let matched = false
    for (let n = from; n <= to; n++) {
      if ((parity === '单' && n % 2 === 0) || (parity === '双' && n % 2)) continue
      found.add(n)
      matched = true
    }
    if (!matched) return []
  }
  return [...found].sort((a, b) => a - b)
}

export function formatWeeks(weeks: number[]) {
  const parts: string[] = []
  for (let i = 0; i < weeks.length;) {
    let j = i
    const step = weeks[i + 1] - weeks[i]
    if (step === 1 || (step === 2 && weeks[i + 2] === weeks[i] + 4)) {
      while (weeks[j + 1] - weeks[j] === step) j++
    }
    let value = String(weeks[i])
    if (j > i) value += '-' + weeks[j] + (step === 2 ? (weeks[i] % 2 ? '周(单)' : '周(双)') : '')
    parts.push(value)
    i = j + 1
  }
  return parts.join(',') + (parts.length && !parts.at(-1)?.includes('周') ? '周' : '')
}

const dayMs = 86400000
export function today(date = new Date()) {
  return new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
export function shiftDate(iso: string, delta: number) {
  return new Date(Date.parse(iso) + delta * dayMs).toISOString().slice(0, 10)
}
export const weekday = (iso = today()) => new Date(iso).getUTCDay() || 7
export const monday = (iso = today()) => shiftDate(iso, 1 - weekday(iso))
export const weekNumber = (start: string, date = today()) =>
  Math.floor((Date.parse(date) - Date.parse(start)) / (7 * dayMs)) + 1
export const dateLabel = (iso: string) => iso.slice(5).replace('-', '/')
