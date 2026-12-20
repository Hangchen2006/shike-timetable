import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { version } from 'node:process'
const base = 'candidate/v' + JSON.parse(readFileSync('package.json', 'utf8')).version
let dir = base
for (let i = 2; existsSync(dir); i++) dir = base + '-' + i
mkdirSync(dir, { recursive: true })
for (const name of ['server', 'dist', 'examples']) cpSync(name, dir + '/' + name, { recursive: true })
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
writeFileSync(dir + '/licenses.txt', licenses.join('\n\n'))
console.log('本地候选包 ' + dir + ' · Node ' + version)
