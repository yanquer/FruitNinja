---
name: "果切道场"
description: "月下竹林中的中文切水果游戏视觉系统"
colors:
  accent: "#d6eda4"
  ink: "#f3efda"
  muted: "#b4c6b7"
  background: "#102d2a"
  panel: "#173c36"
  line: "#b2d0ae29"
  action-ink: "#203d2c"
  start-hover: "#e6f6be"
  primary-hover: "#e4f4bc"
  warning: "#ffb198"
  switch-off: "#63806e"
  switch-on: "#a6c97e"
  watermelon-flesh: "#ef455a"
  orange-skin: "#f69922"
  kiwi-flesh: "#9ec64b"
  plum-skin: "#8259a8"
typography:
  display:
    fontFamily: "Dojo, serif"
    fontSize: "clamp(64px, 7.8vw, 112px)"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "7px"
  headline:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "23px"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "1px"
  title:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "17px"
    fontWeight: 500
    letterSpacing: "2px"
  body:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "12px"
    lineHeight: 1.8
  label:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "11px"
    letterSpacing: "1px"
  score:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "54px"
    fontWeight: 500
    lineHeight: 1.2
  result-score:
    fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif"
    fontSize: "76px"
    fontWeight: 400
    lineHeight: 1.1
rounded:
  button: "8px"
  mode: "10px"
  dialog: "18px"
  switch: "20px"
  circle: "50%"
spacing:
  compact: "8px"
  control-gap: "12px"
  row-gap: "16px"
  section: "20px"
  dialog: "32px"
  desktop-edge: "44px"
  mobile-edge: "22px"
components:
  button-start:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.action-ink}"
    rounded: "{rounded.button}"
    width: "268px"
    height: "60px"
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
    backgroundColor: "#c3dfaf0c"
    textColor: "{colors.ink}"
    rounded: "{rounded.button}"
    padding: "12px 8px"
  button-plain:
    textColor: "{colors.muted}"
    padding: "10px 20px"
  button-icon:
    backgroundColor: "transparent"
    textColor: "#d0dbca"
    rounded: "{rounded.circle}"
    width: "42px"
    height: "42px"
  button-text:
    backgroundColor: "transparent"
    textColor: "#c0ceba"
    padding: "6px 0"
  mode-option:
    textColor: "{colors.muted}"
    rounded: "{rounded.mode}"
    padding: "16px 12px"
  mode-option-selected:
    textColor: "{colors.accent}"
    backgroundColor: "#b6d8910b"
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
  record-table:
    textColor: "{colors.accent}"
    width: "100%"
---

# Design System: 果切道场

## Overview

**Creative North Star: "月下竹林，指尖出鞘"**

以深青竹林承托月白文字和鲜果，保留大面积可挥刀的空间。书写体只承担品牌标题，操作、说明与数字使用清晰的系统字体。

界面控件轻而可辨，青绿主操作与真实果肉切面形成视觉焦点。背景远山、竹影和微光提供景深；水果的体积、果皮纹理及切开的结构负责表现鲜活感。

**Key Characteristics:**

- 深青夜景、月白文字、嫩叶色交互。
- 基础版程序化水果与高级版细腻栅格水果均使用可分离切面，配合双层刀光。
- 线性图标、连续模式选择带、克制的圆角浮层。

本规范提取自 [界面样式](src/style.css)、[界面状态](src/main.ts)、[程序化美术](src/game/art.ts)、[高级版美术](src/game/advanced-art.ts) 和 [游戏绘制](src/game/engine.ts)。产品约束见 [PRODUCT.md](PRODUCT.md)，当前表面的具体构图见 [游戏主界面](.impeccable/surfaces/game.md)。前置元数据是视觉令牌的规范层，扩展与组件预览见 [design.json](.impeccable/design.json)。

## Colors

背景是安静的深青夜色；嫩叶色引导操作，饱和颜色留给水果与反馈。

### Primary

- **嫩叶青（accent）**：开局、继续、所选模式、成绩强调与可见焦点。
- **开局悬停（start-hover）／浮层主操作悬停（primary-hover）**：各自沿用代码中的浅亮色，避免混为同一状态。
- **深叶字色（action-ink）**：浅色主按钮上的文字与图标。

### Secondary

- **西瓜珊瑚（watermelon-flesh）、柑橘金（orange-skin）、猕猴桃青（kiwi-flesh）、梅子紫（plum-skin）**：仅标识基础版对应水果材质；其完整明暗渐变与纹理由美术代码定义，高级版材质由栅格图集呈现。
- **暖杏警示（warning）**：倒计时剩余十秒以内的文字强调。机会丢失同时改变圆点填充与边框，炸弹另有文字反馈。

### Neutral

- **月白（ink）**：标题和主要文字；**竹雾灰绿（muted）**：说明、辅助标签。
- **竹夜（background）**：页面基底；**深竹面（panel）**：浮层承载面。
- **薄竹线（line）**：模式、表格、设置行与统计分隔，保留源代码透明度。
- **开关灰绿（switch-off）／开关嫩绿（switch-on）**：与圆钮位置共同表达设置状态。

## Typography

**Display Font:** 自托管 Ma Shan Zheng，CSS 字体名 `Dojo`，回退 `serif`；采用 OFL 许可，文件为 [title-font.ttf](public/assets/title-font.ttf)。

**Body Font:** 前置元数据中的中文系统字体栈，无运行时字体服务请求。

书写标题表达道场气质，正文和数字保持清楚、稳定。层级来自字形、字号、字距与颜色，不以大量粗体区分。

- **Display**：主标题，桌面流式字号；窄屏（68px）、窄且短屏（58px）、矮桌面（78px）、短屏横向（58px）。
- **Headline**：浮层标题；窄屏降至（21px），采用平衡换行。
- **Title**：模式名称；选中从（500）加重至（600），窄屏（14px），短屏横向（12px）。
- **Body**：浮层说明；首页引言采用（1.9）行高与（1.5px）字距。
- **Label**：辅助说明；局部按层级使用（8–12px），短屏模式说明采用（8px），不将这种紧凑标签字号用于正文。
- **Score / Result score**：HUD 与结算数字，采用 `tabular-nums`；HUD 窄屏（42px），结算短屏横向（46px）。

## Layout

游戏场景占满 `100svh`，画布绝对定位覆盖容器；DOM 菜单和 HUD 叠在画布上。菜单、HUD 与顶部透明栏的空白区域均不截断指针事件；顶部栏使用 `pointer-events: none`，其按钮与链接恢复 `pointer-events: auto`，确保下方的暂停按钮与画布切割仍可接收输入。默认容器最小高度（620px）。顶部品牌和设置、底部辅助入口围绕中央操作区，模式区最大宽（650px），三个模式始终并排。

主标题下间隔（42px）；模式带上下留白（14px），模式内容间隔（12px）。底栏桌面距两边（44px），窄屏（22px）。顶部和底部按 `env(safe-area-inset-*)` 留出安全区。响应式规则依样式表顺序叠加：

| 条件 | 已实现的变化 |
| --- | --- |
| 高度 ≥ 900px 且宽度 ≥ 701px | 标题下间隔增至 55px，模式行内边距 22px 12px，菜单底内边距 110px。 |
| 宽度 ≤ 700px | 场景最小高 600px；隐藏离线徽标与全屏按钮；顶部左右 20px；引言换行；主按钮 244 × 56px；游戏中隐藏顶部设置入口。 |
| 粗指针设备 | 显示手指操作说明，隐藏鼠标示意，文字按钮最小高度 44px。 |
| 高度 ≤ 740px 且宽度 ≥ 701px | 场景最小高 560px；压缩标题及模式留白；主按钮高 52px。 |
| 高度 ≤ 680px 且宽度 ≤ 700px | 场景最小高度取 600px 与 100svh 中较小值，保持底部入口可见；压缩标题和模式间距；主按钮高 50px。 |
| 横屏且高度 ≤ 520px | 场景最小高 320px；菜单分为 38% 标题区与 52% 操作区，间隔 50px；控件区最大宽 410px；主按钮 220 × 43px；底栏文字按钮最小高度 30px（覆盖粗指针规则）。 |

画布装饰构图采用独立阈值：宽度小于（700px）时收为四枚边缘水果；高度小于（520px）时优先使用四枚低屏构图，否则桌面六枚。CSS 的包含边界与画布的严格小于条件按现有实现保留，不将两者误写成统一断点。

## Elevation & Depth

景深主要来自远山、竹影与渐变水果的明暗。仅主操作与浮层使用阴影，模式选择带和分隔不形成堆叠卡片。

高级版背景等比居中覆盖画布，叠加整体暗色及上下边缘渐变压暗，保留月下竹林的层次，同时维持顶部控件、底部入口与中央文字的可读性。两版共用界面配色、字体和布局。

- **主按钮静止**：`0 10px 32px #061f2040`；悬停为 `0 13px 38px #061f2060`。
- **浮层**：`0 24px 80px #001b1b80`，配合半透明深色遮罩与（6px）背景模糊。
- **短提示**：`0 8px 24px #021d1944`。
- **书写标题**：`0 8px 28px #07292544` 的文字阴影保持边缘柔和。

## Shapes

主按钮与次按钮采用温和小圆角；模式内容与短提示略柔和，浮层圆角更大。图标按钮和生命值为圆形，开关为胶囊。品牌刀锋容器采用（12px 3px 12px 3px）交替圆角，印章旋转（7deg）形成手作感。统一线性 SVG 使用（24 × 24）视口、（1.6px）圆端笔画；各位置缩放到代码中的实际尺寸。

## Components

### 主操作与辅助按钮

开局按钮以嫩叶色突出，默认尺寸与圆角见元数据；标签（19px）、字距（4px），左右配线性图标。悬停上移（2px），按钮背景、文字、位移使用（200ms）过渡。通用按钮按下下移（1px）；开局悬停规则的优先级会保持其悬停位移。浮层主按钮铺满内容宽度，次操作双列，纯文字返回居中。图标按钮默认透明，悬停增加淡色底；底栏文字按钮只提亮文字。禁用按钮透明度为（0.5）。可见焦点使用强调色（2px）描边，按钮和链接外偏移（5px）。

### 模式选择

原生 radio 组成三列选择带，顶部与底部分隔，中间用细竖线分组。未选为辅助文字色，悬停淡亮；选中后文字变嫩叶色、标题加重，底部显示小圆点。隐藏的 radio 保留键盘语义，焦点绘制在整块内容上，描边内偏移（−3px）。

### 设置开关与美术版本

原生 checkbox 对应（40 × 24px）胶囊，圆钮（18px），距边（3px）；开启时圆钮右移（16px），改变背景及圆钮颜色。焦点描边外偏移（4px）。说明与标题左对齐，行间仅用细分隔线。

美术版本置于开关上方，使用带标题的原生单选组，两列等宽、低对比边框和现有按钮圆角；选中项以嫩叶色边框与原生圆点共同表示，键盘焦点沿用强调色描边。基础版默认使用原有程序化竹林与水果；高级版可选，采用细腻鲜果与月下竹林栅格素材，选择保存到本地。高级素材整套加载成功后切换，加载期间保留当前画面；失败时恢复基础版并提示可重试。加载与失败回退反馈使用同一说明区域，通过 `role="status"` 通知辅助技术，不重建浮层或打断焦点。

### 浮层、成绩和战绩

使用原生 `dialog` 实现设置、玩法、安装、暂停、战绩和结算；最大宽和内边距见元数据，最大高度为 `calc(100svh - 32px)` 并允许内部滚动。关闭时恢复原操作焦点；暂停关闭后回到画布。分数居中放大，三项统计在连续分隔带中排列。战绩采用真实表格，模式左对齐，数字右对齐，表头弱化。

### HUD 与短提示

得分在左上，模式、生命值或倒计时在顶部中央，暂停在右上；必要时出现切果引导并在开局三秒后隐藏。操作反馈使用底部居中短提示，显示四秒，通过 `role="status"` 通知辅助技术。

### 水果、刀光与动态

基础版水果与竹林为原创 Canvas 程序化绘制；高级版使用 Chrome 内 ChatGPT 生成的 [竹林背景](public/assets/advanced/landscape.webp)（1536 × 1024）和 [透明水果图集](public/assets/advanced/fruits.webp)（768 × 1024），完整提示与处理来源分别见 [背景记录](public/assets/advanced/landscape.webp.json) 和 [图集记录](public/assets/advanced/fruits.webp.json)。图集在素材处理阶段按实际透明轮廓归一主体尺寸，再裁切为离屏缓存；两版的完整果皮与切面均复用缓存，切开后沿用两半分离动画。

刀光由绿色宽线和月白细线叠加，随（0.16 秒）生命衰减；得分浮字（20px），连斩浮字（26px）。菜单水果以正弦漂浮（幅度 7px）与轻微旋转（幅度 0.06 弧度）呈现呼吸感。

减少动态偏好关闭 CSS 动画和过渡、开局悬停位移，并让菜单装饰静止；游戏减少果汁粒子（18 → 5）且不绘制炸弹屏幕闪光，保留必要物理运动和刀光。设置中的果汁特效关闭同样降至少量粒子，不表述为完全禁用粒子。开局提示默认采用（500ms）淡入及（8px）上移。

## Do's and Don'ts

### Do:

- Do 沿用青绿主操作、月白正文及低对比分隔，保持水果和刀光清晰可辨。
- Do 为单选项、开关和按钮保留原生语义、明确选中态与键盘焦点。
- Do 使用真实游戏分数和本地战绩；数字采用等宽数字特性。
- Do 将所有运行素材随包分发，并保留字体许可；资产依据见现有项目文件。
- Do 在桌面、窄屏、短屏横向布局及减少动态偏好下核对受影响状态。

### Don't:

- Don't 将书写体扩展到说明、控件标签或分数。
- Don't 用装饰遮挡游戏区域、开局操作或三种模式。
- Don't 将程序化 Canvas 水果或截图描述为 AI 生成栅格资产。
- Don't 让减少动态偏好禁用必要的水果运动和切割反馈；只减弱非必要漂浮、闪光与粒子。
