import { existsSync, readFileSync } from 'node:fs'
import { join, resolve, delimiter } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const windows = process.platform === 'win32'
export function gradle(cwd, env, args, stdio = 'pipe') {
  return spawnSync(windows ? 'cmd.exe' : './gradlew', windows ? ['/d', '/c', 'gradlew.bat', ...args] : args, {
    cwd,
    env,
    windowsHide: true,
    encoding: 'utf8',
    stdio,
  })
}

export function doctor() {
  const env = { ...process.env }
  const kit = env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'ShikeBuildTools')
  const local = kit && existsSync(join(kit, 'jdk21', 'bin', 'javac.exe')) && existsSync(join(kit, 'sdk'))
  if (local) {
    env.JAVA_HOME ||= join(kit, 'jdk21')
    env.GRADLE_USER_HOME ||= join(kit, 'gradle')
    env.ANDROID_USER_HOME ||= join(kit, 'android-user')
  }
  const sdk =
    env.ANDROID_HOME ||
    env.ANDROID_SDK_ROOT ||
    (local ? join(kit, 'sdk') : join(env.LOCALAPPDATA || '', 'Android', 'Sdk'))
  const errors = []
  const check = (name, ok, message) => {
    console.log((ok ? '正常  ' : '缺失  ') + name)
    if (!ok) errors.push(message)
  }
  if (env.JAVA_HOME) env.PATH = join(env.JAVA_HOME, 'bin') + delimiter + process.env.PATH
  // Windows 环境变量键不区分大小写，子进程不应同时收到 Path 和 PATH。
  if (windows && env.Path && env.PATH) delete env.Path
  check('Node.js ' + process.version, Number(process.versions.node.split('.')[0]) >= 22, '安装 Node.js 24')
  const javac = spawnSync('javac', ['-version'], { env, windowsHide: true, encoding: 'utf8' })
  const version = (javac.stdout || javac.stderr || '').trim()
  check(
    'JDK 21 ' + version,
    javac.status === 0 && /^javac 21[. ]/.test(version),
    '安装 JDK 21 并设置 JAVA_HOME。Capacitor 7 插件声明了 Java 21 工具链。',
  )
  for (const k of ['ANDROID_HOME', 'ANDROID_SDK_ROOT']) console.log(k + '  ' + (env[k] ? '已设置' : '未设置'))
  if (env.ANDROID_HOME && env.ANDROID_SDK_ROOT && resolve(env.ANDROID_HOME) !== resolve(env.ANDROID_SDK_ROOT))
    errors.push('ANDROID_HOME 和 ANDROID_SDK_ROOT 请指向同一个 SDK 目录')
  if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT && existsSync(sdk))
    console.log(local ? '使用本机隔离目录 ShikeBuildTools/sdk' : '使用默认 SDK 目录')
  env.ANDROID_HOME = env.ANDROID_SDK_ROOT = resolve(sdk)
  check('Android SDK', existsSync(sdk), '用 Android Studio SDK Manager 安装 SDK 并设置 ANDROID_HOME')
  check(
    'platforms;android-35',
    existsSync(join(sdk, 'platforms/android-35/android.jar')),
    '安装 Android SDK Platform 35',
  )
  check(
    'platform-tools',
    existsSync(join(sdk, 'platform-tools', windows ? 'adb.exe' : 'adb')),
    '安装 Android SDK Platform-Tools',
  )
  const buildTools = join(sdk, 'build-tools', '34.0.0')
  check(
    'build-tools;34.0.0',
    ['aapt', 'aapt2', 'zipalign'].every((n) => existsSync(join(buildTools, n + (windows ? '.exe' : '')))) &&
      existsSync(join(buildTools, 'lib/apksigner.jar')),
    '安装 Android SDK Build-Tools 34.0.0（AGP 8.7.2）',
  )
  const wrapper = [
    'gradle/wrapper/gradle-wrapper.jar',
    'gradle/wrapper/gradle-wrapper.properties',
    windows ? 'gradlew.bat' : 'gradlew',
  ].every((n) => existsSync(join('android', n)))
  check('Gradle Wrapper', wrapper, '还原 android/ 下的 Gradle Wrapper')
  if (wrapper) {
    const pin = readFileSync('android/gradle/wrapper/gradle-wrapper.properties', 'utf8').match(
      /gradle-([\d.]+)-bin/,
    )?.[1]
    if (!errors.length) {
      const result = gradle('android', env, ['--version'])
      check(
        'Gradle ' + pin,
        result.status === 0 && result.stdout.includes('Gradle ' + pin),
        '检查 Gradle 分发包下载或缓存 ' + (result.stderr || '').split('\n')[0],
      )
    } else console.log('Gradle ' + pin + '  环境不完整，跳过运行检查')
  }
  if (errors.length) throw Error(errors.join('\n') + '\n完成后重试 npm run android:doctor')
  return { env, buildTools }
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    doctor()
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
