export interface Cell {
  value: string
  span: number
}
export type Grid = Cell[][]
export function gridOf(rows: string[][]): Grid {
  return rows.map((row) => row.map((value) => ({ value, span: 1 })))
}
export function merge(grid: Grid, r: number, c: number, height: number, width: number) {
  if (height > 1000 || width > 128 || c > 512) throw new Error('表格合并范围异常，请精简后再导入')
  const cell = grid[r][c]
  cell.span = height
  for (let i = 0; i < height && r + i < grid.length; i++)
    for (let j = 0; j < width; j++) grid[r + i][c + j] = i === 0 ? cell : { value: '', span: 0 }
}

export function htmlTables(input: string) {
  // Keep copied markup inert. Only cell text leaves the template.
  const template = document.createElement('template')
  template.innerHTML = input
  const fragment = template.content
  fragment.querySelectorAll('script,style,noscript,iframe,[hidden]').forEach((n) => n.remove())
  fragment.querySelectorAll('br,hr').forEach((n) => n.replaceWith(n.tagName === 'HR' ? '\n\n' : '\n'))
  fragment.querySelectorAll('div,p,li').forEach((n) => n.append('\n'))
  return Array.from(fragment.querySelectorAll('table'), (table) => {
    const rows = Array.from(table.rows)
    const grid: Grid = rows.map(() => [])
    rows.forEach((row, r) => {
      let col = 0
      for (const td of row.cells) {
        while (grid[r][col]) col++
        const value = (td.textContent || '')
          .replace(/\r/g, '')
          .replace(/[ \t]+/g, ' ')
          .trim()
        grid[r][col] = { value, span: 1 }
        merge(grid, r, col, td.rowSpan || rows.length - r, td.colSpan)
        col += td.colSpan
      }
    })
    return grid
  })
}
