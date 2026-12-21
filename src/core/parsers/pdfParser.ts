import {
  getDocument,
  GlobalWorkerOptions,
  Util,
  OPS,
  type PDFPageProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { ParseResult, SemesterConfig } from '../../types/schedule'
import { draft } from '../draft'
import { block, blocks, day, section } from './normalize'
import { gridOf } from './htmlParser'
import { empty, mapping, table } from './table'

const node = typeof process !== 'undefined' && !!process.versions?.node
if (!node) GlobalWorkerOptions.workerSrc = '/pdf.worker.js'

const damaged = '无法识别该 PDF 文件，可能已损坏或不是有效的 PDF，请重新导出后重试。'
class PdfInputError extends Error {}
type Piece = { x: number; y: number; width: number; height: number; text: string }
type Line = Piece[]
const center = (p: Piece) => p.x + p.width / 2
const content = (row: Line) => row.map((p) => p.text).join(' ')
const middle = (a: number, b: number) => (a + b) / 2
function weekdayLabel(p: Piece) {
  // 保留日期前的空格，让 day() 能识别“星期一 12/21”。单个数字常为节次。
  if (/^\d/.test(p.text)) return undefined
  return day(p.text) ?? day(p.text.replace(/\s/g, ''))
}
const pageNumber = /^(?:第\s*)?\d+\s*(?:页|\/\s*\d+)$/

type Rule = { left: number; right: number; y: number }
type Vertical = { x: number; top: number; bottom: number }
type Borders = { horizontal: Rule[]; vertical: Vertical[] }
type Page = { lines: Line[]; borders: Borders }

// 只取坐标变换后狭长的线段，不渲染页面。侧向文字和边框使用同一坐标系。
async function readBorders(page: PDFPageProxy, rotation: number): Promise<Borders> {
  const horizontal: Rule[] = []
  const vertical: Vertical[] = []
  const { fnArray, argsArray } = await page.getOperatorList()
  let matrix = page.getViewport({ scale: 1 }).transform
  const stack: number[][] = []
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i]
    const args = argsArray[i]
    if (op === OPS.save) stack.push(matrix)
    if (op === OPS.restore) matrix = stack.pop() ?? matrix
    if (op === OPS.transform) matrix = Util.transform(matrix, args)
    if (op !== OPS.constructPath || !args[2]) continue
    const points = Array.from<number>(args[2])
    for (const k of [0, 2]) {
      Util.applyTransform(points, matrix, k)
      for (let n = 0; n < rotation; n++) [points[k], points[k + 1]] = [points[k + 1], -points[k]]
    }
    const [a, b, c, d] = points
    if (Math.abs(b - d) < 3 && Math.abs(c - a) > 12)
      horizontal.push({ left: Math.min(a, c), right: Math.max(a, c), y: middle(b, d) })
    if (Math.abs(a - c) < 3 && Math.abs(d - b) > 10)
      vertical.push({ top: Math.min(b, d), bottom: Math.max(b, d), x: middle(a, c) })
    if (horizontal.length + vertical.length > 6000) return { horizontal: [], vertical: [] }
  }
  return { horizontal: horizontal.sort((a, b) => a.y - b.y), vertical }
}

// 用穿过表头的竖线确定列，左对齐文字的中心不等于列中心。
function columnEdges(labels: Line, borders: Borders) {
  const y = labels[0].y
  const xs = borders.vertical
    .filter((v) => v.top < y && y < v.bottom)
    .map((v) => v.x)
    .sort((a, b) => a - b)
  const edges = xs.filter((x, i) => !i || x - xs[i - 1] > 2)
  const first = edges.filter((x) => x < center(labels[0])).length - 1
  if (first < 0) return
  const cols = edges.slice(first, first + labels.length + 1)
  if (labels.every((label, i) => cols[i] < center(label) && center(label) < cols[i + 1])) return cols
}

const crosses = (line: Rule, x: number) => line.left <= x && x <= line.right
type Boundary = { y: number; lines: Rule[] }

// 一条横线通常由多段相邻的细矩形绘制。归并它们时保留各列的缺口。
function boundaries(borders: Borders, xs: number[], periodX?: number) {
  const bands: Boundary[] = []
  for (const line of borders.horizontal) {
    const last = bands.at(-1)
    if (last && line.y - last.y < 2) last.lines.push(line)
    else bands.push({ y: line.y, lines: [line] })
  }
  return bands.filter(({ lines }) => {
    // 即使所有星期栏都跨节，节次列本身仍有分隔线。
    if (periodX != null && lines.some((l) => crosses(l, periodX))) return true
    return xs.filter((x) => lines.some((l) => crosses(l, x))).length >= Math.ceil(xs.length / 2)
  })
}

function rowBounds(periods: Line, bands: Boundary[], headY: number) {
  const cuts: (Boundary | undefined)[] = []
  for (let i = 0; i <= periods.length; i++) {
    const from = i === 0 ? headY : periods[i - 1].y
    const to = periods[i]?.y ?? Infinity
    cuts.push(bands.find((b) => from < b.y && b.y < to))
  }
  return cuts
}

function columnIndex(xs: number[], edges: number[] | undefined, p: Piece) {
  if (!edges) return nearest(xs, center(p))
  const x = center(p)
  return xs.findIndex((_, i) => edges[i] <= x && x < edges[i + 1])
}

// PDF 的阅读顺序不一定是绘制顺序。先转到页面坐标，再校正整页侧向文字的基线。
async function readLines(page: PDFPageProxy): Promise<Page> {
  const viewport = page.getViewport({ scale: 1 })
  const { items } = await page.getTextContent()
  const votes = [0, 0, 0, 0]
  const pieces: Piece[] = []
  let count = 0
  for (const item of items) {
    if (!('str' in item)) continue
    const text = item.str.trim()
    if (!text) continue
    count += text.length
    if (count > 100000 || pieces.length >= 30000)
      throw new PdfInputError('该页文字过多，请仅保留课表区域后重试。')
    const [a, b, , , x, y] = Util.transform(viewport.transform, item.transform)
    const direction = (Math.round(Math.atan2(b, a) / (Math.PI / 2)) + 4) % 4
    votes[direction] += text.length
    pieces.push({ text, x, y, width: item.width, height: item.height || Math.hypot(a, b) || 10 })
  }
  const rotation = votes.indexOf(Math.max(...votes))
  for (const p of pieces) {
    for (let i = 0; i < rotation; i++) [p.x, p.y] = [p.y, -p.x]
  }
  const lines: Line[] = []
  for (const p of pieces.sort((a, b) => a.y - b.y)) {
    const line = lines.at(-1)
    if (!line || p.y - line[0].y > Math.min(p.height, line[0].height) * 0.45) lines.push([p])
    else line.push(p)
  }
  const rows = lines.map((line) => {
    const cells: Line = []
    for (const p of line.sort((a, b) => a.x - b.x)) {
      const prev = cells.at(-1)
      const gap = prev ? p.x - prev.x - prev.width : Infinity
      const h = prev ? Math.min(prev.height, p.height) : p.height
      if (!prev || gap > h * 0.75) cells.push(p)
      else {
        if (prev.text === p.text && Math.abs(prev.x - p.x) < 0.5) continue
        prev.text += (gap > h * 0.32 ? ' ' : '') + p.text
        prev.width = Math.max(prev.width, p.x + p.width - prev.x)
      }
    }
    return cells
  })
  const hasTable = rows.some((row) => row.filter(weekdayLabel).length >= 2 || listHeader(row))
  const emptyBorders = { horizontal: [], vertical: [] }
  const borders = hasTable ? await readBorders(page, rotation).catch(() => emptyBorders) : emptyBorders
  return { lines: rows, borders }
}

// 无表格线时，以相邻标签的中点估算边界。
function nearest(coords: number[], pos: number) {
  const next = coords.findIndex((v, i) => i > 0 && pos < middle(v, coords[i - 1]))
  return next < 0 ? coords.length - 1 : next - 1
}

function gridPage({ lines, borders }: Page, cfg: SemesterConfig) {
  for (const [head, line] of lines.entries()) {
    const weekdays = line.filter(weekdayLabel)
    const ids = weekdays.map(weekdayLabel)
    if (new Set(ids).size < 2 || ids.length > 7) continue
    const edges = columnEdges(weekdays, borders)
    const xs = weekdays.map((p, i) => (edges ? middle(edges[i], edges[i + 1]) : center(p)))
    const left = edges?.[0] ?? xs[0] - (xs[1] - xs[0]) / 2
    const right = edges?.at(-1) ?? xs.at(-1)! + (xs.at(-1)! - xs.at(-2)!) / 2
    const body = lines.slice(head + 1)
    const periods = body.flatMap((row) => {
      const label = row.filter((p) => center(p) < left && section(p.text).startSection).at(-1)
      return label ? [label] : []
    })
    if (!periods.length || periods.length > 32) continue
    const ys = periods.map((p) => p.y)
    const bands = boundaries(borders, xs, center(periods[0]))
    const cuts = rowBounds(periods, bands, weekdays[0].y)
    const bottom =
      cuts.at(-1)?.y ?? ys.at(-1)! + (ys.length > 1 ? (ys.at(-1)! - ys.at(-2)!) / 2 : ys[0] - line[0].y)
    const rowEnds = ys.map((y, i) => cuts[i + 1]?.y ?? (i + 1 < ys.length ? middle(y, ys[i + 1]) : bottom))
    const cells = periods.map(() => xs.map(() => [] as string[]))
    for (const row of body) {
      const y = row[0].y
      if (y <= (cuts[0]?.y ?? weekdays[0].y) || y > bottom || pageNumber.test(content(row))) continue
      const r = rowEnds.findIndex((end) => y <= end)
      const parts = xs.map(() => [] as string[])
      for (const p of row) {
        if (center(p) < left || center(p) >= right || p.x < left - p.height || !p.text) continue
        const index = columnIndex(xs, edges, p)
        if (index >= 0) parts[index].push(p.text)
      }
      parts.forEach((s, c) => {
        if (s.length) cells[r][c].push(s.join(' '))
      })
    }
    const grid = gridOf([
      ['节次', ...ids.map((id) => '周' + id)],
      ...cells.map((row, r) => [periods[r].text, ...row.map((cell) => cell.join('\n'))]),
    ])
    // 合并格的标题与周次、教师等可能分落在两条节次基线两侧。
    for (let col = 1; col <= xs.length; col++) {
      // 上下封闭且中间缺线才认作跨节。即使连续跨三节，中间各行也属于同一格。
      const separated = cuts.map((cut) => cut?.lines.some((l) => crosses(l, xs[col - 1])))
      const first = separated.indexOf(true)
      const last = separated.lastIndexOf(true)
      let start = 1
      for (let r = 1; r < grid.length; r++) {
        const cell = grid[r][col]
        const prev = grid[start][col]
        const continuation =
          /^(?:(?:上课|授课|任课)?(?:周次|节次|教师|老师|教室|地点|场地)\s*[:：]|第?\s*\d+[\d,、，~至—\- ]*(?:节|周)|[单双每全]周)/.test(
            cell.value,
          )
        const edge = r - 1
        const merged = separated[edge] === false && first >= 0 && first < edge && edge < last
        // 有明确横线时，不能因为上一节的教室或教师靠近下一行就扩大节次。
        const inferred =
          !cuts[edge] &&
          prev.value &&
          continuation &&
          !(block(prev.value).weeksRaw && block(cell.value).weeksRaw)
        if (r > start && (merged || inferred)) {
          prev.value = [prev.value, cell.value].filter(Boolean).join('\n')
          prev.span++
          cell.value = ''
        } else start = r
      }
    }
    const result = table(grid, cfg, 'file-pdf')
    if (result.items.length) return result
  }
}

function listHeader(row: Line) {
  const map = mapping(row.map((p) => p.text))
  return (
    row.length >= 3 &&
    row.length <= 40 &&
    [map.name, map.day, map.period ?? map.start, map.weeks].filter((i) => i != null).length >= 2
  )
}

// 只在同一对横线之间、且仅有一行其他字段时拼接折行课名，保留表外注记。
function listLines(lines: Line[], header: Line, borders: Borders, edges?: number[]) {
  const xs = header.map(center)
  const name = mapping(header.map((p) => p.text)).name
  if (name == null) return lines
  const bands = boundaries(borders, xs)
  if (bands.length < 2) return lines
  const result: Line[] = []
  let start = 0
  for (let i = 0; i < bands.length; i++) {
    let end = start
    while (end < lines.length && lines[end][0].y < bands[i].y) end++
    const group = lines.slice(start, end)
    start = end
    const body = group.filter((row) => row.length > 1)
    const isName = (p: Piece) => columnIndex(xs, edges, p) === name
    if (
      !i ||
      body.length !== 1 ||
      group.length < 2 ||
      group.some((row) => row.length === 1 && !isName(row[0]))
    ) {
      result.push(...group)
      continue
    }
    const parts = group.flat().filter(isName)
    const text = parts
      .map((p) => p.text)
      .join(' ')
      .replace(/(\p{Script=Han}) (?=\p{Script=Han})/gu, '$1')
    const row = body[0].filter((p) => !isName(p))
    row.push({ ...parts[0], text })
    result.push(row)
  }
  return result.concat(lines.slice(start))
}

function reconstruct(pages: Page[], cfg: SemesterConfig) {
  const result = empty('file-pdf')
  const rows: string[][] = []
  let header: Line = []
  for (const page of pages) {
    const lines = page.lines
    const grid = gridPage(page, cfg)
    if (grid) {
      result.detectedFormat = 'grid'
      result.items.push(...grid.items)
      result.unparsedLines.push(...grid.unparsedLines)
      continue
    }
    const start = lines.findIndex(listHeader)
    if (start >= 0) header = lines[start]
    if (header.length) {
      const cols = header.map(center)
      const titles = header.map((p) => p.text)
      if (!rows.length) rows.push(titles)
      const canonical = rows[0]
      const indices = titles.map((t) => canonical.indexOf(t))
      const edges = columnEdges(header, page.borders)
      for (const row of listLines(lines.slice(start + 1), header, page.borders, edges)) {
        if (pageNumber.test(content(row)) || content(row) === content(header)) continue
        if (row.length < 2 || indices.includes(-1)) {
          result.unparsedLines.push(content(row))
          continue
        }
        const fields = canonical.map(() => '')
        for (const p of row) {
          // 左对齐的长课名可能跨过列中心的分界，优先采用与表头相同的左边界。
          const aligned = header.findIndex((h) => Math.abs(h.x - p.x) < p.height * 0.4)
          const column = edges ? columnIndex(cols, edges, p) : -1
          const i = indices[column >= 0 ? column : aligned >= 0 ? aligned : nearest(cols, center(p))]
          fields[i] = (fields[i] + ' ' + p.text).trim()
        }
        rows.push(fields)
      }
      continue
    }
    const paragraphs = lines.map(content).filter((line) => !pageNumber.test(line))
    // 标题和通知不要并入下一门课的名称。
    const text = paragraphs.map((line) => (/(?:课程表|课表|通知)$/.test(line) ? '\n' + line + '\n' : line))
    for (const raw of blocks(text.join('\n'))) {
      const fields = block(raw)
      if (!fields.dayOfWeek && !fields.startSection && !fields.weeksRaw) result.unparsedLines.push(raw)
      else {
        result.items.push(draft(fields, cfg, raw))
        if (result.detectedFormat === 'unknown') result.detectedFormat = 'blocks'
      }
    }
  }
  if (rows.length > 1) {
    const list = table(gridOf(rows), cfg, 'file-pdf')
    if (!result.items.length) return { ...list, unparsedLines: result.unparsedLines }
    // 混排时只合并草稿，避免手动映射时丢弃网格或段落课程。
    result.items.push(...list.items)
    result.warnings.push('此 PDF 含多种版式，请逐条核对清单课程。')
  }
  return result
}

export async function parsePdf(bytes: Uint8Array, cfg: SemesterConfig): Promise<ParseResult> {
  const options = {
    data: new Uint8Array(bytes), // Worker 会接管底层缓冲区，调用者仍可重试和复核原件。
    cMapUrl: node ? 'node_modules/pdfjs-dist/cmaps/' : '/cmaps/',
    cMapPacked: true,
    useWorkerFetch: false,
    disableFontFace: true,
    useSystemFonts: false,
    useWasm: false,
    isEvalSupported: false,
    verbosity: 0,
  }
  const task = getDocument(options)
  const pages: Page[] = []
  try {
    const doc = await task.promise
    if (doc.numPages > 20) throw new PdfInputError('PDF 超过 20 页，请仅保留课表所在页面后重试。')
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      pages.push(await readLines(page))
      page.cleanup()
    }
  } catch (err) {
    if (err instanceof PdfInputError) throw err
    if (err instanceof Error && err.name === 'PasswordException')
      throw new Error('该 PDF 已加密保护，请先解除密码后再导入。')
    throw new Error(damaged)
  } finally {
    await task.destroy()
  }
  if (!pages.some((page) => page.lines.some((line) => /[\p{L}\p{N}]/u.test(content(line)))))
    throw new PdfInputError(
      '该 PDF 为扫描或图片格式，不含可选文字。请导出文字版 PDF、Excel 或 HTML，或复制课表文字粘贴导入。',
    )
  const result = reconstruct(pages, cfg)
  if (!result.items.length)
    throw new PdfInputError(
      '未识别到课程。请核对 PDF 是否含星期、节次与周次，或改用 Excel、HTML 或粘贴导入。',
    )
  return result
}
