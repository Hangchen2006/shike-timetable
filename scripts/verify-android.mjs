import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import sharp from 'sharp'

const main = 'android/app/src/main'
const read = (name) => readFileSync(join(main, name), 'utf8')
const config = JSON.parse(read('assets/capacitor.config.json'))
assert.equal(config.appName, '拾课')
assert.equal(config.appId, 'local.shike.timetable')
assert.equal(config.server.androidScheme, 'https')
assert(!config.server.url)
assert.match(read('res/values/strings.xml'), /name="app_name">拾课</)
assert.match(readFileSync('android/app/build.gradle', 'utf8'), /applicationId "local.shike.timetable"/)
const plugins = JSON.parse(read('assets/capacitor.plugins.json')).map((p) => p.pkg)
for (const name of ['app', 'share', 'filesystem', 'status-bar'])
  assert(plugins.includes('@capacitor/' + name))
const manifest = read('AndroidManifest.xml')
assert.match(
  read('java/local/shike/timetable/MainActivity.java'),
  /registerPlugin\(SaveDocumentPlugin.class\)/,
)
assert.match(manifest, /androidx.core.content.FileProvider/)
assert.match(manifest, /android:authorities="\$\{applicationId\}.fileprovider"/)
assert.deepEqual(
  [...manifest.matchAll(/<uses-permission android:name="([^"]+)"/g)].map((m) => m[1]),
  ['android.permission.INTERNET'],
)
assert.match(read('res/xml/file_paths.xml'), /cache-path name="shike_exports" path="shike\/"/)
for (const [density, scale] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  for (const suffix of ['', '_round', '_foreground']) {
    const meta = await sharp(
      join(main, 'res/mipmap-' + density + '/ic_launcher' + suffix + '.png'),
    ).metadata()
    assert.equal(meta.width, (suffix === '_foreground' ? 108 : 48) * scale)
    assert.equal(meta.height, meta.width)
  }
}
assert.match(read('res/mipmap-anydpi-v26/ic_launcher.xml'), /@mipmap\/ic_launcher_foreground/)
assert.match(read('res/values/styles.xml'), /windowSplashScreenAnimatedIcon">@drawable\/splash/)
const files = readdirSync('dist', { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
assert(files.some((f) => f.name === 'index.html'))
for (const f of files) {
  const path = join(f.parentPath, f.name)
  assert(
    readFileSync(path).equals(readFileSync(join(main, 'assets/public', path.slice(5)))),
    path + ' 未同步',
  )
}
console.log(
  'T17  拾课 local.shike.timetable · 4 插件 · 5 档图标及启动图 · FileProvider · 主清单仅 INTERNET · 离线资源逐字节一致 ' +
    files.length +
    '/' +
    files.length,
)
