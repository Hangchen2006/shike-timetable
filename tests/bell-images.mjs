import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { SCHEDULE_PRESETS, clock, minutes } from '../src/core/schedulePresets.ts'
import { join } from 'node:path'

const [sust, summer, winter] = SCHEDULE_PRESETS.map((p) => p.sectionTimes)
const range = (s) => s.startTime + ' – ' + s.endTime
export const custom = sust.map((t) => ({
  ...t,
  startTime: clock(minutes(t.startTime) + 5),
  endTime: clock(minutes(t.endTime) + 5),
}))
const slots = (n, d, step) =>
  Array.from({ length: n }, (_, i) => ({
    startTime: clock(420 + i * step),
    endTime: clock(420 + i * step + d),
  }))
const breaks = [...winter.slice(0, 4), { startTime: '11:40', endTime: '13:30' }, ...winter.slice(4)]
breaks.splice(2, 0, { startTime: '09:40', endTime: '09:50' })

export async function images(dir) {
  mkdirSync(dir, { recursive: true })
  async function render(file, rows, headers = ['节次', '上课时间'], dark = false) {
    const w = headers.length === 2 ? 540 : 940,
      h = rows.length * 56 + 102
    const text = (str, x, y, size) =>
      '<text font-family="Arial, Microsoft YaHei" text-anchor="middle" fill="' +
      (dark ? '#f8fbfc' : '#192347') +
      '" font-size="' +
      size +
      '" x="' +
      x +
      '" y="' +
      y +
      '">' +
      str +
      '</text>'
    const row = (values, i) =>
      values
        .map((s, j) =>
          text(s, j === 0 ? 98 : headers.length === 2 ? 345 : j === 1 ? 370 : 738, 64 + i * 56, i ? 28 : 24),
        )
        .join('')
    const content = rows
      .map(
        (values, i) =>
          '<path stroke="' +
          (dark ? '#404653' : '#d8dcea') +
          '" d="M30 ' +
          (84 + i * 56) +
          'h' +
          (w - 60) +
          '"/>' +
          row(values, i + 1),
      )
      .join('')
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      w +
      '" height="' +
      h +
      '"><rect width="100%" height="100%" fill="' +
      (dark ? '#182131' : '#ffffff') +
      '"/>' +
      row(headers, 0) +
      content +
      '</svg>'
    await sharp(Buffer.from(svg)).toFile(join(dir, file))
  }
  const numbered = (list) => list.map((s, i) => ['第 ' + (i + 1) + ' 节', range(s)])
  await render('sample-bell-schedule.png', numbered(sust))
  await render('custom.png', numbered(custom))
  await render('dark.jpg', numbered(sust), undefined, true)
  await render(
    'columns.webp',
    sust.map((t, i) => ['第 ' + (i + 1) + ' 节', t.startTime, t.endTime]),
    ['节次', '开始时间', '结束时间'],
  )
  await render(
    'continuous.png',
    sust.slice(0, 7).map((s, i) => [i + 1, range(s), range(sust[i + 7])]),
    ['序号', '第 1 至 7 节', '第 8 至 14 节'],
  )
  await render(
    'seasons.png',
    summer.map((s, i) => [i + 1, range(s), range(winter[i])]),
    ['节次', '夏季', '冬季'],
  )
  await render(
    'rest.png',
    breaks.map((s, i) => [i === 2 ? '眼保健操' : i === 5 ? '午休' : '上课', range(s)]),
  )
  await render('big.png', numbered(slots(5, 100, 130)))
  await render('short.png', numbered(sust.slice(0, 4)))
  await render('long.png', numbered(slots(18, 40, 50)))
  await render('none.png', [['上午', '请核对时间']])
  await sharp({ create: { width: 540, height: 420, channels: 3, background: '#fff' } })
    .png()
    .toFile(join(dir, 'blank.png'))
}
if (process.argv[1]?.endsWith('bell-images.mjs')) await images(process.argv[2] || 'tmp/bell080')
