import type { Timetable } from '../types/schedule'
import { slots } from '../core/conflicts'
import { ink } from '../core/colors'
import { dateLabel, days, formatWeeks, shiftDate } from '../core/weeks'

export async function picture(table: Timetable, week: number | undefined, showTime: boolean) {
  const { config: cfg, courses } = table
  const count = cfg.showWeekend || courses.some((c) => c.dayOfWeek > 5) ? 7 : 5
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const font = (n: number, bold = false) => {
    ctx.font = (bold ? '600 ' : '400 ') + n + 'px "Microsoft YaHei", "PingFang SC", sans-serif'
  }
  function wrap(value: string, width: number, size: number, bold = false) {
    font(size, bold)
    const lines: string[] = []
    let line = ''
    for (const c of value) {
      if (ctx.measureText(line + c).width > width || c === '\n') {
        lines.push(line)
        line = ''
      }
      if (c !== '\n') line += c
    }
    if (line) lines.push(line)
    return lines
  }
  const w = 1440,
    margin = 32,
    rail = showTime ? 86 : 56
  const col = (w - 2 * margin - rail) / count
  const title = wrap(table.name, w - 410, 34, true)
  const top = 118 + title.length * 46
  const heights = Array<number>(cfg.maxSections).fill(showTime ? 90 : 76)
  const cards = days.slice(0, count).flatMap((_, i) =>
    slots(courses, i + 1, week).map((g) => {
      const chunks = g.courses.map((c) => {
        const names = wrap(c.name, col - 36, 19, true)
        const info = [
          c.location,
          c.teacher,
          week ? '' : formatWeeks(c.weeks),
          g.courses.length > 1 ? c.startSection + '–' + c.endSection + ' 节' : '',
        ].flatMap((s) => wrap(s, col - 36, 16))
        return { names, info, height: names.length * 28 + info.length * 23 + 24, colors: ink(c) }
      })
      const need = chunks.reduce((h, c) => h + c.height + 5, 5)
      const span = g.end - g.start + 1
      for (let j = g.start - 1; j < g.end; j++) heights[j] = Math.max(heights[j], Math.ceil(need / span))
      return { i, g, chunks }
    }),
  )
  const offset = (n: number) => top + heights.slice(0, n).reduce((a, b) => a + b, 0)
  const bottom = offset(cfg.maxSections),
    h = bottom + margin
  if (h > 4096) throw new Error('课程内容过长，请改为导出单周图片或缩短课程字段')
  canvas.width = 2 * w
  canvas.height = 2 * h
  ctx.scale(2, 2)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#192845'
  font(34, true)
  title.forEach((line, i) => ctx.fillText(line, margin, 60 + i * 46))
  ctx.textAlign = 'right'
  font(22, true)
  ctx.fillStyle = '#315edb'
  ctx.fillText('拾课  /  ' + (week ? '第 ' + week + ' 周' : '全部课程'), w - margin, 55)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#eef3fe'
  ctx.fillRect(margin, top - 64, w - 2 * margin, 64)
  ctx.fillStyle = '#344568'
  font(17, true)
  ctx.fillText('节次', margin + rail / 2, top - 25)
  for (let d = 0; d < count; d++) {
    const label = days[d] + (week ? '  ' + dateLabel(shiftDate(cfg.startDate, (week - 1) * 7 + d)) : '')
    ctx.fillText(label, margin + rail + col * (d + 0.5), top - 25)
  }
  ctx.strokeStyle = '#dae0ec'
  ctx.beginPath()
  for (let i = 0; i <= count; i++) {
    const x = margin + rail + col * i
    ctx.moveTo(x, top)
    ctx.lineTo(x, bottom)
  }
  for (let i = 0; i <= cfg.maxSections; i++) {
    const y = offset(i)
    ctx.moveTo(margin, y)
    ctx.lineTo(w - margin, y)
    if (i === cfg.maxSections) break
    const mid = y + heights[i] / 2
    font(19, true)
    ctx.fillText(String(i + 1), margin + rail / 2, mid + (showTime ? -13 : 7))
    if (showTime) {
      font(15)
      ctx.fillText(cfg.sectionTimes[i].startTime, margin + rail / 2, mid + 10)
      ctx.fillText(cfg.sectionTimes[i].endTime, margin + rail / 2, mid + 30)
    }
  }
  ctx.stroke()
  ctx.textAlign = 'left'
  for (const { i, g, chunks } of cards) {
    const x = margin + rail + col * i + 5
    let y = offset(g.start - 1) + 5
    const extra = (offset(g.end) - y - chunks.reduce((h, c) => h + c.height + 5, 0)) / chunks.length
    for (const chunk of chunks) {
      const {
        names,
        info,
        colors: [bg, color, accent],
      } = chunk
      ctx.fillStyle = bg
      ctx.fillRect(x, y, col - 10, chunk.height + extra)
      ctx.fillStyle = accent
      ctx.fillRect(x, y, 4, chunk.height + extra)
      ctx.fillStyle = color
      font(19, true)
      names.forEach((s, j) => ctx.fillText(s, x + 13, y + 31 + j * 28))
      font(16)
      info.forEach((s, j) => ctx.fillText(s, x + 13, y + 28 + names.length * 28 + j * 23))
      y += chunk.height + extra + 5
    }
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('图片生成失败，请尝试单周导出'))), 'image/png'),
  )
}
