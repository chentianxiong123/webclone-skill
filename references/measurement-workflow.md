# 用测量补足识图：前端对齐工作流

目标：让模型靠“看图建立结构判断 → 状态配方 → 数据与误差 → 布局规则 → 复测 → 再看图”推进。截图用于识别层级、视觉关系和素材问题，测量用于验证假设。识图单独见[眼睛与直觉](visual-review.md)。以下工具是现有快照/代码生成之外的增量路径。

## 资源与输入

| 文件                         | 用途                                                  |
| ---------------------------- | ----------------------------------------------------- |
| scripts/audit/example.json   | 两站 URL、选择器映射、状态动作、视口、容差示例        |
| scripts/audit/capture.mjs    | 真实浏览器操作、逐样本 JSON、物理帧和配对报告         |
| scripts/audit/compare.mjs    | 原始/相对几何、指定样式、预期可见性与目的地址检查     |
| scripts/audit/audit.test.mjs | 可控页面验证工具能检出正确/错误情形，不启动 HTTP 服务 |
| scripts/python/pixel-diff.py | 相同尺寸图片的辅助比较；不能替代几何和功能检查        |

输入必须包含参考页面和本站的准确 URL，以及期望状态。先确认真正渲染的路由/组件；不要只搜索名字像首页的文件。选择每层有代表性的节点：body/页面白底容器、导航、左右区、搜索框、卡片封面、浮层及浮层定位 reference。两个选择器应指向同等语义、同层级元素。

准备参考状态时记录：未登录/已登录、滚动位置、内容是否已加载、广告/动态内容、字体和图片是否就绪。快照的可用状态可沿用已记录的真站对照；HTTP 200、CSS 规则数量都不证明它可信。缺失影响到的检查项应单独记录；登录墙或封控阻断的状态记 BLOCKED，不提高下载深度盲目重试。

## 本地参考接入

真站观察后，按[单页快照与静态反代](snapshot.md#local-reference-static-serving-and-reverse-proxy)创建或复用本地参考。任务记录保存真站 URL、本地参考 URL、快照目录、可用状态和缺口；配对配置的 `reference.url` 指向本地参考，`clone.url` 指向目标应用。采样、真实输入、CSS 来源和识图继续使用下述工具，不另建一套审计链。

以所需前端行为判断参考是否可用。无需为了导航、浮层、布局测量下载视频或补齐无关埋点；缺封面会影响图像和整图视觉结论，应单列。参考页跳转真站属于参考目的地，目标应用仍须实现本地路由。最终结果与真站证据核对，缺失或变化的状态再观察真站。服务归属、逐页端口及释放方式见快照文档。

## 建立最小组件规范

每个组件用下面这些字段即可；小修可以写进已有任务文档，不强制产生很多文件。

```text
组件：Header / Search / Player 等
实际源码入口：路由 → 布局 → 组件 → 样式
两站选择器：reference / clone（每个应唯一匹配）
状态：初始、hover、移入面板、滚动后、键盘关闭等
证据：JSON路径 + case/state + 截图
MEASURED：rect、computed style、祖先背景与定位
INFERRED：候选规则、参与推导的样本、独立检验的样本
UNKNOWN：没有权限/数据/素材/登录态的内容
验收：指定状态的可见性、几何容差、功能目的地
```

字体、边框、小数几何使用 CSS 像素。另存物理 PNG 宽高与 DPR。不要把 25% 下的 30 CSS px 直接写成 30 物理 px。伪元素、祖先背景和图像自然宽高随样本保存，用于找“白布消失”“图像未加载”等问题，但当前工具不会自动断言这些诊断字段。

## 运行配置和状态

复制 example.json，改 URL、ready 和 landmarks 的两站 CSS 选择器。id 只用字母、数字、下划线和连字符。states 中的动作按顺序执行：

| 动作                  | 字段                                            | 结果                     |
| --------------------- | ----------------------------------------------- | ------------------------ |
| hover / focus / click | target：landmark id                             | Playwright 的真实输入    |
| press                 | key，例如 Escape                                | 页面键盘操作             |
| scroll                | y：绝对文档位置                                 | 滚动到指定位置           |
| wait                  | target，state：visible/hidden/attached/detached | 状态条件；失败记 BLOCKED |

state.visible 可以给节点设置 true/false，避免两边都没打开时比较结果反而通过。节点缺失、多个匹配即失败；需要隐藏态参与比较的浮层应保留在 DOM 中。如果实际浮层按需挂载，将它放在打开状态的单独配置里，不要用不存在的节点验初始态。

每个视口使用两站独立 context；同视口的各状态会重新导航，但共用各自 context 的 cookie/localStorage。会改变持久数据的 click 不适合随便放进矩阵，应使用隔离测试账号/明确的业务测试。状态配方不会自动撤销服务器写入。需要登录时，在各自站点配置 storageState 文件路径（相对配置目录），不打印或提交这些文件。加载 storageState 不等于已经完成账号验收。

```bash
node scripts/audit/capture.mjs --config /path/audit.json \
  --out /path/evidence/first-run --executable /usr/bin/google-chrome
```

报告的 raw 是绝对几何差；relative 是减去各自祖先原点后的差。raw 失败始终保留 FAIL。两边滚动条不同可能造成整体居中偏移，diagnostics 会给出宽度：先检查内容长度和可用空间，不能直接给某个缩放加 margin。

工具自动等待 ready 可见和字体加载完成；图片、业务请求和动画完成仍需用明确 ready/状态条件约束。settleMs 只是额外稳定时间，不代替状态条件。脚本异常和非成功 HTTP 会阻止通过；console/network 的所有业务异常还需项目原有监控或额外测试。本工具不自动穷举交互。

## 从误差找到 CSS 来源

配置顶层 cssSources:true，启用 scripts/audit/css-sources.mjs 的 CDP 采集。逐节点保存匹配选择器、声明、important/disabled、文件URL、可用的行列号、media/supports/layer、inline、继承和伪元素规则。失败的 style 项附两站 sourceCandidates。几何失败可先定位对应节点，再查看 JSON 中该节点的 matched 和祖先记录。

这些是匹配候选，不是 CSS 层叠的最终胜出证明。优先级、变量、shorthand 展开、继承、动画和脚本 inline 要结合 computed style 判断。行号是 stylesheet 内的 1-based 行号；内嵌 style 额外记录 embeddedStartLine，不将其冒充源文件位置。未实现 source map 到 Vue/SCSS 原文件的解析。

跨域规则在当前 Chrome 可通过 CDP 给出选择器/来源，但不透明样式表可能没有 range 或 styleSheetId，此时 locationStatus=UNAVAILABLE、line=null；不能猜行号或改站点 CORS 来掩盖限制。开启 CORS 的受控测试表已验证行号。collectCssSources 失败会阻止开启该能力的样本通过，避免空结果冒充定位成功。

## 视口与断点

运行 `node clone.mjs responsive --url http://127.0.0.1:8080/responsive.html --out /tmp/layout-check`。输出目录必须不存在。只读测试页在 fixtures/materials 下。查看 responsive.json 和编号截图。退出码 0 表示完成采样无告警，1 表示需复核，2 表示运行失败。

- 桌面：同页从 1440 到 320 CSS px 分档缩窄，高度固定 900，再回到 1440。按控件身份、角色、标签、可见文字和相邻控件纵向重叠关系的变化，对最多四个区间二分补点至相邻像素。结果只代表观察到的切换，不等于枚举所有 CSS 断点。
- 移动模拟：独立 Chromium 上下文，DPR 2，启用移动视口和触控能力，390×844 → 844×390 → 390×844。记录视口、文档横向溢出、控件矩形和往返差异。小于 24 CSS px 的目标仅提示复核，不直接判定可用性失败。
- 边界：主文档可见与隐藏候选各最多 300 个，等待 120 ms。连续缩放、两个采样点之间短暂出现的变化、延迟挂载都可能漏检。没有模拟手机 UA、真实设备旋转、键盘、安全区或手势。

### 遮挡、弹窗与候选点击点

先看 hitTesting.counts。计数单位是每帧的控件观测次数，同一个按钮会重复出现。状态 SAMPLED 只说明采样完成。弹窗遮住背景、滚动区裁剪子项都可能符合设计，命中统计独立于全局告警。按 tracks 的帧号和控件索引查 frames[].controls[].hit。

浏览器按控件矩形横纵各 20%、50%、80% 的交点采样，先检查中心。hits 统计最上层元素属于目标控件的点，图标等普通子元素也算命中。covered 表示目标仍在该点的命中栈中，但上方元素拦截指针。blocker 给出第一个拦截点和元素。outside 表示采样点在视口外。misses 表示视口内未命中且缺少直接遮挡证据，可能来自裁剪、异形边界等因素。

首轮九点全漏且控件与视口相交时，对允许操作的候选补采。先尝试首个遮挡矩形与控件边界之间的中点，再探测视口内交集的边缘和内部间隙。最多补 16 点，首次命中就停止。hit.samples 记录实际采样点数，hitTesting.refined 和 recovered 分别统计补采次数和补采成功的控件观测次数。补采后命中比例不能用来估算可点击面积。

- HIT、PARTIAL 分别表示全中和部分命中。point 是第一个命中点的视口 CSS 坐标。移动模拟中不要直接当作物理截图像素使用。
- COVERED、NO_HIT、OFFSCREEN 均无命中点。只有 COVERED 有其他元素拦截的直接证据。有限采样可能遗漏狭窄区域。
- DISABLED、INERT、POINTER_EVENTS_NONE、MODAL_BACKGROUND 均不输出候选点。原生禁用和 aria-disabled 都按禁用处理。只有原生模态对话框触发背景限制，单独声明 aria-modal 时仍需结合命中结果判断。

hit.layer 和 hit.blocker.layer 索引同帧 layers，-1 表示未关联到已记录的弹窗。列表按 DOM 顺序记录对话框和已打开的 popover。跨层叠上下文比较 zIndex 不能确定遮挡顺序，优先查看具体点的 blocker。透明且允许指针穿透的遮罩可能影响画面，需另看截图。

候选点只适用于当前帧。滚动、弹窗或布局改变后需要重新测量。responsive 不派发点击，actionsVerified 保持 false。fixtures/materials/hit-test.html 的独立测试会在新页面点击局部遮挡按钮的中心和候选点，核对实际事件接收者。

### 桌面命中接口

macOS 的 axDriver(app, { queryPoints }) 仅在宿主提供 queryPoints 时声明 hitTest 能力。传入 driver.hitTest({ index, rect, windowSize })，矩形和窗口尺寸使用同一窗口内的逻辑坐标。宿主收到 queryPoints(app, { index, points })，需对同一份最新辅助功能树确认目标身份，返回目标 enabled 布尔值和与 points 等长、同序的 indices。每项填写命中控件索引，未知填 null。布局变化或索引失效时返回空结果，适配器将报告 INCONCLUSIVE。

桌面一次查询最多 21 个窗口内采样点，复用 Web 的命中状态分类。不同控件索引表示该点落到别的控件，不能据此还原窗口层叠次序。当前仓库用模拟宿主验证接口，实际系统命中仍依赖外部宿主绑定。hitTest 不发送输入，也不改变点击权限。

### 高度变化与滚动

默认运行会追加两组 phase 为 height 的截图。桌面固定宽度 1440，高度依次为 900、800、720、600、900。触摸模拟固定宽度 390，高度依次为 844、740、667、568、844。这两组单独写入 layout.vertical，避免影响横向公式。按 key 查询 anchor 的 TOP、BOTTOM、BOTH 或 CENTER，height 使用视口高度作为自变量。仅收录各帧都唯一可见、回程高度和纵坐标一致的强标识控件。若实际布局高度与请求不符或页面滚动位置发生变化，会标记 INCONCLUSIVE。缩短视口无法覆盖真机键盘、安全区和动态地址栏行为。

主动滚动可能触发加载数据。默认不滚动。以下命令适用于已在本机提供的 fixtures/materials/vertical.html 测试页，分别测试整页和列表。带井号的参数要加引号。

```sh
node clone.mjs responsive --url http://127.0.0.1:8080/vertical.html --out /tmp/document-check --scroll document
node clone.mjs responsive --url http://127.0.0.1:8080/vertical.html --out /tmp/list-check --scroll '#list'
```

先看 probes 的目标、profile、frames 和实际 offsets。每组从当前滚动位置向下最多 600 CSS px，在 25%、60%、100% 三处采样，再回到起点。RESTORED 表示目标滚动位置和采集的控件记录恢复，无法证明应用数据也恢复。目标不可用、滚动距离不足、空结果或回程发生变化时查看 warnings。

observations 中的 position 来自控件自身的计算样式，y 是相对视口的纵坐标序列。FOLLOWS_SCROLL 表示控件跟随滚动，STATIONARY 表示采样期间位置稳定，STICKS_AFTER_MOVING 表示 sticky 控件先移动后停住，UNRESOLVED 表示证据不足。只比较各帧均有唯一 DOM id 且定位类型一致的控件。指定列表时仅比较最近可滚动祖先为该列表的控件。视口外或被裁剪的元素仍可有几何记录。需要结合截图判断可见性。

### 跨尺寸查入口

先看 responsive.json 的 tracking，再按 tracks[].key 找 samples。优先用页面明确提供的 data-ui-goal，其次 DOM id，最后是角色和标签组成的弱候选。不同 ID 不靠相似文字强行合并；同名多入口看 AMBIGUOUS，无标识样本看 unkeyed。标签是启发式提取，不是完整无障碍名称计算。

- VISIBLE：用 frames[sample.frame].controls[sample.control] 查矩形和文字。渲染有尺寸不代表没被遮挡或可以点击。
- INFERRED_MENU：查同帧 controls[sample.via[0].trigger] 和 hidden[sample.hidden]。只有可见的折叠入口通过 aria-controls 指向隐藏目标的祖先时才推测路径。不是动作授权。
- HIDDEN 表示已挂载但不可见，NOT_OBSERVED 表示没采到，INCOMPLETE 表示候选截断。都不能断言功能缺失。tracking 和布局告警分别判断，SAMPLED 不等于路径验收通过。

示例 responsive-tracks.html：1100px 开始换行，800px 开始隐藏文字，500px 开始收进 More。仅集成测试在该固定页面模拟触摸展开和收回；responsive 本身不点击，actionsVerified 始终为 false。

### 读取连续布局规律

在 responsive.json 的 layout.rules 中按 key 找组件。仅使用固定高度的桌面采样，跳过纯标签候选和有歧义的轨迹。按已知断点分段；隐藏、缺测、截断或相同视口重复测量尺寸不一致时中断。每段至少三个不同宽度，跨度至少 64 CSS px，否则为 INSUFFICIENT。

先用区间两端推导「尺寸 = a × 视口宽度 + b」，单位 CSS px。width 和 height 分别计算。FIXED 是固定值，PROPORTIONAL 是按比例变化，AFFINE 是带偏移量的线性变化。两轴均变化且比例稳定时附 aspectRatio（宽除以高）。

宽度用直线解释不了时，再检查两端的固定区。每个固定区需跨至少 32px 的视口宽度。中间增长区至少三个宽度、跨度至少 64px。用 lineFrames 两点估算增长公式，再按 MIN_WIDTH 取下限 min、MAX_WIDTH 取上限 max、CLAMP 同时取两者。minUntil 和 maxFrom 是公式交点的估算值，可能受像素取整影响。要确认精确切换位置，需在交点两侧补采。

fitFrames 列出用于计算系数和限值的帧。checkFrames 是其余复核帧。固定区的划分参考了整段数据，独立验收应另采新宽度。FITS_SAMPLES 仅表示本段采样误差不超过 1px。REVIEW 时找 UNRESOLVED 轴的 worstFrame 对照截图和 maxError。分段结论独立于命令的全局采样状态。

parentRelation 记录具有相同 DOM id 的直接父容器与控件之间的稳定宽差，按两者的边界矩形计算。要求控件两端宽度至少相差 8px。以 responsive.html 为例，视口宽 712 至 1440px 时，inside 的宽度在 374 至 534px 之间，始终比 rail 窄 16px。再看 parentAnchor 可知左侧相距 0px，右侧相距 16px。确定哪一层声明了限宽还需结合样式来源。

### 横向定位与排列

在 layout.rules 的分段里分别读 viewportAnchor 和 parentAnchor。前者以视口为参照，后者以同一 id 的直接父容器边界为参照。参照宽度在区间两端至少相差 8px 才判断。LEFT、RIGHT、BOTH 表示对应边距在采样中稳定。CENTER 的 offset 是控件中心相对参照中心的水平偏移，向右为正。两侧距离都稳定时优先记 BOTH。UNRESOLVED 表示没有匹配的规律。字段缺失表示证据不足。尺寸的 FITS_SAMPLES 单独判断，不能代替位置验收。

在 frames[].containers 中按 id 或 indices 找直接父容器。indices 引用同帧 controls，rows 按从上到下、从左到右排列有共同纵向交集的控件。gaps 记录同一行相邻矩形间距，负值表示横向重叠。gapAbove 是该行顶部与上一行底部的距离。这里只包含采集到的可见控件，跨行元素、遮挡和未采集的兄弟元素都可能影响解释。

Web 采集同时记录浏览器计算出的 display、Flex 方向和换行方式、Grid 列轨道和自动排列方式，以及样式间距。对照实测 gaps 和样式 columnGap 时要考虑剩余空间分配。示例中 actions 用 space-between 分配空白，按钮间距随视口变化。tiles 在 712px 时一行三个，711px 时首行两个、次行一个。Grid 的 columns 可能已解析成像素，无法直接还原原始比例。

第一轮测宽/中/窄三个视口。出现变化后查媒体查询和动态 inline 值，在断点左右补点，并让一个未参与推导的尺寸验证规则。视频页面独立变化宽度和高度，检查播放器内容、控制条、右栏分别受哪个约束。

比较顺序：共同祖先 → 内容画布 → 列宽和间距 → 卡片 → 字体和图标 → 浮层。根因假设例子：

| 误差形态                 | 下一步查什么                                             |
| ------------------------ | -------------------------------------------------------- |
| 所有子节点同方向同量偏移 | 共同祖先、滚动条、padding、最小画布                      |
| 越往右误差越大           | 重复 gap、每项宽度、字体度量                             |
| 断点两侧突然变化         | 媒体查询、规则顺序、JS 用 innerWidth 还是 clientWidth    |
| 宽度正确而高度错误       | line-height、内容/外壳比较层级、aspect-ratio 与取整      |
| 浮层偏移或越界           | 定位 reference 尺寸、outer margin、align、内容变化重定位 |
| 大视口白底没有铺满       | body 与页面容器背景层、min-height、固定宽容器            |

修规则而不是拟合每张截图。例如测得一个高度是 A，不能据此认定它始终固定；至少补不同高度/宽度样本。具体项目中的 1100px 最小画布或某个播放器高度预留不应成为所有站点的默认值。

## 原生浏览器缩放：独立验证

resize、deviceScaleFactor、body.style.zoom、transform、CDP 页面缩放都不能当作桌面浏览器原生缩放。

可复现方式（Linux 是本次经验，其他系统使用等效原生操作）：

1. 在隔离桌面/Xvfb 中启动独立 Chrome 配置目录，启用仅本地的 CDP 端口；Playwright 使用 viewport:null，不调用 setViewportSize。复用现有测试浏览器也可以。
2. 两个准确 URL 各保留一个标签。Ctrl+0 恢复，记录 100% 的 innerWidth/innerHeight/DPR 和物理帧尺寸；窗口装饰大小不等于内容大小，先测再定窗口。
3. 使用浏览器原生快捷键/菜单为两个站点设置相同缩放。逐档核实浏览器 UI 读数与度量，不假定“按了四次”一定是 67%，也不从 DPR 单独推断百分比。
4. 建议包含 25、33、50、67、80、90、100、110、125、150、175、200%，按目标用户缩小范围也可。每档写独立 case，其 width/height 填实际 CSS 内容视口；最后恢复 100%、刷新、滚动再取样。
5. 要用本工具观察已准备好的标签：配置只保留一个 state，两个 URL 必须与标签准确一致；指定 --cdp 和 --case。工具不导航/resize 标签，但会把鼠标和滚动位置重置并执行配方。每次前手工复位弹窗、标签内容等状态。

```bash
node scripts/audit/capture.mjs --config /path/native-sample.json \
  --cdp http://127.0.0.1:9222 --case zoom-125 \
  --out /path/evidence/native-125
```

external-browser-observation 只表示观察现有浏览器，不证明它经过原生缩放。report.nativeZoom 仍为 NOT_RUN；另写原生操作记录，包含浏览器 UI 的读数证据、100% 基线、每档度量和截图尺寸，再汇总为已验收。工具不会凭 case 名“zoom-125”自动授予通过。

### 自动驱动（Linux/X11）

已经提供 scripts/audit/native-zoom.mjs。需要系统已有 Xvfb、xdotool 和 ImageMagick import，使用仓库 Playwright 及可选 --executable；不启动宿主业务服务，不连接日常 Chrome。驱动创建并清理自己的虚拟显示和临时浏览器配置，viewport:null；100% 基线包含原始 DPR，不能假定它总是 1。

```bash
node scripts/audit/native-zoom.mjs --config /path/audit.json \
  --out /path/evidence/native --executable /usr/bin/google-chrome
```

可在配置添加 nativeZoom（普通 audit 的 cases 在这条路径下不决定窗口大小，仍需保留有效 cases）：

```json
{
  "nativeZoom": {
    "levels": [25, 33, 50, 67, 80, 90, 100, 110, 125, 150, 175, 200],
    "windowWidth": 1920,
    "windowHeight": 1200,
    "settleMs": 350
  }
}
```

每档对两站先 Ctrl+0，再真实 Ctrl+plus/minus；通过相对基线 DPR、CSS视口反比和物理画布不变交叉校验，不依赖按键次数。保存浏览器菜单整屏 PNG，供识图读百分比。刷新后复查缩放，再执行各 state 配方并生成独立 report/viewer，结束恢复 100% 并刷新验证。每个 state 从刷新开始，因此 SPA 只存内存的前置条件需明确放进配方。

native-report.json 的 nativeZoom=PASS 只代表原生操作及度量验证；status 是各状态测量结果汇总，visualReview 和 uiReadoutReview 默认 NOT_RUN。菜单百分比和页面观感仍要实际识图。内部每个 paired report 保留 external observation 的 NOT_RUN，原生操作证据由外层 native-report.json 关联，不能摘取子报告冒称独立完成原生验证。

当前仅支持 Chromium/Linux/X11 和标准 25%–200% 档位（另支持75%）。参考与本站需不同主机，避免 Chrome 按主机共享缩放设置；不导入 storageState，也不自动登录。缺依赖、按键未生效或基线不一致会报 BLOCKED/失败，不退回 CSS zoom。其他桌面环境仍按上面的人工操作法。

CDP 物理截图采用 Page.captureScreenshot，fromSurface:true、captureBeyondViewport:false，读取 PNG 头宽高。两张截图尺寸不同不应拉伸到一样再比较，先检查捕获环境。全页截图和物理视口截图也是不同证据。

实测坑：外部 CDP 观察后台标签时截图曾挂起；在每次操作和捕获前 bringToFront 后通过。工具已加入前台切换和截图超时，并验证断开采集连接后原浏览器和标签仍可使用。该回归使用 headless Chrome 的现有标签，不是原生缩放验收。

## 向下一轮交接

先看同状态整页/叠图，读 report.json 中失败的环境、共同祖先、raw，再读子元素 relative/style 和 sourceCandidates。每轮只改一个有证据支持的规则，复测失败点和一个独立样本，最后再识图检查。功能另验：链接点击后的真实页面/刷新、登录/短信登录、面板移入/离开/Escape、异步内容和窄屏边界。

留“现象 → 假设 → 证据路径 → 改动 → 复测结果”。构建、几何、像素、交互、登录态分别报结果；不要把配置覆盖以外的内容写成 PASS。一个模型无法理解截图时，可以先完成这些数据操作，再将无法解释的局部截图和误差交给更强模型。
