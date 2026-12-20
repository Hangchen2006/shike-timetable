import { gridOf, merge } from './htmlParser'

export async function excel(bytes: Uint8Array) {
  const xlsx = await import('xlsx')
  const book = xlsx.read(bytes, { type: 'array', sheets: 0, cellHTML: false })
  const sheet = book.Sheets[book.SheetNames[0]]
  if (!sheet?.['!ref']) throw new Error('工作表为空，请将课表放在第一个工作表')
  const range = xlsx.utils.decode_range(sheet['!ref'])
  if (range.e.r > 5000 || range.e.c > 128) throw new Error('工作表过大，请只保留课程表区域')
  const rows = xlsx.utils.sheet_to_json<string[]>(sheet, { header: 1, defval: '', raw: false, range: 0 })
  const grid = gridOf(rows)
  for (const { s, e } of sheet['!merges'] || []) {
    const col = s.c - range.s.c
    if (grid[s.r]?.[col]) merge(grid, s.r, col, e.r - s.r + 1, e.c - s.c + 1)
  }
  return grid
}
