import type { ParseResult, SemesterConfig } from '../../types/schedule'
import { draft, expandSections } from '../draft'
import { blocks, block } from './normalize'
import { csv, decodeText } from './csvParser'
import { gridOf, htmlTables } from './htmlParser'
import { excel } from './excelParser'
import { empty, table } from './table'
export { labels, remap } from './table'

function html(input: string, cfg: SemesterConfig, source: ParseResult['sourceType']) {
  const tables = htmlTables(input).map((g) => table(g, cfg, source))
  const score = (r: ParseResult) => r.items.filter((i) => !i.issues.length).length * 1000 + r.items.length
  return tables.sort((a, b) => score(b) - score(a))[0] || empty(source)
}
export function paste(text: string, cfg: SemesterConfig, markup = ''): ParseResult {
  const rich = markup || text
  if (/<table[\s>]/i.test(rich)) {
    const result = html(rich, cfg, 'paste-html')
    if (result.items.length || !text.trim() || !markup) return result
  }
  if (!text.trim()) throw new Error('请先粘贴教务课表内容')
  if (text.includes('\t') || /^(?:课程名称|课程名|课程|科目|节次|时间|星期),/m.test(text))
    return table(gridOf(csv(text, text.includes('\t') ? '\t' : ',')), cfg, 'paste-text')
  const result = empty('paste-text')
  result.detectedFormat = 'blocks'
  for (const raw of blocks(text.replace(/\r/g, ''))) {
    const fields = block(raw)
    if (!fields.dayOfWeek && !fields.weeksRaw && !fields.startSection) result.unparsedLines.push(raw)
    else result.items.push(draft(fields, cfg, raw))
  }
  return expandSections(result, cfg)
}
export async function parseFile(name: string, bytes: Uint8Array, cfg: SemesterConfig) {
  const ext = name.split('.').pop()?.toLowerCase()
  if (bytes.length > 15 * 1024 * 1024) throw new Error('文件过大，请仅保留课表区域后重试（限 15 MB）')
  if (ext === 'pdf') {
    if (!bytes.length) throw new Error('PDF 文件为空，请重新导出后再选择')
    if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes('%PDF-'))
      throw new Error('无法识别该 PDF 文件，可能已损坏或不是有效的 PDF，请重新导出后重试。')
    const { parsePdf } = await import('./pdfParser').catch(() => {
      throw new Error('PDF 解析组件未加载，请确认应用或离线缓存完整后重试。')
    })
    return parsePdf(bytes, cfg)
  }
  if (!bytes.length) throw new Error('文件为空，请重新选择')
  if (
    ext === 'html' ||
    ext === 'htm' ||
    ((ext === 'xls' || ext === 'xlsx') && /^\s*</.test(decodeText(bytes.subarray(0, 512))))
  )
    return html(decodeText(bytes), cfg, 'file-html')
  if (ext === 'csv') {
    const text = decodeText(bytes)
    return table(gridOf(csv(text, text.includes('\t') ? '\t' : ',')), cfg, 'file-csv')
  }
  if (ext === 'xls' || ext === 'xlsx') {
    if (bytes[0] !== 0xd0 && bytes[0] !== 0x50 && bytes[0] !== 0x09)
      throw new Error('无法识别 Excel 文件，请另存为 XLSX 或 CSV 后重试')
    try {
      return table(await excel(bytes), cfg, 'file-excel')
    } catch {
      throw new Error('无法读取 Excel，请检查首张工作表，或另存为 CSV 后重试')
    }
  }
  throw new Error('不支持 .' + ext + ' 文件，请选择 PDF、HTML、Excel、CSV 或直接粘贴')
}
