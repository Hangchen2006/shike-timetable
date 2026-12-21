import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { version } from 'node:process'
const base = 'candidate/v' + JSON.parse(readFileSync('package.json', 'utf8')).version
let dir = base
for (let i = 2; existsSync(dir); i++) dir = base + '-' + i
mkdirSync(dir, { recursive: true })
for (const name of ['server', 'dist']) cpSync(name, dir + '/' + name, { recursive: true })
// 只复制随软件提供的示例，避免把个人导入文件带进候选包。
for (const name of ['sample-list.csv', 'sample-grid.csv', 'sample-zhengfang.html', 'sample-timetable.pdf'])
  cpSync('examples/' + name, dir + '/examples/' + name)
cpSync('README-candidate.md', dir + '/候选版说明.md')
const bat = readFileSync('server/启动课程表.bat', 'utf8')
writeFileSync(dir + '/启动课程表.bat', bat.replace('%~dp0server', '%~dp0server\\server'))
const licenses = []
for (const name of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'xlsx',
  'pdfjs-dist',
  '@capacitor/core',
  '@capacitor/android',
  '@capacitor/app',
  '@capacitor/filesystem',
  '@capacitor/share',
  '@capacitor/status-bar',
  '@capacitor/synapse',
  'tslib',
]) {
  const root = 'node_modules/' + name + '/'
  const pkg = JSON.parse(readFileSync(root + 'package.json', 'utf8'))
  const license = ['LICENSE', 'LICENSE.txt', 'LICENSE.md'].find((s) => existsSync(root + s))
  licenses.push(pkg.name + ' ' + pkg.version + '\n' + readFileSync(root + license, 'utf8'))
}
licenses.push('Adobe CMaps\n' + readFileSync('node_modules/pdfjs-dist/cmaps/LICENSE', 'utf8'))
writeFileSync(dir + '/licenses.txt', licenses.join('\n\n'))
console.log('本地候选包 ' + dir + ' · Node ' + version)
