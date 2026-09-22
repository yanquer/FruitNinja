---
name: "果切道场"
description: "暖棕木板、鲜果入口与横屏街机节奏的中文切水果游戏视觉系统"
colors:
  accent: "#ffcf65"
  ink: "#fff0d1"
  muted: "#dac3a3"
  background: "#29170f"
  panel: "#382319"
  line: "#c29a6740"
  start: "#ffce64"
  start-ink: "#41240e"
  title-gold: "#ffca58"
  action-ink: "#37200d"
  start-hover: "#ffdf87"
  primary-hover: "#ffdf82"
  warning: "#ff9f7b"
  freeze: "#9ae6ff"
  double: "#ffdc78"
  frenzy: "#f4a2cb"
  switch-off: "#806d59"
  switch-on: "#ffce64"
  watermelon-flesh: "#ef455a"
  orange-skin: "#f69922"
  kiwi-flesh: "#9ec64b"
  plum-skin: "#8259a8"
typography:
  display:
    fontFamily: "Dojo, serif"
    fontSize: "clamp(76px, 8.5vw, 132px)"
    fontWeight: 400
    lineHeight: 0.99
    letterSpacing: "-2px"
  headline:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "23px"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "1px"
  title:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "clamp(17px, 2vw, 25px)"
    fontWeight: 700
    letterSpacing: "1px"
  body:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "12px"
    lineHeight: 1.8
  label:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "11px"
  score:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "60px"
    fontWeight: 800
    lineHeight: 1.2
  result-score:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "76px"
    fontWeight: 400
    lineHeight: 1.1
rounded:
  compact: "6px"
  button: "8px"
  mode-focus: "12px"
  dialog: "18px"
  switch: "20px"
  circle: "50%"
spacing:
  compact: "8px"
  control-gap: "12px"
  row-gap: "16px"
  section: "20px"
  dialog: "32px"
  desktop-edge: "36px"
  mobile-edge: "22px"
components:
  button-start:
    backgroundColor: "{colors.start}"
    textColor: "{colors.start-ink}"
    rounded: "{rounded.button}"
    width: "min(360px, 82%)"
    height: "64px"
  button-start-hover:
    backgroundColor: "{colors.start-hover}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.action-ink}"
    rounded: "{rounded.button}"
    padding: "15px"
    width: "100%"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "#f8d9a40c"
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
    padding: "12px 8px"
  button-plain:
    textColor: "{colors.muted}"
    padding: "10px 20px"
  button-icon:
    backgroundColor: "#1d100a80"
    textColor: "{colors.ink}"
    rounded: "{rounded.circle}"
    width: "44px"
    height: "44px"
  button-text:
    backgroundColor: "#20110a8c"
    textColor: "{colors.ink}"
    padding: "10px 16px"
    rounded: "{rounded.compact}"
  mode-option:
    textColor: "{colors.ink}"
    padding: "18px 0"
  mode-option-selected:
    textColor: "{colors.accent}"
  mode-fruit:
    rounded: "{rounded.circle}"
    size: "clamp(96px, 12vw, 178px)"
  mode-fruit-selected:
    backgroundColor: "#e9932410"
  setting-switch:
    backgroundColor: "{colors.switch-off}"
    rounded: "{rounded.switch}"
    width: "40px"
    height: "24px"
  dialog:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.dialog}"
    padding: "32px"
    width: "min(470px, calc(100% - 32px))"
  power-chip:
    backgroundColor: "#20150fea"
    rounded: "{rounded.button}"
    padding: "10px 14px"
  time-progress:
    backgroundColor: "#fff0d11a"
    textColor: "{colors.accent}"
    height: "4px"
    width: "100%"
  resume-countdown:
    backgroundColor: "#20120b90"
    textColor: "{colors.ink}"
  achievement-row:
    textColor: "{colors.ink}"
    padding: "16px 0"
  record-table:
    textColor: "{colors.ink}"
    width: "100%"
---

# Design System: 果切道场

## Overview

**Creative North Star: "横屏就是道场"**

暖棕木板承托饱满鲜果、金色操作与奶油色文字，形成熟悉的切水果街机气质。书写标题负责品牌性格，系统字体负责模式、操作与分数的辨识。

默认场景采用原创程序化木纹和水果；高级竹林仍是可选美术，两者共用横屏布局与暖色控件。用户已明确选择流行切水果游戏方向，本规范记录已完成实现，未进行 seed 风格探索。

**Key Characteristics:**

- 暖木纹、金色主操作、奶油色正文与饱和果肉。
- 双行书写标题、可选择的鲜果入口与明确开局按钮。
- 原生单选与模态语义、横屏游玩、减少非必要动态。

实现依据：[界面样式](src/style.css)、[界面状态](src/main.ts)、[程序化美术](src/game/art.ts)、[游戏绘制](src/game/engine.ts)。产品约束见 [PRODUCT.md](PRODUCT.md)，具体构图见 [游戏主界面](.impeccable/surfaces/game.md)。元数据记录实际令牌，[design.json](.impeccable/design.json) 提供扩展与组件预览。视觉参考为 [Halfbrick 官方 Fruit Ninja](https://www.halfbrick.com/games/fruit-ninja) 的材质与横屏构图，不使用其素材。

## Colors

### Primary

- **暖金（accent）**：选中态、键盘焦点、成绩与浮层主操作。
- **开局金（start）与标题金（title-gold）**：分别保留实际按钮及品牌文字色；开局与浮层各有独立悬停色。
- **深棕操作字（start-ink、action-ink）**：保证浅金按钮上的文字可辨。

### Secondary

- **西瓜珊瑚、柑橘金、猕猴桃青、梅子紫**：对应程序化水果材质，完整明暗与纹理由美术代码管理。
- **暖橘警示（warning）**：倒计时及顶部时间进度最后十秒；失去机会同时改变生命圆点填充和边框。
- **冰蓝缓速（freeze）、浅金双倍（double）、桃粉狂热（frenzy）**：仅标记对应特殊果、模式说明和道具 HUD，同时配名称与标记辨识效果。

### Neutral

- **奶油白（ink）／浅木米（muted）**：主要文字与说明层级。
- **深木棕（background）／木质浮层（panel）／木纹分隔（line）**：基底、模态承载与低对比分隔。
- **开关灰棕（switch-off）／开关金（switch-on）**：与圆钮位置共同表达设置状态。

**The 金色指路 Rule.** 金色集中用于主操作、当前选择和成绩；不要用同等强调装饰所有辅助入口。

## Typography

品牌和竖屏引导标题使用自托管 Ma Shan Zheng（CSS 名 `Dojo`，回退 `serif`），字体与许可随包分发，见 [title-font.ttf](public/assets/title-font.ttf)。正文使用元数据中的中文系统字体栈。

主标题两行，行高紧凑、负字距，第二行稍向右错位；模式名称使用粗体。分数使用 `tabular-nums`，HUD 为粗体，结算数字为常规字重。浮层标题保持中等字重与平衡换行。

响应式标题依次采用 `clamp(68px, 9vw, 110px)`、短横屏 `clamp(64px, 10vw, 96px)`、极短横屏（60px）；模式名对应（18／15／14px）。短横屏 HUD 分数降至（42px），暂停与结算分数降至（46px）；高度不超过（370px）的横屏暂停分数进一步降至（36px）。模式说明与辅助提示使用（10–12px），不扩大为正文默认尺度。竖屏引导标题为（40px）。

## Layout

场景填满动态视口高度，Canvas 铺满背景，DOM 菜单和 HUD 叠加。透明外层不拦截指针，只让真实控件接收操作；顶部、底部与 HUD 留出设备安全区。

菜单默认为左侧品牌区与右侧操作区（34%／60%），上下内边距（100／104px），两侧以视口宽度（6vw）及安全区取较大值。右侧三个水果入口始终横排，每项呈现本模式纪录；下面依次为模式说明、特性摘要、开始按钮与操作提示。顶栏、底栏、暂停及浮层关闭按钮使用至少（44px）操作目标。

| 条件 | 实际响应 |
| --- | --- |
| 宽度 ≤ 1100px 或高度 ≤ 680px | 两列改为 32%／62%，上下内边距 80px，两侧 5vw；模式水果缩小，主按钮 270 × 54px，隐藏单机徽标。 |
| 横屏且高度 ≤ 520px | 顶底收紧，菜单上下内边距 58px，水果直径 66–94px，主按钮 240 × 46px；浮层内部可滚动，对局隐藏设置入口；道具 HUD 收紧至底部，隐藏输入提示，底栏隐藏成就数量但保留入口。 |
| 横屏且高度 ≤ 370px | 隐藏模式纪录、特性摘要和输入提示，水果直径 64px，进一步压缩标题和间距；暂停浮层内边距 12px 20px，分数与标签同排居中，底部操作无需滚动即可触达；覆盖 568 × 320 小横屏。 |
| 粗指针 | 显示手指说明，隐藏鼠标示意与键盘暂停提示。 |
| 竖屏 | 显示全屏原生方向引导 dialog，阻止后台开局与交互；横屏后关闭引导。 |

对局旋转至竖屏先暂停；转回横屏仍保留暂停界面，玩家主动继续。全屏横屏请求失败时保留手动旋转说明，不依赖浏览器支持方向锁定。

## Elevation & Depth

木板接缝、木纹、边缘暗化与少量果汁痕迹形成背景深度；水果切面、高光与投影承担主体体积。开局按钮使用柔和落影和内侧下沿表达可按压感，模态浮层配半透明深棕遮罩与背景模糊。精确阴影见 sidecar，不将标题的局部描边与硬偏移阴影推广为通用控件规则。

高级模式保留现有竹林背景与水果图集，共享同一控件层级，素材与来源见 [高级美术实现](src/game/advanced-art.ts) 及 [资产目录](public/assets/advanced)。

## Shapes

开始及浮层按钮采用小圆角，底栏按钮更紧凑；浮层圆角柔和。模式水果、选中勾标、生命值与顶栏按钮采用圆形；设置开关为胶囊。模式焦点圈采用柔和矩形，便于同时包围水果和文字。尺寸见元数据；不再沿用旧版连续选择带与竖分隔。

## Components

### 主操作与辅助按钮

开始游戏使用独立暖金背景、粗体标签与刀锋／箭头图标；悬停上移（2px），常规按钮按下下移（2px）。浮层主按钮铺满可用宽度，次操作双列，返回为纯文字。底栏使用深棕底以稳定木纹上的可读性。按钮禁用透明度（0.5）；按钮与链接使用暖金（3px）可见焦点和（5px）外偏移。

### 鲜果模式入口

经典／街机／禅意分别使用西瓜／橙子／猕猴桃切面。每项由原生 radio、Canvas 水果与文字构成；复用游戏水果缓存，保持美术切换一致。选中项同时显示金色圆环、金色标题、底部金色边线和勾标，焦点包围整个选项；悬停轻抬水果。模式切换只选择规则，按开始按钮才开局。模式名称下显示最高分或“等待你的第一刀”，街机特性摘要展示三种道具名称和标记。

### 设置、浮层与成绩

设置采用原生 checkbox 开关；圆钮移动与背景色共同表达状态。美术选项为原生单选组，高级素材加载完成后切换，失败保留基础版并提供状态提示。

设置、玩法、战绩、成就、暂停和结算共用原生 `dialog` 与滚动容器；最大宽、内边距与圆角见元数据。暂停和结算放大真实分数；极短横屏暂停采用横排分数与标签（间距 12px、底内边距 10px），说明外边距（4px 0 10px），次操作上间距（8px），保持 44px 关闭按钮与底部操作可见。战绩使用语义表格且数字右对齐。关闭后恢复对应焦点；竖屏方向引导独立于普通浮层，不能通过 Escape 关闭。

### 成就与恢复准备

成就沿用浮层分隔行，每行包含圆形图标、名称、条件、原生 `progress` 和数字进度；完成后同时改为金色勾标及“已达成”文字。结算在统计前展示新成就名称，无新成就时展示本局用时。

恢复准备层使用半透明深棕遮罩，居中呈现“准备出刀”、金色等宽数字与暂停说明；三秒内水果、计时和道具仍暂停。通过 `role="status"` 宣告，隐藏原开局提示避免重叠；失焦、页面隐藏、旋转或再次打开浮层均取消准备。

### HUD、水果与动态

左上显示分数，顶部中央显示生命值或倒计时，右上暂停。限时模式顶部使用细进度条，最后十秒与倒计时同步警示；道具 HUD 位于底部，使用深棕小圆角块承载效果标记、名称及剩余秒数。特殊果绘制彩环和名称，不依赖颜色单独传达效果。基础美术为原创 Canvas 绘制；高级美术使用现有随包图集。刀光仍为浅绿外层与奶白内层，连斩仍保留偏黄绿色浮字，不将其误记为本轮金色按钮配色。

按钮过渡（180ms），模式水果过渡（200ms），刀光寿命（0.16 秒）。减少动态偏好关闭 CSS 过渡、菜单水果漂浮及炸弹闪光，启用果汁特效时粒子由（18）减至（5），关闭特效后不再产生新粒子，保留必要水果物理与切割反馈。底部短提示通过 `role="status"` 宣告。

## Do's and Don'ts

### Do:

- Do 沿用暖木棕、金色主操作和奶油文字，保持水果与切割反馈清楚。
- Do 保留原生单选、复选与模态语义，用形状和位置共同表达选中态。
- Do 在桌面、平板、手机横屏、568 × 320 小横屏及旋转暂停状态核对布局。
- Do 复用游戏水果缓存与随包字体、素材；真实分数使用等宽数字特性。

### Don't:

- Don't 将竖屏作为游戏布局，或旋回横屏后自动恢复对局。
- Don't 将书写体扩展到说明、普通控件或分数。
- Don't 用装饰覆盖三种模式、开始按钮或切割区域。
- Don't 将参考游戏素材纳入项目，或把程序化水果说成新生成的栅格资产。
- Don't 用减少动态偏好禁用必要的水果运动与切割反馈。
