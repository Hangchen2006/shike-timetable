import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const path = 'dist/sw.js'
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => (f.parentPath + '/' + f.name).replaceAll('\\', '/').replace(/^dist/, ''))
  .sort()
const hash = createHash('sha256')
for (const file of files) hash.update(file).update(readFileSync('dist' + file))
const assets = files.filter((f) => f !== '/sw.js')
if (!assets.includes('/index.html')) throw new Error('缺少生产入口')
writeFileSync(
  path,
  readFileSync(path, 'utf8')
    .replace('__REVISION__', hash.digest('hex').slice(0, 16))
    .replace("['__ASSETS__']", JSON.stringify(assets)),
)
