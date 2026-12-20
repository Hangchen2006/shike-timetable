export function decodeText(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 254) return new TextDecoder('utf-16le').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gbk').decode(bytes)
  }
}
export function csv(input: string, separator = ',') {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const rows: string[][] = []
  let row: string[] = [],
    value = '',
    quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '"' && (quoted || !value)) {
      if (quoted && text[i + 1] === '"') {
        value += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && (c === separator || c === '\n')) {
      row.push(value.trim())
      value = ''
      if (c === '\n') {
        rows.push(row)
        row = []
      }
    } else value += c
  }
  if (quoted) throw new Error('CSV 引号没有闭合，请检查文件后重试')
  row.push(value.trim())
  rows.push(row)
  return rows.filter((r) => r.some(Boolean))
}
