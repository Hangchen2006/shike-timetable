# 拾课 · 我的课程表

拾课把教务系统导出的表格、文字版 PDF 或粘贴的文本转换为日课表和周课表。导入、校对、排课和导出都在设备上完成，无需注册。Android 应用可以独立离线运行，Windows 和 iPad 可通过浏览器使用。

**[拾课 v0.10.0 发布说明](https://github.com/Hangchen2006/shike-timetable/releases/tag/v0.10.0)** · [Android 调试版 APK](https://github.com/Hangchen2006/shike-timetable/releases/download/v0.10.0/shike-v0.10.0-android-debug.apk) · [完整 ZIP](https://github.com/Hangchen2006/shike-timetable/releases/download/v0.10.0/shike-v0.10.0.zip) · [SHA-256 校验值](https://github.com/Hangchen2006/shike-timetable/releases/download/v0.10.0/SHA256SUMS.txt)

下载前请先登录有仓库访问权限的 GitHub 账号。完整 ZIP 包含 Windows 启动器、Web 应用、同一份 APK、练习样例和使用说明。GitHub 自动生成的 Source code 压缩包供开发使用。

## v0.10.0 滑动翻页与快速选周

- **日视图**　在日程区左滑看下一天，右滑看前一天。隐藏周末时，周五和下周一直接相邻。在上方日期条横滑可保持星期切换整周。
- **周视图**　在课表或空周上横滑翻周，也可使用鼠标拖动或触控板横向滚动。手机请从屏幕中间起滑，边缘留给系统返回手势。
- **选择周次**　点「第 X 周」打开四列周次面板。每格显示周一日期，小圆点标记有课的周。选择周次即可跳转，学期内可点「回到本周」。键盘支持方向键、Home、End 和 Enter。按 Esc 或 Android 返回键可取消。
- **外观**　点调色图标选择主题色和课程卡片样式。「设置 → 外观」可切换浅色、深色和跟随系统，偏好仅保存在当前设备。

首次使用可点「加载示例课表」。升级前请先[备份全部课表](#备份升级与回退)。

## 作息设置

打开「设置 → 作息时间 → 微调各节时间」，点上课或下课时刻，可滑动滚轮、点数字、按 ±1/5/10 分或用键盘输入 0830、08:30。打开「同时顺移下课」按原课时联动。切到相邻节会将当前节放入设置草稿，「取消」只放弃正在编辑的一节。用「管理」删节，保留 6–16 节。

时间冲突时可一键顺延重叠节次。临近午夜会压缩末尾时段，请重新核对。「完成」后还要点「保存设置」才会写入课表。保存前可点「恢复修改前作息」或关闭设置放弃本次更改。

新建与示例课表默认使用苏州科技大学 2026–2027 校历的 14 节作息，08:00 开始，20:45 结束。升级会保留旧课表的节数和时间。打开「设置 → 作息时间」可选择六套模板，原来的 12 节作息是「高校通用 · 冬季」。

点击「上传作息时间表截图」选择图片，电脑也可拖放或粘贴。可使用随包的 `examples/sample-bell-schedule.png` 练习。仅支持清晰的印刷体作息截图（PNG、JPG、WebP，单张不超过 15 MB）。建议裁剪到节次与起止时间区域。首次使用网页前请保持本机服务在线，等待离线缓存完成。Android 安装包已内置识别资源。

识别完成后核对每节时间。双列作息可以切换方案，大节可以拆成小节，误判为休息的时段可恢复加入。少于 6 节会补齐，超过 16 节只取前 16 节。若已有课程超过新作息的节数，先按提示补齐。点击「保存设置」应用更改，已登录时将同步作息。图片只在本机处理。识别可能漏行或误读数字，保存前可微调或恢复原作息。识别范围不含整张课程表图片、手写表与斜拍照片。

## 可选的同步服务

发布页提供通用包。未登录时可离线使用。需要同步时，在电脑端点「同步」注册账号，手机填写电脑启动窗口显示的「同一 Wi-Fi」地址，测试连接后登录同一账号。两端已有数据时先备份，再选择合并或覆盖。

部署独立同步服务后，在源码目录运行 `npm.cmd run build:cloud -- --url https://sync.example.com`，将示例换成自己的 HTTPS 根地址。首次使用先运行 `npm.cmd ci` 并准备 Android 构建环境。每次输出独立的 `candidate/cloud-*/`，含 Windows ZIP 和 Android Debug 314。只打 Web 包可追加 `--web-only`。详见[阿里云部署指南](deploy/aliyun/阿里云部署指南.md)。

专属包通过 `VITE_SYNC_SERVER_URL` 内置公开地址。手机和电脑只需登录同一账号，iPad 访问云端首页。未配置时浏览器同源连接，通用 APK 允许手填。升级时登录中的旧会话保留，退出后切回默认地址。请先备份全部课表，跨服务迁移需在新服务创建账号并确认合并。未登录的日常排课不访问同步接口。

### 服务配置与数据目录

源码执行 `npm.cmd ci`、`npm.cmd run build`、`npm.cmd start`，Node 24 同时提供页面和同步接口。开发模式下另开终端运行 `npm.cmd run dev`，接口代理到 4173。同步服务随 Windows 包提供，Android 应用 只作为客户端。不同实例的账号相互独立。

服务单进程读写，Windows 默认目录为 `%LOCALAPPDATA%\ShikeTimetable\sync-data`，其他系统为 `~/.shike-timetable/sync-data`。在启动前设置 `SHIKE_DATA_DIR` 指向包外持久目录可隔离实例。课表以 JSON 存储，需保护目录和备份。密码采用随机盐和 scrypt（N=32768、r=8、p=3，参考 [OWASP 密码存储建议](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html#scrypt)），服务端仅持久化会话令牌的 SHA-256 摘要。客户端会话存于当前站点或应用，退出可清除。不要在不信任的设备登录。

局域网 HTTP 明文传输，仅供可信网络使用。远程部署请在 HTTPS 反向代理后运行一个 Node 实例，转发根路径与 /api/（保留 Authorization，请求体允许 2 MB），限制注册和访问来源，禁止直连后端端口。只部署 dist 不提供账号服务。登录设备切回前台、联网或点「立即同步」会获取更新。

## PDF 导入与示例

### 跨节单元格

修复部分教务系统 PDF 跨节单元格中的课名、周次被拆开的问题。现在会读取闭合矩形及整表批量描边的横竖线，区分灰底、裁剪路径与实心细边框。修复只影响新的导入。旧表保持原样，可备份 JSON 后重新导入 PDF 并选择新建课表。

在「文件导入」选择[两页描边样例](tests/fixtures/pdf/stroked-2p-14sec.pdf)。默认设置下应识别 20 门、待补全 0 条、冲突 0 处。表外两行汇总列入未识别内容。生成后每日 14 节，第 1 周周一第 12–14 节为星图观测。

### 跨页网格

支持正方跨页网格 PDF、窄列折行与斜杠字段。导入超出当前每日节数的课程时，校对页会预告扩展后的节数，生成时自动补齐作息，最多 16 节。取消导入保留原表。课表下方没有固定上课时间的汇总可在「未识别内容」中核对。

开发测试可选用[两页合成课表](tests/fixtures/pdf/continuation.pdf)。按默认 14 节导入，应显示 8 门、待补全 0 条、冲突 4 处、未识别 2 条。生成后，第 1 周周一第 12–14 节为星图观测。回归测试覆盖窄列数字折行、同格多课空备注和含斜杠课名。

### 离线导入文字版 PDF

1. 打开拾课，在「从教务导入 → 文件导入」选择完整 ZIP 中的 [中文 PDF 示例](examples/sample-timetable.pdf)。支持浏览器拖放和 Android 系统文件选择器。
2. 校对页应显示 6 门课。生成后，第 1 周周一第 1–2 节是高等数学（周一帆、A301），第 2 周换成线性代数（李老师、B202）。这份 PDF 全学期共 51 个日程。
3. PDF 需有可选文字，最多 15 MB、20 页。可识别常见星期网格、多页清单和按行排列的课程。特殊字体、跨行或复杂合并格可能导致识别偏差，请核对星期、节次与周次。清单支持手动调整列映射。纯扫描件请改用文字版、Excel、HTML 或粘贴，受密码保护的文件需先解除保护。

PDF.js 6.5.438 按需加载，Worker 和中文 CMap 均由本地提供。Android 无需外网。Windows 在 localhost 或 HTTPS 完成首次缓存后可离线导入。普通局域网 HTTP 仍需电脑在线。

## 功能特点

- **导入与校对**　支持粘贴教务表格和文本，或打开 PDF、XLS、XLSX、CSV、HTML、HTM 文件。预览时可调整列映射、补全课程并检查时间冲突。原文件只读。
- **查看与编辑**　支持多套课表、单双周、指定周次、连续节次、日视图和周视图。可修改课程、教师、教室、颜色及作息。
- **导出与迁移**　可保存高清 PNG、整学期 ICS 日历和 JSON 同步包。Android 支持系统分享和选择文件保存位置。设备间可通过 JSON 手动迁移，也可登录自建服务同步。

## 安装与运行

| 设备 | 运行环境 | 安装和启动 |
| --- | --- | --- |
| Android | 最低 API 23，已在 Android 15 模拟器验证 | 下载 APK 或从完整 ZIP 取出 APK，用文件管理器点开安装「拾课」。启动后可断网使用，无需电脑。 |
| Windows | 已在 Windows 11、Node.js 24、Chrome 159 和 Edge 159 验证 | 安装 [Node.js 24](https://nodejs.org/)，完整解压 ZIP，在解压得到的版本目录双击 `启动课程表.bat`。无需安装 npm 依赖。 |
| iPad | Safari，和运行拾课的电脑在同一可信局域网 | 打开电脑启动窗口里「同一 Wi-Fi」的完整地址。可点「分享 → 添加到主屏幕」。普通局域网 HTTP 访问需要电脑服务保持在线。 |

Windows 使用期间请保留启动窗口。如果浏览器未自动打开，访问窗口显示的地址，默认为 `http://localhost:4173/`。端口占用时会切换到下一可用端口。按 Ctrl+C 可停止服务。服务监听所有 IPv4 接口，请仅在可信网络中开启。浏览器通过 localhost 或 HTTPS 完整缓存页面后可离线刷新。

Android 包名为 `local.shike.timetable`，版本名为 `0.10.0`，版本号 314。APK 采用本地调试签名，未上架应用商店。安装前可在 PowerShell 中执行 `Get-FileHash -Algorithm SHA256 .\shike-v0.10.0-android-debug.apk`，与发布页的 `SHA256SUMS.txt` 对照。完整 ZIP 内的文件使用中文名称，可用解压目录内的校验清单核对。

## 用 CSV 或粘贴文本生成课表

1. 打开「设置」，将第一周的周一改为实际开学日期，核对作息。默认 20 周、每日 14 节，可设置 1–30 周、每日 6–16 节。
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
- **Windows**　升级前导出全部课表并保留旧目录。关闭旧服务，在原浏览器和端口启动新版。若看到旧页面，等几秒再刷新。回退时关闭新版，启动保留的旧目录，或下载 [v0.2.0 完整包](https://github.com/Hangchen2006/shike-timetable/releases/tag/v0.2.0) 或 [v0.1.0-mvp 旧版 ZIP](https://github.com/Hangchen2006/shike-timetable/releases/download/v0.2.0/shike-v0.1.0-mvp.zip)，按需导入备份。
- **Android**　从同签名 APK 升级时，请先备份，再安装新版。[上一版 GitHub Release](https://github.com/Hangchen2006/shike-timetable/releases/tag/v0.3.0) 保留了旧版 APK，回退到低版本可能需要卸载后重装。卸载或清除应用数据前，先导出并确认能读取备份。自行构建的 APK 可能使用不同的调试签名。

## 技术栈与开发环境

Web 使用 React 19、TypeScript 5.9、Vite 7、Tesseract.js、PDF.js、lucide-react 和 SheetJS 0.20.3（`xlsx` 指向 `@e965/xlsx`）。静态服务使用 Node.js，Android 使用 Capacitor 7、Java 和系统文件选择器。测试使用 Vitest、jsdom、playwright-core 和 sharp。依赖版本见 [package-lock.json](package-lock.json)。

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
| 生成 Windows / Web 候选目录和 ZIP | `npm.cmd run candidate`，首次输出到 `candidate/v0.10.0/`，再次执行会追加序号 |
| 浏览器测试 | 先生成候选目录，再运行 `npm.cmd run test:ui`。默认用本机 Chrome，设 `$env:CHANNEL='msedge'` 可改用 Edge。可用 `npm.cmd run test:ui -- <目录>` 指定解压目录 |
| 滑动与选周测试 | `node tests/swipe-week-browser.mjs <完整ZIP路径> <输出目录> chrome msedge` |
| 升级与重启测试 | `node tests/upgrade.mjs <旧版目录> <新版目录>`，两目录根部均须有 `启动课程表.bat` |
| Android 环境与资源 | `npm.cmd run android:doctor` 检查工具链，`npm.cmd run android:sync` 构建并同步 Web 资源和插件 |
| Android 调试包 | `npm.cmd run android:apk` 自动同步、执行 `assembleDebug`、核对签名与资源，将 APK 写入 `candidate/` |

浏览器回归脚本使用 Windows 的 BAT 启动器和独立的浏览器配置。手动测试可设 `SHIKE_NO_OPEN=1` 禁止自动打开浏览器，或用 `PORT` 指定端口。

Android 工程已包含在仓库中。使用 JDK 21、Android SDK Platform 35、Build-Tools 34.0.0、Platform-Tools 和 Gradle Wrapper 8.11.1。设置 `JAVA_HOME` 与 `ANDROID_HOME`，首次构建需联网下载依赖。项目路径有中文或空格时，脚本会在纯英文、无空格的临时目录构建。请保留签名密钥的本地备份。

PDF 测试样例位于 `tests/fixtures/pdf/`。左对齐、顶对齐、多列跨节、附带作息与清单折行的 9 份合成样例由浏览器打印生成，单测与浏览器回归共用 `tests/fixtures/pdf-layouts.json` 逐字段核对。运行测试无需 Python。若需重建其余模拟样例，在装有 reportlab、Pillow 和 pypdf 的 Python 环境执行 `python scripts/pdf-examples.py`，该命令会重写示例和测试文件。

跨页样例及无竖线变体由 `python scripts/pdf-continuation.py` 生成，只使用虚构数据。开发自测用 Python 3.12.6 和 ReportLab 5.1.0。逐字段预期见 `tests/fixtures/continuation.json`。

描边网格的 4 个合成样例由 `python scripts/pdf-stroked.py` 生成，依赖版本同上。两页样例的逐字段预期见 `tests/fixtures/stroked.json`。只复跑这组用例可执行 `npm.cmd test -- tests/pdf.test.ts -t T30`。

### 代码结构

- [src/core](src/core) 处理导入、周次、冲突和存储，[src/components](src/components) 实现课表、预览、编辑和设置。
- [src/exporters](src/exporters) 生成 PNG、ICS 和 JSON，[src/platform](src/platform) 处理浏览器与原生能力。
- [android](android) 包含 Android 工程和文件保存插件，[server](server) 提供 Windows 启动器、静态服务和可选的账号同步接口。[tests](tests) 包含单元测试和浏览器回归脚本。

## 验证范围

v0.10.0 通过 182 项单元测试。Windows 11 上使用 Chrome 159 和 Edge 159，验证了离线滑动与选周、PDF 导入、作息截图识别、PNG / ICS / JSON 导出、从 v0.9.0 同端口升级及备份恢复。Android 15 模拟器验证了 Debug 313 到 314 的覆盖升级、全新安装、返回键、离线冷重启和连接本机同步服务。

未实测小米 HyperOS 和 iPad 真机、Safari 主屏幕、实体触控板、系统剪贴板快捷键、真实跨设备局域网、第三方分享接收、系统日历实际导入、Windows 10、公网部署和正式签名升级。APK 使用调试签名，无法覆盖不同签名的版本。
