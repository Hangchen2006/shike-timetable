import type { Timetable } from '../types/schedule'
import { shiftDate } from '../core/weeks'

const escape = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/([;,])/g, '\\$1')
const encoder = new TextEncoder()
function fold(line: string) {
  let result = '',
    bytes = 0
  for (const char of line) {
    const size = encoder.encode(char).length
    if (bytes + size > 75) {
      result += '\r\n '
      bytes = 1
    }
    result += char
    bytes += size
  }
  return result
}
export function calendar(table: Timetable) {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')
  const { startDate, sectionTimes } = table.config
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Shike//Timetable 1.0//ZH',
    'CALSCALE:GREGORIAN',
  ]
  for (const c of table.courses) {
    for (const w of c.weeks) {
      const date = shiftDate(startDate, (w - 1) * 7 + c.dayOfWeek - 1).replace(/-/g, '')
      const at = (time: string) => date + 'T' + time.replace(':', '') + '00'
      const description = [
        '第 ' + w + ' 周 · 第 ' + c.startSection + '–' + c.endSection + ' 节',
        c.teacher,
        c.note,
      ]
        .filter(Boolean)
        .join('\n')
      lines.push(
        'BEGIN:VEVENT',
        'UID:' + table.id + '-' + c.id + '-' + w + '@shike.local',
        'DTSTAMP:' + stamp,
        'DTSTART:' + at(sectionTimes[c.startSection - 1].startTime),
        'DTEND:' + at(sectionTimes[c.endSection - 1].endTime),
        'SUMMARY:' + escape(c.name),
        'LOCATION:' + escape(c.location),
        'DESCRIPTION:' + escape(description),
        'END:VEVENT',
      )
    }
  }
  lines.push('END:VCALENDAR', '')
  return lines.map(fold).join('\r\n')
}
