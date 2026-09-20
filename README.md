# 果切道场

原创中文单机切水果游戏。鼠标拖动或触屏滑动切开水果，支持 Windows、macOS、Android、iPhone 与 iPad 的现代浏览器。

交付形式是可安装、可离线运行的 **PWA 网页应用**，尚未生成 APK、IPA、EXE 或 DMG 原生安装包。无需账号、后端、API 密钥或运行时第三方网络请求。

## 启动

需要 Node.js 22.12+ 和 npm。

```sh
npm ci
npm run dev
```

访问终端输出的本机地址；同一局域网的手机可访问终端输出的 Network 地址。开发模式不注册离线缓存。

生产包与离线验证：

```sh
npm run build
npm run preview
```

访问 `http://localhost:4173`。首次缓存完成显示“离线就绪”；之后可断网重新打开。安装与离线缓存需要 HTTPS 或 localhost，手机访问局域网 HTTP 地址仅供在线试玩。部署时将 `dist/` 放到 HTTPS 静态托管，子目录部署也支持。

## 操作与模式

- 横屏游玩：电脑使用横向窗口，手机/平板横持。竖屏显示方向引导；对局中转为竖屏会暂停，横屏后点击“继续游戏”恢复。
- 全屏按钮会在浏览器支持时请求锁定横屏；不支持时手动旋转设备。PWA 安装配置声明横屏，实际锁定能力由浏览器决定。
- 电脑：按住鼠标左键划动；手机/平板：直接划动，支持多指。
- 每枚水果 10 分；同一刀势连续命中至少 3 枚，每枚额外奖励 5 分；命中间隔超过 220 毫秒或抬手时结算刀势。
- 经典模式：漏掉三枚水果或切到炸弹结束。
- 街机模式：60 秒，漏果不扣分，炸弹扣 10 分，分数最低为零。
- 禅意模式：90 秒，没有炸弹，漏果没有惩罚。
- 点暂停按钮或按 Esc / 空格暂停；切换应用、隐藏页面自动暂停。
- 成绩、局数与设置保存在当前浏览器，清除浏览器数据会清除纪录，不跨设备同步。

存档使用 IndexedDB 事务保存，多个标签页结算不会互相覆盖；旧版 localStorage 存档会自动迁移。存储不可用时会提示，当前会话仍可游玩，未保存的成绩会在后续保存成功时一并写入。

设置支持音效、果汁粒子和振动开关。音频在用户操作后启动，振动依赖浏览器和设备支持；不支持时静默降级。

设置新增“美术版本”：经典木板场景为默认的**基础版**，旧存档自动沿用基础版。**高级版**使用在 Chrome 的 ChatGPT 中生成的竹林背景、水果和果肉切面；选择后自动加载并保存偏好，下次打开仍沿用所选版本。加载失败会保留基础版并提示重试。美术切换不改变计分、碰撞或战绩。

## 安装

- Android、Windows、macOS：在支持 PWA 的 Chrome / Edge 菜单选择安装应用。
- iPhone / iPad：Safari → 分享 → 添加到主屏幕。
- macOS Safari：文件 → 添加到程序坞。

首次在线加载并缓存成功后可离线游玩。浏览器仍可能在系统空间紧张时清理离线数据，重新联网打开即可恢复资源。

## 检查

```sh
npm test
npx playwright install webkit
npm run test:e2e
```

端到端检查使用本机 Chrome，以及 Playwright WebKit，覆盖桌面、手机触屏和平板配置。若机器未安装 Chrome，可运行 `npx playwright install chrome`。

生产离线测试需要先构建并启动 `npm run preview`：

```sh
node scripts/check-offline.mjs
node scripts/check-updates.mjs --webkit
```

首个检查会在隔离 Chrome 会话中加载资源、断开网络、刷新并实际开局/暂停。更新检查自行启动隔离服务器，验证更新不打断对局、子目录缓存互不影响、失败更新保留旧版本，以及服务器不可用时仍可刷新和游玩。脚本不会操作个人浏览器配置。

WebKit 的 `setOffline` 导航在当前 Playwright 环境返回 `WebKit encountered an internal error`，可给首个脚本加 `--webkit` 复现；更新检查通过令服务器返回 503 验证缓存回退。当前验证覆盖浏览器模拟设备，尚未进行实体 iPhone、Android、Windows 机器的安装验收。新离线版本下载完成后提示下次打开生效，不主动刷新正在进行的游戏。

## 结构与扩展

| 文件 | 职责 |
| --- | --- |
| [src/game/session.ts](src/game/session.ts) | 可单独测试的游戏状态、计分与模式规则 |
| [src/game/rules.ts](src/game/rules.ts) | 连续线段碰撞、连斩与模式配置 |
| [src/game/engine.ts](src/game/engine.ts) | 指针输入、物理、粒子、刀光与帧循环 |
| [src/game/art.ts](src/game/art.ts) | 原创水果/切面缓存与木质场景绘制 |
| [src/game/advanced-art.ts](src/game/advanced-art.ts) | 高级素材整套加载、限时解码、图集缓存与背景绘制 |
| [src/game/audio.ts](src/game/audio.ts) | 原创 Web Audio 合成音效 |
| [src/main.ts](src/main.ts) | 菜单、设置、结算、安装与 HUD |
| [src/storage.ts](src/storage.ts) | 存档校验和存储异常降级 |
| [src/service-worker.ts](src/service-worker.ts) | 完整资源包缓存、离线读取与旧版本清理 |
| [DESIGN.md](DESIGN.md) | 视觉令牌、布局与交互规范 |

三种模式复用同一状态机、渲染与输入处理；菜单水果和实战水果复用离屏缓存素材。粒子最多 240、刀光最多 100、果肉碎片最多 40，Canvas 像素比上限为 2；页面不可见时不更新绘制，避免资源持续增长。

## 素材来源

基础版水果、果肉、木板纹理、图标与音效均由本项目代码原创绘制/合成，没有提取商业游戏素材。高级版背景与水果图集由 **Chrome 中的 ChatGPT 生图**生成，已下载、裁切并随包分发。没有使用 API 生图或从现有商业游戏提取素材。

界面参考 [Halfbrick 官方 Fruit Ninja Classic](https://www.halfbrick.com/games/fruit-ninja) 的木质道场、鲜果视觉和横屏游戏构图；标题、素材与实现均沿用本项目原创内容，不复制官方标志或资源。

高级素材：

- [月下竹林背景](public/assets/advanced/landscape.webp)：1536 × 1024，约 194 KiB；等比覆盖屏幕，边缘压暗以保持控件清晰。[来源与完整生成提示词](public/assets/advanced/landscape.webp.json)。
- [透明水果图集](public/assets/advanced/fruits.webp)：768 × 1024，约 605 KiB；保留透明通道，按真实果实轮廓裁切、对齐中心与视觉尺寸。[来源与完整生成提示词](public/assets/advanced/fruits.webp.json)。

图集为三列四行，每格 256 × 256；前两行依次为完整西瓜、橙子、猕猴桃、苹果、李子、炸弹，后两行为相同顺序的完整切面（炸弹保持完整）。游戏复用现有裁切动画分离果肉两半，基础版与高级版共用碰撞、计分与输入处理。

素材统一纳入离线包，首次显示“离线就绪”后可断网切换及刷新恢复；浏览器运行时不调用生图服务。加载或解码超过 15 秒、任意一张失败都会保留基础版并允许重试；只有两张均就绪才启用高级画面。每张文件均低于现有离线缓存的 5 MiB 限制，端到端测试直接使用正式素材，覆盖两个版本的切果流程。

标题字体为 Ma Shan Zheng，来自 Google Fonts，以 SIL Open Font License 分发，已自托管字符子集。许可证见 [public/assets/FONT-LICENSE.txt](public/assets/FONT-LICENSE.txt)。正文使用系统中文字体。

PWA 图标源文件为 [public/assets/icon.svg](public/assets/icon.svg)，可通过 `node scripts/create-icons.mjs` 重生成 PNG；两个 PNG 内嵌素材来源。游戏名称与视觉为本项目方案，不使用 Fruit Ninja 的官方标志或素材。
