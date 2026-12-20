# 拾课 · 我的课程表

拾课把教务系统导出的表格或粘贴的文本转换为日课表和周课表。导入、校对、排课和导出都在设备上完成，无需注册。Android 应用可以独立离线运行，Windows 和 iPad 可通过浏览器使用。

**[拾课 v0.2.0 发布说明](https://github.com/Hangchen2006/shike-timetable/releases/tag/v0.2.0)** · [Android 调试版 APK](https://github.com/Hangchen2006/shike-timetable/releases/download/v0.2.0/shike-v0.2.0-android-debug.apk) · [完整 ZIP](https://github.com/Hangchen2006/shike-timetable/releases/download/v0.2.0/shike-v0.2.0.zip) · [SHA-256 校验值](https://github.com/Hangchen2006/shike-timetable/releases/download/v0.2.0/SHA256SUMS.txt)

下载前请先登录有仓库访问权限的 GitHub 账号。完整 ZIP 包含 Windows 启动器、Web 应用、同一份 APK、练习样例和使用说明。GitHub 自动生成的 Source code 压缩包供开发使用。

## 功能特点

- **导入与校对**　支持粘贴教务表格和文本，或打开 XLS、XLSX、CSV、HTML、HTM 文件。预览时可调整列映射、补全课程并检查时间冲突。原文件只读。
- **查看与编辑**　支持多套课表、单双周、指定周次、连续节次、日视图和周视图。可修改课程、教师、教室、颜色及作息。
- **导出与迁移**　可保存高清 PNG、整学期 ICS 日历和 JSON 同步包。Android 支持系统分享和选择文件保存位置。设备间通过 JSON 手动迁移。

## 安装与运行

| 设备 | 运行环境 | 安装和启动 |
| --- | --- | --- |
| Android | 最低 API 23，已在 Android 15 模拟器验证 | 下载 APK 或从完整 ZIP 取出 APK，用文件管理器点开安装「拾课」。启动后可断网使用，无需电脑。 |
| Windows | 已在 Windows 11、Node.js 24、Chrome 159 和 Edge 159 验证 | 安装 [Node.js 24](https://nodejs.org/)，完整解压 ZIP，在 `v0.2.0` 目录双击 `启动课程表.bat`。无需安装 npm 依赖。 |
| iPad | Safari，和运行拾课的电脑在同一可信局域网 | 打开电脑启动窗口里「同一 Wi-Fi」的完整地址。可点「分享 → 添加到主屏幕」。普通局域网 HTTP 访问需要电脑服务保持在线。 |

Windows 使用期间请保留启动窗口。如果浏览器未自动打开，访问窗口显示的地址，默认为 `http://localhost:4173/`。端口占用时会切换到下一可用端口。按 Ctrl+C 可停止服务。服务监听所有 IPv4 接口，请仅在可信网络中开启。浏览器通过 localhost 或 HTTPS 完整缓存页面后可离线刷新。

Android 包名为 `local.shike.timetable`，版本名 `0.2.0-mobile`，版本号 `201`。这是本地调试签名的 Debug 包，未上架应用商店。安装前可在 PowerShell 用 `Get-FileHash -Algorithm SHA256 .\shike-v0.2.0-android-debug.apk` 与发布页校验值对照。

## 第一次生成课表

1. 打开「设置」，将第一周的周一改为实际开学日期，核对作息。默认 20 周、每日 12 节，可设置 1–30 周、每日 6–16 节。
2. 点「从教务导入 → 文件导入」，选择随包的 [examples/sample-list.csv](examples/sample-list.csv)。已有课表时从「导入」进入。预览应显示 4 门课、待补全 0 条。
3. 保持「新建课表」，填入「练习课表」，点「生成课程表」。切到「周视图」，对照周一第 1–2 节。第 1 周是高等数学（A301），第 2 周是线性代数（B202）。
4. 点「导出」保存 PNG、ICS 或 JSON。样例整学期应有 35 个日程。ICS 按当地时间生成，重复导入可能产生重复日程。Android 如需保留文件，请选择「保存到文件」。

也可以粘贴以下两行，点「开始解析」，核对后生成课表。

```text
高等数学 周一 第1-2节 1-15周(单) 教室：A301 教师：陈老师
线性代数 周一 第1-2节 2-16周(双) 教室：B202 教师：李老师
```

使用自己的教务文件时，单个文件最多 15 MB。Excel 读取首张工作表，HTML 会优先选择匹配的表格。粘贴表格请保留星期和节次表头。遇到不连续的节次（如 1、2、4 节），请拆成第 1–2 节和第 4 节。不同学校的格式有差异，生成前请检查未识别行、单双周和地点。

## 备份、升级与回退

- **备份与换机**　点「导出 → 导出同步包」，勾选「包含全部课表」，将 JSON 另存到软件目录外。在目标设备点「导入 → 同步包」，核对后确认。不要将个人课表或备份提交到仓库。
- **数据位置**　Android 和浏览器分别保存数据。Web 端使用 `localStorage`，主键为 `timetable_studio_v1`，损坏备份键为 `timetable_studio_v1_corrupted_backup`。换浏览器、主机名或端口可能看到不同的课表。避免在多个标签页同时改同一份数据。
- **Windows**　升级前导出全部课表并保留旧目录。关闭旧服务，在原浏览器和端口启动新版。若看到旧页面，等几秒再刷新。回退时关闭新版，启动保留的旧目录或解压 [v0.1.0-mvp 旧版 ZIP](https://github.com/Hangchen2006/shike-timetable/releases/download/v0.2.0/shike-v0.1.0-mvp.zip)，按需导入备份。
- **Android**　同包名覆盖安装需要签名一致。卸载或清除应用数据前，先导出并确认能读取备份。自行构建的 APK 可能使用不同的调试签名。

## 技术栈与开发环境

Web 使用 React 19、TypeScript 5.9、Vite 7、lucide-react 和 SheetJS 0.20.3（`xlsx` 指向 `@e965/xlsx`）。静态服务使用 Node.js，Android 使用 Capacitor 7、Java 和系统文件选择器。测试使用 Vitest、jsdom、playwright-core 和 sharp。依赖版本见 [package-lock.json](package-lock.json)。

### 从源码运行

在项目根目录的 PowerShell 执行以下命令。开发环境实测 Node.js 24.21.0 和 npm 11.19.0，首次安装依赖需要联网。

```powershell
npm.cmd ci
npm.cmd run dev
```

开发时访问终端显示的 Vite 地址。停止开发服务后，可运行检查、构建并启动生产版本。

```powershell
npm.cmd test
npm.cmd run build
npm.cmd start
```

`npm.cmd run build` 包含 `npm.cmd run typecheck`、Vite 构建和离线缓存清单生成。如部署到自己的静态站点，需将 `dist/` 的内容放到站点根路径。

### 构建与复测

| 任务 | 命令与说明 |
| --- | --- |
| 更新图标 | 修改 SVG 后执行 `node scripts/icons.mjs` |
| 生成 Windows / Web 候选目录 | `npm.cmd run candidate`，首次输出到 `candidate/v0.2.0-mobile/`，再次执行会追加序号 |
| 浏览器测试 | 先生成候选目录，再运行 `npm.cmd run test:ui`。默认用本机 Chrome，设 `$env:CHANNEL='msedge'` 可改用 Edge。可用 `npm.cmd run test:ui -- <目录>` 指定解压目录 |
| 升级与重启测试 | `node tests/upgrade.mjs <旧版目录> <新版目录>`，两目录根部均须有 `启动课程表.bat` |
| Android 环境与资源 | `npm.cmd run android:doctor` 检查工具链，`npm.cmd run android:sync` 构建并同步 Web 资源和插件 |
| Android 调试包 | `npm.cmd run android:apk` 自动同步、执行 `assembleDebug`、核对签名与资源，将 APK 写入 `candidate/` |

浏览器回归脚本使用 Windows 的 BAT 启动器和独立的浏览器配置。手动测试可设 `SHIKE_NO_OPEN=1` 禁止自动打开浏览器，或用 `PORT` 指定端口。

Android 工程已包含在仓库中。使用 JDK 21、Android SDK Platform 35、Build-Tools 34.0.0、Platform-Tools 和 Gradle Wrapper 8.11.1。设置 `JAVA_HOME` 与 `ANDROID_HOME`，首次构建需联网下载依赖。项目路径有中文或空格时，脚本会在纯英文、无空格的临时目录构建。请保留签名密钥的本地备份。

### 代码结构

- [src/core](src/core) 处理导入、周次、冲突和存储，[src/components](src/components) 实现课表、预览、编辑和设置。
- [src/exporters](src/exporters) 生成 PNG、ICS 和 JSON，[src/platform](src/platform) 处理浏览器与原生能力。
- [android](android) 包含 Android 工程和文件保存插件，[server](server) 提供 Windows 启动器及静态服务。[tests](tests) 包含单元测试和浏览器回归脚本。

## 验证范围

v0.2.0 的 47 项单元测试通过，Windows 11 上通过 Chrome、Edge 的解压运行、导入导出、离线刷新及旧版升级测试。Android 15 模拟器通过断网安装、导入、文件保存和重启验证。尚未实测小米 HyperOS 和 iPad 真机、主屏幕安装、跨设备局域网连接、真实高校文件、第三方接收分享、系统日历导入及 Windows 10。
