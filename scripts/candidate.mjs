import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { version } from 'node:process'
import { basename, join } from 'node:path'
import AdmZip from 'adm-zip'
const dest = process.env.SHIKE_CANDIDATE_DIR || 'candidate'
const base = join(dest, 'v' + JSON.parse(readFileSync('package.json', 'utf8')).version)
const archive = (dir) => join(dest, '拾课-' + basename(dir) + '-候选版.zip')
let dir = base
for (let i = 2; existsSync(dir) || existsSync(archive(dir)); i++) dir = base + '-' + i
mkdirSync(dir, { recursive: true })
for (const name of ['server.mjs', 'auth.mjs', 'syncStore.mjs', 'validate.mjs', '启动课程表.bat'])
  cpSync('server/' + name, dir + '/server/' + name)
cpSync('dist', dir + '/dist', {
  recursive: true,
  filter: (path) => !/(^|[\\/])(sync-data|bundles|users\.json|sessions\.json)$/i.test(path),
})
// 只复制随软件提供的示例，避免把个人导入文件带进候选包。
for (const name of [
  'sample-list.csv',
  'sample-grid.csv',
  'sample-zhengfang.html',
  'sample-timetable.pdf',
  'sample-bell-schedule.png',
])
  cpSync('examples/' + name, dir + '/examples/' + name)
cpSync('README-candidate.md', dir + '/候选版说明.md')
for (const name of [
  'Dockerfile',
  'Dockerfile.dockerignore',
  'docker-compose.yml',
  'Caddyfile.example',
  'nginx.conf.example',
  'shike-sync.service.example',
  '阿里云部署指南.md',
])
  cpSync('deploy/aliyun/' + name, dir + '/deploy/aliyun/' + name)
let bat = readFileSync('server/启动课程表.bat', 'utf8')
if (process.env.VITE_SYNC_SERVER_URL) {
  bat = bat.replace('setlocal', 'setlocal\r\nset "SHIKE_DESKTOP_CLOUD=1"')
  writeFileSync(dir + '/server/启动课程表.bat', bat)
}
writeFileSync(dir + '/启动课程表.bat', bat.replace('%~dp0server', '%~dp0server\\server'))
const licenses = []
for (const name of [
  'tesseract.js',
  'tesseract.js-core',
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
// 语言包 npm 封装只声明 MIT，实际分发的 traineddata 沿用 tessdata 的 Apache-2.0。
const eng = JSON.parse(readFileSync('node_modules/@tesseract.js-data/eng/package.json', 'utf8'))
licenses.push(
  eng.name +
    ' ' +
    eng.version +
    ' (npm wrapper: ' +
    eng.license +
    ')\neng.traineddata (4.0.0_best_int) — Apache-2.0, https://github.com/naptha/tessdata\n' +
    readFileSync('node_modules/tesseract.js-core/LICENSE', 'utf8'),
)
for (const file of ['worker.min.js', 'tesseract.min.js'])
  licenses.push(readFileSync('node_modules/tesseract.js/dist/' + file + '.LICENSE.txt', 'utf8'))
licenses.push('Adobe CMaps\n' + readFileSync('node_modules/pdfjs-dist/cmaps/LICENSE', 'utf8'))
writeFileSync(dir + '/licenses.txt', licenses.join('\n\n'))
console.log('本地候选包 ' + dir + ' · Node ' + version)
const zip = new AdmZip()
zip.addLocalFolder(dir, basename(dir))
writeFileSync(archive(dir), zip.toBuffer(), { flag: 'wx' })
console.log('Windows / Web 候选 ZIP ' + archive(dir))
