import type { SectionTime } from '../../types/schedule'
import { clock, extendSectionTimes, minutes, renumber } from '../schedulePresets'

export interface OcrWord {
  text: string
  bbox: { x0: number; x1: number; y0: number; y1: number }
}

type Slot = Pick<SectionTime, 'startTime' | 'endTime'>
type Pair = Slot & { x: number }
const duration = (slot: Slot) => minutes(slot.endTime) - minutes(slot.startTime)
const corrections: Record<string, string> = { O: '0', o: '0', I: '1', l: '1', S: '5', B: '8' }

// 仅校正带分隔符且至少有一个数字的时间片段，不把学年、页码或节次当成时刻。
function timeTokens(text: string) {
  // 英文模型偶尔把两组完整时间之间的“至”识别成 2、4 或 %2。等宽替换保留坐标。
  text = text.replace(
    /(\d{1,2}:\d{2})([24%&]{1,2})(?=\d{2}:\d{2})/g,
    (_, start, separator) => start + '-'.repeat(separator.length),
  )
  const values = []
  const pattern = /(?<!\d)([\dOoIlSB]{1,2})\s*[:.：]\s*([\dOoIlSB]{2})(?!\d)/g
  for (const m of text.normalize('NFKC').matchAll(pattern)) {
    if (!/\d/.test(m[0])) continue
    const [h, min] = m.slice(1).map((s) => Number(s.replace(/[OoIlSB]/g, (c) => corrections[c])))
    values.push({ time: h < 24 && min < 60 ? clock(h * 60 + min) : '', offset: m.index! + m[0].length / 2 })
  }
  return values
}

function pairsInRow(words: OcrWord[]) {
  let text = ''
  const positions: number[] = []
  for (const { text: raw, bbox: b } of words.sort((a, b) => a.bbox.x0 - b.bbox.x0)) {
    const word = raw.normalize('NFKC')
    text += word + ' '
    for (let i = 0; i <= word.length; i++) positions.push(b.x0 + (i * (b.x1 - b.x0)) / word.length)
  }
  const tokens = timeTokens(text)
  const pairs: Pair[] = []
  for (let i = 0; i + 1 < tokens.length; i += 2) {
    const [a, b] = [tokens[i], tokens[i + 1]]
    if (a.time && b.time && a.time < b.time)
      pairs.push({
        startTime: a.time,
        endTime: b.time,
        x: (positions[Math.floor(a.offset)] + positions[Math.floor(b.offset)]) / 2,
      })
  }
  return pairs
}

function candidate(pairs: Pair[]) {
  const slots = [...new Map(pairs.map((s) => [s.startTime + s.endTime, s])).values()].sort((a, b) =>
    a.startTime.localeCompare(b.startTime),
  )
  const lengths = slots.map(duration).sort((a, b) => a - b)
  const mid = Math.floor(lengths.length / 2)
  const median = (lengths[mid] + lengths[Math.floor((lengths.length - 1) / 2)]) / 2
  const canSplitBigPeriods =
    slots.length >= 4 && slots.length <= 8 && median >= 80 && median <= 115 && lengths[0] >= 2
  const filteredOut: (Slot & { reason: string })[] = []
  const kept = slots.filter((slot) => {
    if (median < 30 || median > 60) return true
    const d = duration(slot)
    const reason = d < 20 ? '疑似课间' : d > Math.max(75, median * 1.6) ? '疑似休息时段' : ''
    if (reason) filteredOut.push({ startTime: slot.startTime, endTime: slot.endTime, reason })
    return !reason
  })
  const count = kept.length
  const original = renumber(kept.slice(0, 16))
  const times = extendSectionTimes(original, Math.max(6, original.length))
  let note = count < 6 ? '已自动补齐至 6 节。' : count > 16 ? '仅保留前 16 节。' : ''
  if (original.some((s, i) => s.endTime !== times[i].endTime)) note += '临近午夜，已调整末尾时间。'
  return { original, times, count, note, filteredOut, canSplitBigPeriods }
}

export type ScheduleCandidate = ReturnType<typeof candidate>

export function splitBigPeriods(slots: Slot[]) {
  return renumber(
    slots.slice(0, 8).flatMap((slot) => {
      const d = duration(slot)
      const gap = d >= 80 ? (d % 10 === 5 ? 5 : 10) : 0
      const middle = minutes(slot.startTime) + Math.floor((d - gap) / 2)
      return [
        { startTime: slot.startTime, endTime: clock(middle) },
        { startTime: clock(middle + gap), endTime: slot.endTime },
      ]
    }),
  )
}

export function parseScheduleTimes(words: OcrWord[]) {
  const center = ({ bbox: b }: OcrWord) => (b.y0 + b.y1) / 2
  const height = ({ bbox: b }: OcrWord) => b.y1 - b.y0
  const ordered = words.filter((w) => w.text.trim() && height(w) > 0).sort((a, b) => center(a) - center(b))
  const rows: OcrWord[][] = []
  for (const w of ordered) {
    const row = rows.at(-1)
    if (!row || center(w) - center(row[0]) > Math.max(height(w), height(row[0])) * 0.55) rows.push([w])
    else row.push(w)
  }
  const ranges = rows.map(pairsInRow)
  const pairs = ranges.flat().sort((a, b) => a.x - b.x)
  if (!pairs.length) return []
  // 没有任何一行出现并列区间时，单列的缩进或居中变化不应生成额外方案。
  if (ranges.every((row) => row.length <= 1)) return [candidate(pairs)]
  const heights = ordered.map(height).sort((a, b) => a - b)
  const tolerance = heights[Math.floor(heights.length / 2)] * 3
  const columns: Pair[][] = []
  for (const pair of pairs) {
    const last = columns.at(-1)
    if (!last || pair.x - last.at(-1)!.x > tolerance) columns.push([pair])
    else last.push(pair)
  }
  const groups: Pair[][] = []
  for (const column of columns) {
    const previous = groups.at(-1)
    if (
      previous &&
      Math.max(...previous.map((s) => minutes(s.endTime))) <=
        Math.min(...column.map((s) => minutes(s.startTime))) + 10
    )
      previous.push(...column)
    else groups.push(column)
  }
  return groups.map(candidate).filter((c) => c.count > 0)
}
