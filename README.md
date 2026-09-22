# 果切道场

原创中文单机切水果游戏。鼠标拖动或触屏滑动切开水果，支持 Windows、macOS、Android、iPhone 与 iPad 的现代浏览器。

交付形式包括可安装、可离线运行的 **PWA 网页应用**，以及使用 Capacitor 封装的 **Android APK**；尚未生成 IPA、EXE 或 DMG 原生安装包。无需账号、后端、API 密钥或运行时第三方网络请求。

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

- 横屏游玩：电脑使用横向窗口，手机/平板横持。竖屏显示方向引导；对局中转为竖屏会暂停，横屏后点击“继续游戏”，经过 3 秒准备倒计时恢复。
- 全屏按钮会在浏览器支持时请求锁定横屏；不支持时手动旋转设备。PWA 安装配置声明横屏，实际锁定能力由浏览器决定。
- 电脑：按住鼠标左键划动；手机/平板：直接划动，支持多指。
- 未启用双倍时，每枚水果 10 分；同一刀势连续命中至少 3 枚，每枚额外奖励 5 分；命中间隔超过 220 毫秒或抬手时结算刀势。
- 经典模式：漏掉三枚水果或切到炸弹结束。
- 街机模式：60 秒，漏果不扣分，炸弹扣 10 分，分数最低为零；切开彩环特殊果触发缓速、双倍或狂热，详见[街机道具](#街机道具)。
- 禅意模式：90 秒，没有炸弹，漏果没有惩罚。
- 点暂停按钮或按 Esc / 空格暂停；切换应用、隐藏页面自动暂停。继续前有 3 秒准备时间，水果、本局计时和道具剩余时间均冻结；准备期间失焦、隐藏页面、旋转至竖屏或再次打开浮层会取消恢复。
- 成绩、局数与设置保存在当前浏览器，清除浏览器数据会清除纪录，不跨设备同步。

存档使用 IndexedDB 事务保存，多个标签页结算不会互相覆盖；旧版 localStorage 存档会自动迁移。存储不可用时会提示，当前会话仍可游玩，未保存的成绩会在后续保存成功时一并写入。

设置支持音效、果汁粒子和振动开关；关闭果汁特效后不再产生新粒子。音频在用户操作后启动，振动依赖浏览器和设备支持；不支持时静默降级。

设置新增“美术版本”：经典木板场景为默认的**基础版**，旧存档自动沿用基础版。**高级版**使用在 Chrome 的 ChatGPT 中生成的竹林背景、水果和果肉切面；选择后自动加载并保存偏好，下次打开仍沿用所选版本。加载失败会保留基础版并提示重试。美术切换不改变计分、碰撞或战绩。

### 街机道具

每局街机在经过 5 秒后的首波水果中出现特殊果，之后约每 8 秒随下一波轮换；首种随机，随后按缓速、双倍、狂热顺序循环。特殊果以彩环和名称标识，两套美术均可辨认。

| 道具 | 效果 |
| --- | --- |
| 缓速 | 水果物理运动降至 0.55 倍；不延长真实的本局倒计时。 |
| 双倍 | 切果和连斩奖励乘 2；炸弹仍扣 10 分。启用与到期时先结算已有刀势，避免奖励跨越效果边界。 |
| 狂热 | 更密集地抛出水果，不再生成新炸弹；已在场上的炸弹仍需避开。 |

各效果持续 6 秒，可同时生效；再次切中同类特殊果将该效果刷新为 6 秒。暂停和恢复准备期间不消耗效果时间。底部 HUD 显示道具名称、标记和剩余秒数；街机与禅意模式顶部显示剩余时间进度，最后 10 秒使用警示色。

### 成就与模式纪录

主菜单显示各模式最高分，未游玩时显示引导；底栏成就入口可查看长期进度，结算反馈本局新达成的成就。

| 成就 | 达成条件 |
| --- | --- |
| 初入道场 | 完成第一局游戏 |
| 百果斩 | 累计切开 100 枚水果 |
| 一刀五果 | 达成一次 5 连斩 |
| 三境修行 | 三种模式各完成一局 |
| 刀锋高手 | 经典模式达到 200 分 |
| 千果达人 | 累计切开 1,000 枚水果 |

成就从已有战绩推导，兼容旧存档，无需重新累计。进度随完成对局后的战绩保存；中途重开或返回菜单不记录未完成对局。

## 安装

### Android APK

APK 将同一套游戏代码、字体及两套美术素材装入应用，支持本地离线运行，手机固定横屏（可左右翻转），默认隐藏系统状态栏与导航栏。应用名为“果切道场”，包名为 `com.fruitdojo.game`，支持 Android 7.0 及以上。APK 内的战绩与设置独立于浏览器 PWA。

构建需要 Node.js 22.12+、JDK 21、Android SDK 36，将 `JAVA_HOME` 指向 JDK 21，并在本机 `android/local.properties` 中配置 `sdk.dir`；该本机配置不进入版本控制。首次构建需要联网下载依赖。

```sh
npm ci
npm run build:apk
```

产物位于 `android/app/build/outputs/apk/debug/app-debug.apk`，使用本机调试签名，适合直接安装验证；应用商店发布需另行配置正式签名。

通过 `adb devices -l` 确认设备序列号后，仅安装、不启动：

```sh
adb -s <设备序列号> install -r android/app/build/outputs/apk/debug/app-debug.apk
```

后续修改网页内容后，重新执行 `npm run build:apk` 会构建并同步网页资源。保留相同签名及包名可覆盖安装并保留应用数据。

### PWA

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

WebKit 的 `setOffline` 导航在当前 Playwright 环境返回 `WebKit encountered an internal error`，可给首个脚本加 `--webkit` 复现；更新检查通过令服务器返回 503 验证缓存回退。当前浏览器验证覆盖模拟设备；已在连接的 Android 设备覆盖安装，未进行本版本实机交互验收，尚未进行实体 iPhone、Windows 机器的安装验收。新离线版本下载完成后提示下次打开生效，不主动刷新正在进行的游戏。

## 结构与扩展

| 文件 | 职责 |
| --- | --- |
| [src/game/session.ts](src/game/session.ts) | 可单独测试的游戏状态、计分与模式规则 |
| [src/game/rules.ts](src/game/rules.ts) | 连续线段碰撞、连斩、模式与道具配置 |
| [src/game/achievements.ts](src/game/achievements.ts) | 从现有存档战绩推导六项成就进度 |
| [src/game/engine.ts](src/game/engine.ts) | 指针输入、物理、粒子、刀光与帧循环 |
| [src/game/art.ts](src/game/art.ts) | 原创水果/切面缓存与木质场景绘制 |
| [src/game/advanced-art.ts](src/game/advanced-art.ts) | 高级素材整套加载、限时解码、图集缓存与背景绘制 |
| [src/game/audio.ts](src/game/audio.ts) | 原创 Web Audio 合成音效 |
| [src/main.ts](src/main.ts) | 菜单、设置、结算、安装与 HUD |
| [src/storage.ts](src/storage.ts) | 存档校验和存储异常降级 |
| [src/service-worker.ts](src/service-worker.ts) | 完整资源包缓存、离线读取与旧版本清理 |
| [DESIGN.md](DESIGN.md) | 视觉令牌、布局与交互规范 |

三种模式复用同一状态机、渲染与输入处理；菜单水果和实战水果复用离屏缓存素材。场上水果与炸弹合计最多 20、粒子最多 240、刀光最多 100、果肉碎片最多 40，Canvas 像素比上限为 2；页面不可见时不更新绘制，避免资源持续增长。

## 素材来源

基础版水果、果肉、木板纹理、图标与音效均由本项目代码原创绘制/合成，没有提取商业游戏素材。高级版背景与水果图集由 **Chrome 中的 ChatGPT 生图**生成，已下载、裁切并随包分发。没有使用 API 生图或从现有商业游戏提取素材。

界面参考 [Halfbrick 官方 Fruit Ninja Classic](https://www.halfbrick.com/games/fruit-ninja) 的木质道场、鲜果视觉和横屏游戏构图；标题、素材与实现均沿用本项目原创内容，不复制官方标志或资源。

高级素材：

- [月下竹林背景](public/assets/advanced/landscape.webp)：1536 × 1024，约 194 KiB；等比覆盖屏幕，边缘压暗以保持控件清晰。[来源与完整生成提示词](public/assets/advanced/landscape.webp.json)。
- [透明水果图集](public/assets/advanced/fruits.webp)：768 × 1024，约 605 KiB；保留透明通道，按真实果实轮廓裁切、对齐中心与视觉尺寸。[来源与完整生成提示词](public/assets/advanced/fruits.webp.json)。

图集为三列四行，每格 256 × 256；前两行依次为完整西瓜、橙子、猕猴桃、苹果、李子、炸弹，后两行为相同顺序的完整切面（炸弹保持完整）。游戏复用现有裁切动画分离果肉两半，基础版与高级版共用碰撞、计分与输入处理。

素材统一纳入离线包，首次显示“离线就绪”后可断网切换及刷新恢复；浏览器运行时不调用生图服务。加载或解码超过 15 秒、任意一张失败都会保留基础版并允许重试；只有两张均就绪才启用高级画面。每张文件均低于现有离线缓存的 5 MiB 限制，端到端测试直接使用正式素材，覆盖两个版本的切果流程。

标题字体为 Ma Shan Zheng，来自 Google Fonts，以 SIL Open Font License 分发，已自托管字符子集。许可证见 [public/assets/FONT-LICENSE.txt](public/assets/FONT-LICENSE.txt)。正文使用系统中文字体。

应用图标由 **Chrome 中的 ChatGPT 生图**生成，以鲜红西瓜、斜切刀光和深青背景表现切果动感。[生成原图](public/assets/icon-source.png)与[来源及完整提示词](public/assets/icon-source.png.json)随项目保存。运行 `node scripts/create-icons.mjs` 可统一生成 PWA 的 192／512 像素图标，以及 Android 各屏幕密度的普通、圆形和自适应图标。图像未预画圆角，自适应图标由系统裁切；游戏名称与视觉为本项目原创方案，不使用 Fruit Ninja 的官方标志或素材。
