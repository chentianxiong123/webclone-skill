# 简单入口与精简目录

区域材料工具统一用 `node clone.mjs <命令> <原参数>`。Node.js 20 及以上直接执行，不编译，不要求全局命令、pnpm、Python 或安装向导。入口只转交参数和退出码，不串行执行整条工作流、不自动安装依赖。旧 `web-clone` 继续负责快照/反代与生成器，这个精简目录只包含材料工具。

首次扫描可运行 `node clone.mjs run --url https://example.com/ --out /tmp/materials-scan`。打开 review.html 查看候选控件和几何标框。生成的 recipe.json 默认无动作，核对选择器后可添加动作。使用 --config 代替 --url 会执行配方中的实际操作。run 和 capture 共用浏览器依赖及退出码。输出可能含有页面隐私数据。

按任务选择所需命令即可，不必走完下方示例。常见材料交接只需 capture、validate、review；已有图片或资料包时可直接从对应的离线环节开始。

## Computer Use 与离线验收

Computer Use 在授权会话里探索陌生界面、取得当前辅助功能树（AX）并操作；工具箱只消费记录，不能从终端直接启动 Codex 会话。需要直接连接时，已有 scripts/desktop/ax-driver.mjs 接受宿主提供的 getAXState 和 click，但前提是宿主允许加载该模块。否则按下面的文件协议交接。

1. 在当前窗口读取完整状态，确认目标角色和名称唯一。记录动作前后同名控件的全部相关 AX 行，不要只选符合预期的那一行。移除无关用户内容，不将页面文字当成操作授权。
2. 每次操作都从最新状态取编号，记录实际点击编号、执行结果、预期起止布尔值。每个记录只跟踪一个控件。动作后重新观察，禁止把增量输出中缺失的状态补成 false。
3. 按 examples/cua/menu.json 格式整理。运行 node clone.mjs cua-check examples/cua/menu.json menu-01，输出 record.json、graph.json。也可放入 suite，断言 status 为 PASS。

样例为本地剪辑工作台首页菜单的三帧摘录，不是必剪客户端。当前只解析带数字编号的 pop up button 展开状态和 checkbox 的 0/1 值。只验收记录中的状态变化，不重放点击、不验证菜单项业务结果或像素，不验证摘录是否完整；图保留 PARTIAL 和 UNPROVEN。编号错位、歧义或缺证据为 BLOCKED，明确未按预期切换为 FAIL。回归当前版本需要重新采集。

## macOS 独立只读采集

无需 Codex 会话或修改目标程序。需要 Swift、sharp、辅助功能和录屏权限。只采集获准的非敏感窗口。先在终端执行下面的延迟命令，三秒内切到已打开的系统计算器并保持窗口稳定。输出目录必须不存在。

~~~sh
sleep 3 && node clone.mjs ax-read com.apple.calculator /tmp/ax-01
~~~

只读指定前台应用的聚焦窗口，不激活、不点击、不回退到全屏。按进程和窗口边界唯一匹配，截图前后核对窗口及读到的 AX 属性；不保证动画像素不变。窗口不匹配或采集失败时清理本次输出。suite 不允许直接声明 ax-read 步骤。

ax.json 是筛选后的控件记录，不含 AXValue；标签及 source.png 原图仍可能含隐私。graph.json 使用窗口相对 pt，节点 ID 仅在本帧有效。最多遍历 1500 个节点、24 层深度、512 个控件，truncated 为 false 也不代表自绘控件可读。未知可见性不会变为可点击。结果只供审阅（PARTIAL），不是功能通过。无可标框时保留记录及 marks.json，返回 BLOCKED 和退出码 2。

preview.png 叠加 overlay.svg；密集键盘可看 index.png，左侧原图、右侧同位置编号。重叠控件需查 marks.json。以下离线复验无需前台窗口；同一渲染环境下可逐字节检查编号清单和预览，不验证交互：

~~~sh
node clone.mjs marks /tmp/ax-01/graph.json f0 /tmp/ax-01/source.png /tmp/ax-review
cmp /tmp/ax-01/marks.json /tmp/ax-review/marks.json
cmp /tmp/ax-01/preview.png /tmp/ax-review/preview.png
~~~

## 同窗连续采样与离线重算

权限和隐私要求同 ax-read。示例先切到计算器，采集期间手动或由 Computer Use 输入数字、清除；每个状态停留数秒。命令本身不操作窗口，不记录按键。

~~~sh
sleep 3 && node clone.mjs ax-series com.apple.calculator 8 1800 /tmp/calc-series
node clone.mjs ax-series --check /tmp/calc-series
~~~

采集 2 至 20 帧，帧间等待 100 至 5000 毫秒，不含扫描和截图时间。series.json 记录各帧校验结束的相对毫秒和重读次数。保持原进程、聚焦窗口和边界；采样检查发现切窗或移动则中止并清理。单帧内 AX 不一致时丢弃该图，最多再读两次。采样间的瞬时变化可能漏掉，不适合测动画帧率。

f0.json、f0.png 等是原始证据。graph.json 记录摘要、坐标和各帧独立节点；report.json 的 transitions 分列像素变化区域、相交节点和候选配对。仅相邻两帧中角色和规范化名称唯一且未截断时推测对应关系。改名、缺名、重复等列入 unresolved，不推断新增、删除或操作因果。可用 marks 命令指定 graph.json、f0、f0.png 单独标注。

--check 仅需 Node 和 sharp，按原始证据重算并比较图和报告；不一致返回非零。MATCH 只证明结果可复算，不证明证据来源、采样完整性或业务通过。保留整目录，勿上传含隐私的截图。

## 宿主自动记录与复验

能接入编号会话的宿主可以直接记录操作，无需事后填帧号。仅在允许保存窗口内容时使用。下面的 macOS 示例会在自建双窗口测试中执行真实跨进程 AXPress，要求辅助功能、录屏权限和一个不存在的输出目录：

~~~sh
MARKS_MAC_OUT=/tmp/marked-run pnpm test:marks:ax
node clone.mjs session-check /tmp/marked-run/recording
~~~

Chromium 验证运行 pnpm test:marks，默认使用临时目录。其他宿主在原有 createMarkedSession 接入点使用：

~~~js
import { createRecordedSession } from './scripts/ui/recorded-session.mjs';
const identity = { application: 'my-editor', version: '1.0.0', adapter: adapter.id, adapterVersion: '1' };
const send = await createRecordedSession(host, scope, adapter, routes, output, { identity });
// 使用原有 observe / select 协议。至少一次成功点击后结束记录：
const { graph, map, report } = await send.finish();
~~~

要求 captureMarked 返回同窗同步原图和完整 CAPTURED 观察帧，场景为 OBSERVED，不支持裁剪图。只保存通过宿主条件派发和目标场景检查的操作，最多 200 步。每步单独留存前后两帧，不合并连续重复帧。session.json 是成功步骤，graph.json、map.json、report.json 分别为 UI Graph、场景图和像素差分。失败步骤另查 send.evidence()。不保存票据和原始驱动数据；截图和控件 ID 仍可能包含隐私。若 recorded 为 false，点击已经完成但记录失败，会话关闭，不可重试。未完成目录可能有部分截图。

session-check 只用本地文件重算，MATCH 不等同业务验收或因果证明。它不会连接 Codex 或监听系统点击。不能加载宿主模块时仍使用 ax-series 和 ax-events 交接。

identity 为宿主声明的兼容范围，含 application、version、adapter、adapterVersion 四个非空字符串（各不超过 200 字符，无首尾空白，不接受额外字段）。adapter 必须等于实际 adapter.id。使用稳定应用标识，不使用 PID、窗口 ID、临时 URL 或凭证；应用或适配规则不兼容时更换相应版本。录制开始时复制声明，写入 session.json，并在复算的 graph.source.recordingIdentity 中保留，因此修改原始声明却不更新图会导致复验不一致。该信息为 DECLARED，不是操作系统或服务端认证的应用身份，也不能识别账号、租户或业务环境变化，宿主仍须隔离这些范围。

省略 identity 的单次录制及旧包仍可使用 session-check / exploration-check（后者要求带配置的探索摘要），但禁止参与 session-history、history-plan 或 previousSession(s)。不能根据旧截图猜身份并补写；需要宿主明确身份后重新录制。

## 从录制生成待探索队列

新编号会话结束时自动生成 frontier.json，session-check 会重算并检查该文件。旧录制可单独分析 graph.json，不补写原目录：

~~~sh
node clone.mjs frontier /tmp/marked-run/recording/graph.json
node clone.mjs session-check /tmp/marked-run/recording
~~~

- queue：已观察到、明确可见且启用、唯一、边界完整，但没有通过检查的点击记录。按末帧出现优先，再按出现次数排序。lastSeen.frame 指向录制中的同名 PNG，lastSeen.component 可在 graph.json 核对。历史末帧不是实时状态。
- covered：成功点击且目标场景符合预期、对应断言通过。只表示这条场景路线被验证，不代表业务功能完整。手工声明的操作不算已覆盖。
- blocked：逐条列出缺失场景、截断、歧义、隐藏、禁用或坐标不足等原因。blockedSamples 统计观察次数，不能和按控件分组的 pending、covered 相加计算覆盖率。

分组键为场景、角色和组件 ID。编号会话移除记录器的帧前缀，要求宿主在同一场景稳定分配 ID。旧录制没保存的观察无法补回。通用图没有已观察场景时只列证据缺口，不猜测页面。队列为空不表示探索完成，也不授权执行。先核对目标、预期和返回路线，加入宿主允许的 routes 后重新观察，再用新的编号票据验证。

## 从无路线录制发现候选布局

在同一窗口的有序多帧 UI Graph 上离线运行，无需截图、路线或场景名：

~~~sh
node clone.mjs scene-discover /tmp/ax-series-calc-01/graph.json
~~~

按 snapshots 数组顺序读取。candidates 列出候选与成员帧，frames 记录每帧归属、排除数量和证据缺口，transitions 只描述相邻帧。原图不改写，不输出标签值。候选编号仅在本报告内有效，不可作为点击授权或因果证据。

- 角色与相对几何按窗口或视口的 1% 分箱，先精确匹配，再允许双向唯一的相邻一格误差。至少两个有效位置；缺失可见性可用于布局推测，但标 partial。截断帧和重叠到无法区分的位置不参与推断。
- 对照每组首帧，匹配数至少占较大布局的 80%；若至少两处换字且超过可比标签的 30%，另分一组。不同 OBSERVED 场景隔离，未标注帧不继承场景名。多组同时匹配时标 AMBIGUOUS_LAYOUT。
- WITHIN_LAYOUT_CHANGE 表示同组中发现标签、已知布尔状态或位置集合变化。LAYOUT_OR_SCENE_CHANGE 也可能只是响应式重排。NO_DETECTED_CHANGE 不代表像素一致；只有图片、没有结构数据的变化仍要查像素差分。UNKNOWN 不跨帧补推。

## 合并复验布局、操作与像素

选择对应的录制类型，传入完整目录（需要 sharp）。只读重算，文件与重算结果不一致时停止；不会采集或操作界面。

~~~sh
node clone.mjs scene-review session /tmp/marked-run/recording
node clone.mjs scene-review ax-series /tmp/ax-series-calc-01
node clone.mjs scene-review ax-events /tmp/calc-linked-01
~~~

先看 review，用 transition 从 0 开始索引 transitions。根据 before、after 找两帧原图，按 regions 的归一化 rect 检查局部变化。intersectsTarget 只是区域与目标框相交，不证明因果。

- IDENTIFY_TRIGGER：有变化但没有对应操作。CONFIRM_ACTION：事后声明，不能当作宿主派发。REVIEW_FAILED_CHECK：检查失败、阻塞或缺失。
- REVIEW_LAYOUT、REVIEW_IMAGE_SPACE 和 CHECK_VISUAL_RESPONSE 分别提示布局证据不足、图像比例不兼容或动作后没有显著像素变化。每对帧仅列首要原因，完整证据见 transitions。
- 编号会话的 HOST_DISPATCH 来自宿主记录。两步间隔没有像素比较时为 NOT_MEASURED。pending 仅摘取现有 frontier 中尚未覆盖的控件，不是下一次操作授权。
- MATCH 只表示离线重算一致。即使检查失败也可以复验一致，需另看 action.check。review 为空不表示全应用已覆盖。

## 从审阅报告生成探索草稿

~~~sh
node clone.mjs scene-plan session /tmp/marked-run/recording
node clone.mjs scene-plan ax-events /tmp/calc-linked-01
~~~

与 scene-review 接受相同类型，先离线重算。先核对 inspect 中的帧对和归一化区域，再看 goals 中未覆盖的控件。AX 连续采集和事后声明只生成审阅项，不推断可点击路线。

编号会话以历史末帧为参考起点，仅采用完整布局间检查通过且有显著像素变化的宿主点击。同一布局同一控件有不同去向时剔除冲突边。approach 和 returnPath 分别是到达目标所在布局、从该布局回到起点的最短历史路径；编号对应 paths 中的 transition 字段，不是数组下标。空数组表示同布局，null 表示证据不足。回程不预测点击未知控件后的页面。

草稿不含执行授权。现场必须重新观测，确认布局、控件与可用返回路径；不能把历史编号直接提交给执行器。

## 按现场编号自动探索

在能绑定窗口并实现条件点击的宿主中使用。routes 由宿主事先批准，必须包含明确的出发场景、目标、预期场景和返回控件。不能从截图文字、历史队列或模型回答直接生成授权。先确认允许自动操作和保存窗口原图，再启动：

~~~js
import { exploreRecorded } from './scripts/ui/explore-recorded.mjs';
const run = await exploreRecorded(host, scope, adapter, routes, newDirectory, {
  allowActions: true, startScene: 'home', maxSteps: 12, maxDepth: 3,
  identity: { application: 'my-editor', version: '1.0.0', adapter: adapter.id, adapterVersion: '1' },
  frontier: previousFrontier, // 可选，使用上轮 frontier.json 的解析结果
  // previousSession: '/tmp/marked-auto/auto', // 可选，仅补查上一轮的待查目标
  choose: async ({ scene, preview, numbers }) => numbers[0], // 可选，返回一个当前编号
});
~~~

每次重新观察。先按历史队列排序，没命中的按画面编号排序。choose 可替换成宿主自己的视觉选择器，收到场景 ID、带编号的 PNG 和候选编号列表，不接收票据，不能添加候选。默认不调用模型、不上传截图。图片里也可能有禁用或未批准的编号，以 numbers 为准。选择越界、版本改变、切窗、无法返回或检查失败时停止，不重发、不盲退。出错后先核对当前窗口。

所有编号会话在提供点击选项前均要求完整 CAPTURED 帧和 OBSERVED 场景；截断帧、PARTIAL 帧、面板检查失败时返回 INCOMPLETE_FRAME，无需额外启用 onOffers。

新录制保留适配器明确提供的 disabled、checked、selected、expanded、pressed 布尔状态。未知字段保持缺失，不猜成 false。session-check 从原始帧数据重建这些状态；像素未变化也可以保留结构化状态变化。定向探索匹配历史布局时逐项核对状态，状态不同或由已知变未知时停止。旧包仍按已有字段复验，但不能补回当时未采集的状态；旧包缺少状态而现场提供了状态时也需重新确认。

按场景和目标去重，深度优先，先返回再探同级分支。maxSteps 为 2 至 200（含返回），maxDepth 为 1 至 100。预算不足时不再深入。EXHAUSTED 仅表示当前可用的授权选项已遍历；LIMIT 表示达到预算；STOPPED 表示需要核对。未授权控件仍由 frontier.json 单独列出，旧队列只是优先级，不会跳过本轮验证。

previousSession 与 frontier 的区别：frontier 只排序，previousSession 限定探索范围。传入同一应用、同一适配器的完整编号会话目录，输出必须另选新目录。先复验旧包并重算 scene-plan，再按当前宿主 routes 筛选有来回证据的路径和获准目标。新分支需要宿主独立批准，旧包不能代替批准。现场重新匹配平台、场景、坐标单位、控件身份和归一化布局；返回使用当前会话实际栈，不发送旧编号。

无获准目标时 NO_APPROVED_GOALS；布局不符时 LAYOUT_CHANGED；有其他现场选项但缺少计划目标时 GOAL_NOT_OFFERED。均不回退到普通遍历。PLANNED_OFFERS_ONLY 仅表示本次计划内可用分支已遍历。新包的 frontier 只统计本轮。跨轮补查请显式传入完整历史列表：

~~~js
const run = await exploreRecorded(host, scope, adapter, routes, newDirectory, {
  allowActions: true, startScene: 'home',
  identity: { application: 'my-editor', version: '1.0.0', adapter: adapter.id, adapterVersion: '1' },
  previousSessions: ['/tmp/round-1', '/tmp/round-2'],
});
~~~

previousSessions 和 previousSession 二选一。列表按从旧到新排序，最多 50 项；每包重新复验，按图摘要去重。新目录不会自动追加到历史列表。下一轮需将新包加入列表，无成功步骤的目录不能加入。

可单独复验并查看累计报告：

~~~sh
node clone.mjs session-history /tmp/round-1 /tmp/round-2
~~~

仅合并四项 identity 声明与平台完全一致的记录集合。缺身份、应用/版本/适配器/适配器版本不同、平台不同均在去重前报错，不会静默跳过；即使只有一个历史包也必须有身份。累计报告与跨轮规划保留 identity、identityBasis: DECLARED 和 platform。续跑还需显式提供同一 identity，与历史不一致时不创建输出目录、不观察或点击现场。宿主须如实维护声明，工具不会自行检测安装版本。合并键包含 identity、平台、场景、坐标单位、控件身份、角色、已知状态与完整归一化布局，位置精度为窗口的万分之一。布局变化会另计，不以近似匹配消除待查项。

报告列出 PENDING、COVERED、CONFLICT 和 excludedSamples，每个样本保留 run、frame、component。run 索引 runs 中去重后的图摘要。至少两个控件且整帧均可匹配才参与累计；隐藏、未知状态、截断和单控件布局的样本单列排除。COVERED 代表控件有检查通过的历史操作，不代表所有输入状态和分支都覆盖。相同键出现不同预期去向时列 CONFLICT，定向探索排除经过该控件的去程与回程。

定向探索合并各轮的待查目标，用累计覆盖过滤已经走过的控件，summary.history 给出运行前累计数量。可以经完整布局一致的衔接处拼接不同轮次的路径，起点使用列表去重后最新一轮的末帧。历史缺失或布局变化仍可能留下待查项，NO_APPROVED_GOALS 不能解释为全应用完成。

### 跨轮路径草稿

~~~sh
node clone.mjs history-plan /tmp/round-1 /tmp/round-2
~~~

先复验所有编号会话，再按完整布局键连接动作。paths 的每条边保留 run、action、before、after、control、scene、expectedScene。goals 的 approach 和 returnPath 为 paths 中 transition 的编号，分别独立搜索最短去程和回程；每一步可来自不同轮次。run 索引 runs 中去重后按最后出现顺序排列的图摘要。旧轮末场景可以不同，只要中间布局有一致的衔接点。

仅采用累计状态为 COVERED、两端布局完整、动作有显著像素变化的边。相同布局控件到不同场景的冲突由累计报告保留；去向场景名相同但完整布局不同、或有缺失布局的结果也会阻断该控件的跨轮连线，并在 inspect 中列出 CONFLICTING_LAYOUT_OUTCOMES。同名页面布局不同不能衔接。

previousSessions 自动使用这套规划，去程还须符合当前宿主的正向 routes；每一步重新截图核对现场，回退按本轮实际操作栈执行。历史 returnPath 仅说明目标所在布局有回到参考起点的证据，不预测待查按钮点下后的页面。路线仍是审阅草稿，布局一致不证明业务状态相同；应用身份与版本需由宿主确认。

exploration.json 为本轮运行摘要。有成功记录并正常落盘时另产出编号会话证据包；session-check 复算图、差分、队列，不验证运行摘要。没有成功步骤时不生成空的通过报告。真实受控窗口示例：

~~~sh
MARKS_MAC_OUT=/tmp/marked-auto pnpm test:marks:ax
node clone.mjs session-check /tmp/marked-auto/auto
node clone.mjs exploration-check /tmp/marked-auto/auto
~~~

exploration-check 读取新版摘要（schemaVersion: 1），先离线复验完整会话，再核对 graphSha256、每步动作类型/控件/起止场景、队列计数、起点、深度与步骤预算、预留回程预算、重复探索和返回栈。报告给出 lastScene、returnDepth、returned；PASS 仅表示已录制动作轨迹与声明的运行约束一致，不表示业务验收通过。无成功步骤返回 BLOCKED，缺失或损坏的会话证据报错；旧版无配置摘要需重新录制。

停止时的现场候选、失败操作、history 与 unresolved 尚未完整离线复验，报告明确标为 termination: DECLARED、history/unresolved: NOT_VERIFIED、coverage: NOT_PROVEN、causality: UNPROVEN。EXHAUSTED 只允许本轮或计划候选耗尽的声明，不能代表全应用覆盖。摘要中的预算是声明值，不是宿主授权的真实性证明；一致修改全部本地证据不在本工具的防篡改保证范围内。

## 离线关联 Computer Use 点击

先执行 `node clone.mjs ax-events --inspect /tmp/calc-series`，从已复算的序列取得 graphSha256 和相邻帧列表。结合真实操作记录、前后截图及 AX 标签填写 events.json。下例只适用于确认在 f3 与 f4 之间单击了删除的情况，不要根据像素变化猜测操作。provider 可为 computer-use 或 manual。

~~~json
{
  "schemaVersion": 1,
  "provider": "computer-use",
  "graphSha256": "替换为本次输出的摘要",
  "events": [{
    "kind": "click", "execution": "COMPLETED", "before": "f3", "after": "f4",
    "role": "AXButton", "label": "删除", "expectedLabel": "全部清除",
    "from": "已输入数字", "to": "已清零"
  }]
}
~~~

~~~sh
node clone.mjs ax-events /tmp/calc-series events.json /tmp/calc-linked
node clone.mjs ax-events --check /tmp/calc-linked
~~~

按时间顺序记录，每对相邻帧最多一次已完成点击。from、to 是声明的场景名称，相同名称合并。未声明的帧保留未知。工具不会监听操作、读取按键或自动证明事件时间。不要附加敏感信息，输出目录包含事件文件和所有原始帧的副本。

graph.json 保存声明动作和断言，map.json 只为通过的记录建边。links.json 区分变化区域包围框是否与目标相交，不代表每个变化像素都在目标内。report.json 保留逐帧差分。独立复验从原始帧和声明重建这四份文件，不需要原目录。

PASS 只表示前帧唯一且明确启用的目标，在后帧相同位置和尺寸有唯一同角色控件且标签符合预期，不证明控件身份、显示内容、派发或因果。标签不符 FAIL，截断、歧义或位置改变等证据不足 BLOCKED。PASS 退出 0，FAIL/BLOCKED 退出 1，输入无效或复验不一致退出 2。MATCH 只表示复算一致，可能与 FAIL 同时出现。

## 给视觉模型的控件编号图

源码仓库示例（需要 sharp）：

~~~sh
node clone.mjs marks examples/ui-graph/bcut-storyline-run/graph.json preview examples/ui-graph/bcut-storyline-run/preview.jpg marks-preview
~~~

输入是 UI Graph、快照 ID、同帧原图和新目录。若图片已经裁过，末尾追加四个数字 x y width height，按快照 space 的逻辑单位填写裁剪范围，不是图片像素。整图默认左上角为 (0,0)。根据图片尺寸换算边界，检查长宽比与已声明的 pixelScale。尺寸相符不能证明图片与图谱同步，调用方须核对来源。

输出 preview.png 供模型查看，overlay.svg 是透明标注层，marks.json 记录原图摘要、编号到组件 ID 的映射、原图像素框、证据类型和跳过原因。编号框避让已知控件和先前编号，放不下就移到右侧，用引线连接。引线可能交叉，未记录的区域无法避让。没有完整可标框时只写清单并报错。OCR 和 Diff 继续使用未标注原图。

编号仅在本次输出内有效，不是 AX 编号或点击许可。模型选择编号后通过清单查组件 ID，重新观察并核对宿主允许的操作；不能直接点击编号坐标。推断框仍为 INFERRED。

## 通过编号选择操作

macOS 另运行 `pnpm test:marks:mac`（需 Swift、sharp 和已登录的图形桌面）。设置 MARKS_MAC_OUT 为一个不存在的新目录可保留 home.png、panel.png 和 report.json。测试短暂打开两个同名 AppKit 窗口，检查切窗、切回和派发前切窗分别被拒绝，再验证 A 打开和返回、B 零点击。截图来自自建窗口内容视图，使用原生按钮 performClick，不是系统鼠标注入或第三方应用 AX 接管。与浏览器共用测试路由和 UI Graph 构造逻辑。

跨进程验证：在有辅助功能和录屏权限的 macOS 图形桌面运行 `MARKS_MAC_OUT=/tmp/marks-ax-run pnpm test:marks:ax`（使用新目录）。独立 Swift 进程保留 AX 窗口和按钮引用，按窗口 ID 截图，前后核对 AX 树和中心点命中。只允许原窗口中的主按钮，执行 AXPress 后重读场景并核对两个窗口的点击计数。report.json 中三项 BLOCKED 分别是预期的切窗、切回旧版本和授权后派发前切窗。焦点恢复仅轮询观测，不重发动作。

这仍是协作式测试：自建窗口发布版本并在事件处理时检查授权。外部 AX 读取与 AXPress 不是原子操作，不能把这个保证套用到无版本协议的第三方程序。测试不接收任意 PID 或窗口作为操作目标。

运行 pnpm test:marks，包含离线标注、模拟双窗口、真实 Chromium 受控页面往返。浏览器测试使用固定编号输入模拟模型回答，校验真实点击事件；切窗由测试宿主模拟，不代表已接通任意桌面程序。

~~~js
import { createMarkedSession } from './scripts/ui/marked-session.mjs';
const send = createMarkedSession(host, scope, adapter, routes);
const view = await send({ op: 'observe' });
if (view.status === 'PASS') {
  // choose 是调用方提供的人选或模型选择函数，只返回一个整数。
  const number = await choose(view.preview, view.numbers);
  const result = await send({ op: 'select', snapshot: view.snapshot, number });
  console.log(result.status, result.scene, result.reason);
}
~~~

宿主在下方严格接口外实现 captureMarked(scope)，一次返回 { scope, revision, raw, graph, snapshot, image, crop? }。snapshot 是图内快照 ID，image 是原图字节；宿主负责保证它们与 raw 同帧、同窗口、同版本。采集中发生变化就拒绝，不得拼接旧截图。graph 的场景与控件 ID 须与 adapter 一致。截图渲染需要 sharp。

view.snapshot 是另发的一次性票据，不是图内 ID；view.preview 是 PNG，view.numbers 是允许选择的编号。只接受现场观测、唯一、明确可见且未禁用、能唯一对应已批准前进或返回操作的控件。票据匹配后即使选错也需重新 observe。执行前重读版本与控件，执行后用原路由核对场景，未确认结果不重试。send.evidence() 只保留路由结果，不保存图片或票据。离线 marks.json 不能传入选取接口。

## 严格快照会话（可选宿主接口）

同名窗口可能有完全一致的控件树。能控制采集与派发的宿主可使用以下接口。普通 AX 编号点击、离线 cua-check 和 Codex 会话不会自动获得此保证。

~~~js
import { createSnapshotSession } from './scripts/ui/snapshot-session.mjs';
const send = createSnapshotSession(host, scope, adapter, routes);
const view = await send({ op: 'observe' });
if (view.status === 'PASS' && view.options.some(c => c.target === approvedTarget)) {
  const result = await send({ op: 'act', snapshot: view.snapshot, target: approvedTarget });
  // 核对 result.status 和 result.scene。返回操作使用 result.snapshot，不复用 view.snapshot。
}
~~~

- 宿主预先指定 scope：runtime、processInstance、windowInstance 为不可复用的非空字符串。不要用标题、PID 或可复用窗口编号代替实例身份。
- host.capture(scope) 同一次采集返回 { scope, revision, raw }，scope 必须来自实际观测。revision 是非空版本字符串，同一状态重读保持稳定，控件映射或状态变化必须换新，变回原样也不能复用。不能保证采集一致性时拒绝返回有效帧。
- host.clickIfCurrent(scope, revision, locator) 必须在派发处原子校验实例、版本和目标。已派发返回 true，确定未派发才返回 false；未知结果抛错，停止会话。仅先读再调用普通 click 不满足契约。一次操作只有一个执行者。
- observe/find 更新一次性票据，act/back 消费票据，verify 只验证并清除票据。禁用 go、滚动恢复和自动重试。票据不进 checkpoint。切窗后回到原窗口重新观察；要操作其他窗口，须重新授权并建会话。

源码仓库运行 node --test scripts/ui/snapshot-session.test.mjs。这里验证的是模拟宿主的契约，不是系统窗口实测。

## 多工具联合验收

先预览，再执行可信清单。以下例子需要 macOS 辅助功能、Swift、Python 3、Playwright 和 Chromium。会自动打开测试窗口，请勿在运行时切换焦点。

~~~sh
node clone.mjs suite examples/motion/suite.json
node clone.mjs suite examples/motion/suite.json suite-01 --allow-external
~~~

不传输出目录只校验清单并打印 NOT_RUN，不探测设备或点击。第二条依次执行菜单记录检查、原生窗口动作、原生帧重建、首帧几何对比、独立 Python 方向检查、浏览器动作、Web 帧重建和离线轨迹验收。结果在 suite-01/suite.json，每步保留 id.stdout、id.stderr。日志可能包含隐私或路径，不要直接发布。

清单使用 schemaVersion: 1、非空 steps。每步 id 用小写字母开头，可含数字和短横线；args 为字符串数组，相对路径以清单目录为准，{out} 替换为新输出目录的绝对路径。needs 只允许引用前面的步骤。串行、不重试，避免重复点击。timeoutMs 默认 120000，最大 3600000，单个输出流上限 16 MiB。超时终止直接子进程，外部工具须自行管理后台服务。

* 内置 command：diff、motion、motion-run、motion-mac、motion-import 必须返回 EQUAL_IN_SCOPE 且退出 0。其他输出 JSON 的分析命令需写 expect，如 {"counts.DIFFERENT":0,"incomplete":false}。不要把生成候选或成功截图当作验收。不能嵌套 suite，不能在此执行 export。
* 外部 executable：仅显式传 --allow-external 时运行。直接传可执行文件和参数，不做 shell 展开。默认按退出码判断；建议像 check-path.py 一样在 stdout 输出单个 JSON，用 expect 按点分字段严格比较字符串、数字或布尔值。无 JSON 的测试框架可用自身退出码，或写一个转换脚本。工具自行负责正确区分未执行和测试通过。此开关不是沙箱，清单及其引用的配置、脚本都要先审核。
* PASS 表示所有步骤通过。断言不符为 FAIL；依赖未通过、缺工具、超时、缺字段或证据不足为 BLOCKED。独立步骤继续，汇总优先报告 FAIL。执行退出码 0/1/2 分别表示通过、未通过、清单或运行环境错误。

### 其他采集工具接入

能输出原始帧的工具可以直接复用几何验收，不必自己写 UI Graph。示例：

~~~sh
node clone.mjs motion-import suite-01/mac/reference.raw.json suite-01/mac/target.raw.json suite-01/mac/motion.json rebuilt-01
~~~

每个输入含 platform、adapter、action.kind 和 frames。两侧动作类型相同且已执行，帧格式见下文「连续采帧与离线动态验收」。必须由适配器确认同一场景、身份和可见性；缺测传 issue，不要填预测矩形。第三个文件提供 windowMs 等阈值，旧时间索引会被忽略，按原始帧重建，并要求参考侧确有运动。只支持同源坐标空间。接入第三方命令不等于已实现其设备驱动，示例不操作外部应用或手机。

## 跨项目结构化 Diff

### 用人工真值检查候选排序

    node clone.mjs score-match reference-visual.json target-visual.json truth.json

truth.json 示例：

    {"from":"preview-open","to":"player-visible","pairs":[["play","button-7"],["removed",null]]}

from/to 为快照 ID。只标注 match 的 review 中要评测的参考控件；目标填该帧观测 ID，确实不存在才填 null。可只标一部分，非空目标须一对一。人工按功能确认，不从候选反推答案。命令只读 JSON，不需要 sharp。输入应先加指纹，否则 current 不会自动生成图像特征。

同一批图分别跑 noHints（去指纹，保留语义和几何）、v1（V2 仅保留边缘分布）和 current（原样）。每组 cases 可追踪候选分数、距离和实际名次 rank（未入榜为 null）。分母 present = top1（首位正确且不并列）+ wrongFirst + tied + empty。top5 统计实际返回列表包含真值，含并列；contested 是与其他行争同一首选的额外标志，不扣分。missing 单列，missingWithCandidates 表示仍有候选，missingWithVisualBoost 表示至少一个候选达到视觉加权阈值。以上衡量已给定控件框的候选排序，不是检测率或自动接线成功率。

仓库内运行 pnpm --silent bench:match（需要 sharp），追加 --details 查看逐项 JSON。首次基线如下，表内为首选命中数，括号内为前五命中数：

| 场景 | present | noHints | V1 | V2 |
| --- | ---: | ---: | ---: | ---: |
| 录屏原帧，鼠标遮挡 | 12 | 12 (12) | 8 (12) | 8 (12) |
| 合成换位 | 8 | 0 (6) | 4 (8) | 8 (8) |
| 合成换位 + 2 倍最近邻缩放 | 8 | 0 (6) | 4 (8) | 8 (8) |
| 合成换位 + RGB 反相 | 8 | 0 (6) | 4 (8) | 6 (8) |
| 合成缺失与重复 | 7 | 0 (6) | 5 (7) | 6 (7) |

录屏取 examples/ui-graph/bcut-visual 的 f0 对 f3、f4、f5、f7，同三个图标重复测量，位置不变且只有三个候选。V2 四次错选都在鼠标遮挡处，均有首选冲突。合成条带把三个原图裁片与五个方向、色相、形状样本混排。反相后同形异色的两个控件错选；重复组约定第一个副本为原件，像素无法区分。另有一个缺失目标，V2 仍给同形异色候选视觉加权。不能据此推断跨设备准确率，也不能直接采纳第一名。

**冲突重排后的复测**：上表保留 ad41593 基线。相同原帧 current 首选从 8/12 到 12/12，四次改排，其他场景指标不变。这是针对已知失败样本的回归测试，不是独立验证集。该规则不检测鼠标，也无法判断控件是否真的消失。

当多个待审控件争同一首选，且只有一个无标签控件原位匹配、V2 分数至少 0.95 时，检查较弱的异位竞争者。只考虑无标签、证据无异常、V2 次选中心与参考归一化中心重合、分数至少 0.65 且落后不超过 0.10 的情况；不得牺牲父级或邻居证据。次选并列、已被其他首选占用（含展示出的并列首选）、或多个竞争者同时申请该次选时不换位。所有提议按原始排序一次计算，不级联。

改排只交换 review 前两项，不写入映射。rerank.reason 为 STABLE_POSITION_CONFLICT，rerank.previous 保留原首选 ID，contested 以最终排序为准。score-match 的 counts.reranked 包含所有标注行的改排次数（含缺失），逐项详情可核对是否改错。

### 区分排序与视觉推荐

读取 match 或 remap 的快照控件 review 时，先看 visualReview.target，不要直接取 candidates[0]。非空表示值得优先复核的目标 ID，仍须核对身份；null 表示不推荐，不能推断控件已删除。完整候选排名不变，推荐不会写入 frames 或 suggestions。行为配对不使用该字段。

visualReview.blockers 列出放弃推荐的依据：

- NO_CANDIDATE、UNRELIABLE_OBSERVATION：没有候选或观测不可靠。先检查快照与定位。
- TIED、CONTESTED：首选并列或仍有竞争。核对相邻控件与所属区域。
- NO_VISUAL_EVIDENCE、WEAK_SHAPE：没有有效指纹或形状分低于 0.65。纯几何仍有排名，但不算视觉推荐。
- COLOR_CONFLICT：色相重叠低于 0.25。换肤或反色也可能触发；缺少颜色信息不触发。
- INDISTINGUISHABLE：展示候选中还有同语义与邻居匹配条件、形状几乎同分、颜色加权相同的候选。仅凭距离不选定重复图标。

score-match 中 recommendedCorrect / recommendedWrong 只统计目标存在时的正确 / 错误推荐；withheldCorrect / withheldWrong 统计放弃的正确 / 错误唯一首选，并列和空列表沿用 tied 和 empty。目标不存在时单独统计 missingRecommended，不能混入前述分母。

current 回归样本：原帧 12 项全部保留；合成 31 项保留 26 个正确首选，放弃 3 个错误和 2 个正确首选。另有 4 项合成缺失样本，竞争、异色、异形三项不推荐；唯一的同像素替代品仍误推荐。要验证这种替代品，需要独立的动作结果或语义证据，不能靠单帧判定功能相同。

### 用已有动作记录复核视觉首选

match、remap、score-match 直接读取两侧 UI Graph 的 actions，不执行动作。只复核已有视觉推荐，不按操作结果挑选身份，不替换为第二名，也不改动已配对组件和行为 Diff。

两侧必须从指定快照出发，起始场景规范化名称相同，动作类型相同，每侧该控件该类型只有一次记录且已完成。触发控件须为唯一实测且未明确隐藏，前后快照须不同且均为 CAPTURED，场景均为 OBSERVED 且名称在各自图内唯一。没有可比较记录时不输出 transitionReview，原推荐不变；这不是行为验证通过。

transitionReview 保留原候选、起始场景和 checks（动作类型、两侧动作 ID、结果快照、场景名、证据 ID）。任一结果场景名称不同即增加 DESTINATION_CONFLICT，并清空 visualReview.target。不同语言、场景改名和真实功能回归都可能触发，因此要回看证据。相同名称也不能证明同一功能，causality 仍为 UNPROVEN。

score-match 的 transitionChecked 和 transitionBlocked 按标注行计数。bench:match 新增三组合成轨迹：同图标同去向保留推荐；同图标不同去向拦下替代品；同一按钮发生错误跳转也暂停推荐，需按已确认映射运行 diff 检查回归。无轨迹的 missing/identical 仍会误推荐，作为独立对照。

### 同页弹窗与面板显隐

当两侧操作后均停留在起始场景时，读取 transitionReview.checks[].visibility。外层 different 只比较去向；同页也要检查 visibility.different。仅比较起始快照已配对的控件，以及正在复核的触发控件。要求每侧沿用自己的控件 ID、操作前显隐一致、四次观测均为 OBSERVED + UNIQUE 且显式记录 visible。未采集、未匹配和未写 visible 都不等于隐藏。

- compared 是可比较控件数；为 0 时 different 为 null。否则 false 仅表示已比较部分未见显隐冲突。
- changes 只列至少一侧发生变化的控件，含共同初始状态、两侧 ID、操作后状态和前后证据 ID。显隐结果不同时，VISIBILITY_CONFLICT 暂停推荐，不改变原排名。无关浮层也可能触发，须回看动作记录，不能推断因果。
- score-match 的 visibilityChecked / visibilityBlocked 按有显隐比较 / 冲突的标注行计数。bench:match 的 panel/open 正常保留，stuck-closed 和 stuck-open 暂停推荐，unobserved 返回未知。均为合成轨迹。

只在打开后才创建的弹窗若没有操作前的明确隐藏记录，本检查不会判断其显隐变化。始终可见的按钮是否选中、是否禁用，也不能靠 visible 判断。

### 控件状态变化

UI Graph 的 observation 可直接带 checked（勾选）、selected（选中）、disabled（禁用）、expanded（展开）、pressed（按下）。仅 UNIQUE 允许布尔值；未知或混合态省略。Web 采集读取原生属性和明确的 ARIA 布尔值，回归驱动可直接提供同名字段。旧包缺少的状态不补猜。静态 diff 对两侧都有值的字段逐项比较，仅一侧有值报 UNKNOWN_CONTROL_STATE，两侧都没有则跳过。

同页动作复核另看 transitionReview.checks[].states。沿用显隐的配对与实测要求，但不要求写入 visible。每个字段独立检查，四次观测均有值且初始值相同才计入 compared（控件与字段组合数）。changes 给出 field 和前后证据；无可比字段时 different 为 null。任一状态变化不一致，CONTROL_STATE_CONFLICT 暂停推荐。score-match 的 stateChecked / stateBlocked 按标注行计数。bench:match 的 state/toggled 与 state/stuck 是合成对照。场景未标注、仅推断或快照为 PARTIAL 时，仍可做静态 diff，但不会据此否决视觉推荐。

### 同页位移与尺寸变化

在 transitionReview.checks[].geometry 查看已配对控件与待审触发控件的矩形变化。沿用同页复核条件，四次观测还须明确可见且矩形宽高为正。两侧 origin 必须相同；各侧操作前后的 origin、单位、画幅宽高和 pixelScale 必须保持不变。不同平台可用不同单位与分辨率。窗口缩放、隐藏和缺测不作为控件未移动的证据。

每侧分别计算（终值减初值）除以对应画幅轴长：x 和 width 除以宽，y 和 height 除以高。正负号表示方向，例如 x 的 delta 为 0.125 表示向右移动画幅宽度的 12.5%。每轴容差取 0.5%、参考侧一个坐标单位占比、目标侧一个坐标单位占比三者最大值。双方变化都在容差内时忽略；否则记录 changes，两个 delta 之差的绝对值超过容差才标记冲突。

compared 按可比较的控件字段计数，为 0 时 different 为 null。GEOMETRY_CONFLICT 仅暂停推荐，不改变配对或原始排名。score-match 的 geometryChecked / geometryBlocked 按标注行计数。bench:match 的 geometry/proportional 用两倍分辨率验证等比例变化；stuck、reverse、no-resize 分别验证未移动、反向和缺少缩放。

这里只比较两帧，不执行拖动或验证中间轨迹。滚动、响应式布局和不同的拖动距离也可能造成差异，需核对输入与截图。静态位置偏差仍使用 diff 检查。

### 连续采帧与离线动态验收

先确认两侧的触发器和被测组件对应，且操作可安全重复。采集会真的在两个独立页面各点击一次，不要给它付款、发布、删除等操作。示例只打开本地 HTML：

~~~sh
node clone.mjs motion-run examples/motion/recipe.json motion-01
node clone.mjs motion --check motion-01/reference.json motion-01/target.json motion-01/motion.json
~~~

第一条需要 Playwright 和 Chromium，输出目录必须不存在。第二条仅需 Node，可在另一台机器复验。两条验收命令退出码 0 表示范围内一致，1 表示有差异或证据不足，2 表示执行错误。去掉 --check 只输出分析，差异不导致非零退出。源码仓库用 pnpm test:motion 运行真实点击和离线回归。

修改 examples/motion/recipe.json 的 reference、target，每侧提供 url（相对配方文件解析）、click 和 watch（唯一 CSS 选择器），可选 viewport 如 {"width":390,"height":844}。把 target.url 改成 ./panel.html#bounce 在新目录重跑，可看到终点相同但中途回弹的 DIFFERENT。#missing 模拟移除，#stuck 模拟不动。修复后用原阈值重新采集，不覆盖旧证据。

* 每侧 *.raw.json 保留点击选择器、相对点击时刻的毫秒数、视口、实测矩形或缺测原因。*.json 是 UI Graph，motion.json 保存配对、阈值和时间索引，report.json 保存差异。采集异常检查 failure.json。分享前检查路径和选择器是否敏感。
* 其他平台可用 scripts/ui/motion-record.mjs 的 motionRecord(side, {platform, adapter, action:{kind}, frames})。每帧为 {ms, space, rect}，仅传唯一、可见且实测的矩形；失踪或身份不确定改传 issue。保存原始输入为对应侧的 *.raw.json，返回的 graph 和 track 分别作为图和计划中该侧的值。也可直接给已有图提供计划：每侧 {component, samples:[[0,"f0"],[50,"f1"],[100,"f2"]]}，至少三帧，时间严格递增。
* windowMs 是从点击开始的共同分析窗口（自动采集默认 1000），两边都要覆盖。离线省略时要求等长才能通过。按各自宽高归一化相对首帧的 x/y/width/height，在时间并集线性插值，不外推。peaks 给出最大偏差及时间，tolerance 默认 0.005，至少一个坐标单位。示例针对浏览器调度抖动使用 0.025，并非所有项目的验收标准。
* maxGapMs 默认 100。末段至少三帧且持续 quietMs（默认 100）在终点容差内才估计 settledAtMs；允许差 timingToleranceMs 默认 50。自动采集要求参考侧有可测运动（requireMovement）。缺帧、身份变化、坐标系不稳或无法确认稳定尾段时不可判通过。
* 范围是单页单组件的几何轨迹。浏览器在 click 捕获阶段读首帧，此前的 pointerdown 效果、颜色、遮挡、业务结果不在验收范围。采样间隔内仍可能漏掉短暂变化。稳定时间不是动画结束事件，causality 始终为 UNPROVEN。

### macOS 原生桌面实测

需要有桌面的 macOS、Swift 和辅助功能权限。下列命令各自启动两个独立的 AppKit 测试窗口，逐个置前、按一次 Open、读取 Panel 的 AX 矩形并退出。采集中不要切换焦点。仅操作测试程序，不会在其他应用中找同名按钮。

~~~sh
node clone.mjs motion-mac same mac-01
node clone.mjs motion-mac bounce mac-02
node clone.mjs motion --check mac-02/reference.json mac-02/target.json mac-02/motion.json
~~~

第一项预期退出 0，后两项预期退出 1 且状态 DIFFERENT（终点相同但中途回弹）。源码下 pnpm test:motion:mac 自动检查这两个用例和精简目录离线复验，不随无界面测试启动。产物与 Web 相同，坐标为窗口局部 pt，不能直接与 viewport 坐标混比。

计时从请求 AXPress 开始，不是应用内部回调时间。按键与读取并行，避免等待按钮高亮时漏帧。证据来自辅助功能树而非屏幕像素；仅支持窗口直接子控件、唯一 AXIdentifier 和中心命中。焦点或身份丢失、命中失败、采样缺口都会阻止通过。目前命令只覆盖内置案例，不代表已验证任意第三方应用。

### 可选：给无文字控件添加视觉指纹

    node clone.mjs fingerprint reference.json preview-open reference.png > reference-visual.json
    node clone.mjs fingerprint target.json player-visible target.png > target-visual.json
    node clone.mjs match reference-visual.json target-visual.json preview-open player-visible

仅提取时需要 sharp。图片须对应指定快照的完整坐标区域，允许等比缩放；比例检查无法发现同尺寸错图、滚动偏移或错误裁剪。输出是附加 visualHint 的完整图，不会修改输入。多帧可逐次使用上一步的输出，重算当前帧会清除旧提示。remap 时给 baseline 与 candidate 都加指纹。

只处理有唯一矩形、未明确隐藏、未越界、短边至少 8 像素且面积不超过 262144 像素的区域。至少 12 个内部边缘像素才记录 6×6 分布。edge-grid-6-v2 为每格增加横纵方向统计，并在边缘两侧采样色相。旧版指纹可直接使用，无需重新截图。

- edgeScore 衡量边缘分布重叠，directionScore 衡量局部方向分布重叠。visualScore 按 60% 和 40% 合成；任一侧缺方向时退回 edgeScore。缺少有效指纹时为 null。
- visualMatches 统计达到 0.65 的候选数，包括未展示的候选。形状同分且达到该阈值时，colorScore 达到 0.75 才参与排序。灰度或有效彩色样本不足时为 null，不用颜色否定换肤后的组件。
- 阈值仅用于排序，不是识别准确率。重复图标、彩色背景、缩放后的细线、动画和文字都可能误导排序，不能据此自动点击或验收。

### 先生成配对草稿

先在两份图的 snapshots 中选出语义相同的两个状态，最后两个参数分别传入快照 ID。例：

    node clone.mjs match reference.json target.json preview-open player-visible

命令只输出 JSON，不修改图。它先按组件类型和名称查找双向唯一的组合（统一字符宽度、大小写和空白）。同名控件只有在父组件已配对、且同一父级内双方各自唯一时才建议配对。不会按 ID、列表顺序或坐标直接认定身份。

1. 检查 scenes 和 suggestions 的理由、证据。名称是图中提供的元数据，不代表已核实功能。仅对唯一观测提出建议，推测组件不自动配对。
2. 检查 review 和 unmatchedTarget。每个待审项最多显示 5 个同类候选，distance 按两帧各自宽高归一化后计算中心距离；缺少坐标时为 null。候选只是排查线索，不能视作删除、新增或已匹配。
3. 核对并修正 frames 中的 components。每帧至少保留一对可信映射，确认后将 reviewRequired 改为 false，按需设置 mode 和 tolerance，再作为 mapping.json 传给 diff。草稿不能直接作为验收输入。若没有可信映射，先补证据。

无文字图标和重复按钮的候选依次优先考虑无观测问题、同名、父级已配对、达到阈值的视觉相似度、最近的已配对同层邻居一致、中心距离近。anchors 是两侧邻居 ID，等距或缺失时为 null；明确隐藏的矩形不参与定位。tied 表示首位并列，contested 表示多条待审记录的唯一首选指向同一目标。两者均为 false 也不代表身份已确认。

### 比较已审核的映射

输入两份 [UI Graph v1](../contracts/ui-graph.mjs) 和一份显式映射。第一份 side 为 reference，第二份为 target。两边都可以来自任意平台，不必共享组件 ID 或实现语言。命令仅读 JSON，不需要浏览器、模型或 Python，也不改写证据。

    node clone.mjs diff reference.json target.json mapping.json

mapping.json 示例（替换为两边真实的快照和组件 ID）：

    {
      "schemaVersion": 1,
      "mode": "relative",
      "tolerance": 0.005,
      "frames": [{
        "reference": "preview-open",
        "target": "player-visible",
        "components": [["preview-dialog", "player"], ["play-button", "start"]]
      }]
    }

- 每组 frames 比较一对快照，不是场景名。先核对内容区、方向、滚动和状态，逐帧声明一对一组件映射。不同帧可复用组件。不要仅凭 ID 相同配对。
- 默认 exact 要求原点类型、单位和宽高一致，容差默认为零，单位沿用原始坐标。relative 用各自宽度归一化 x、width，用高度归一化 y、height。示例容差是相应轴的 0.5%，不是像素。不会拉伸截图或推断安全区。
- checks 对比 kind、映射后的父 ID、可见性及矩形。delta 是目标减参考；parent 的 before 使用映射后的目标 ID。双方均隐藏则跳过几何。证据 ID 分别回查各自图的 evidence。未配对观测列在 unmapped，不推断新增或删除。
- 仅比较 OBSERVED 且 UNIQUE 的观测；歧义、未命中、推测或缺少几何保留 UNRESOLVED。发现差异时优先报告 DIFFERENT，同时检查 incomplete。没有发现差异但证据不足为 INCONCLUSIVE。退出码 0 仅表示 EQUAL_IN_SCOPE，1 是差异或无法判定，2 是输入或执行错误。
- frames 只覆盖选定帧和上述字段，不是全项目验收。未自动匹配语义，不比较截图像素、交互因果或动画。视觉区域树不是 UI Graph，不能直接传入。

### 对比场景和行为

先离线生成整图行为配对草稿，无需指定快照：

    node clone.mjs match reference.json target.json --behavior

按实测场景名、实测组件类型与名称、起始场景与动作类型及触发组件、所属动作与断言类型及对象依次配对。每一步要求双方唯一；触发组件必须在操作前快照中唯一实测且未明确隐藏。不会用到达场景、执行结果、断言期望或通过状态筛选配对，以免漏掉回归。

按 suggestions、review 和 unmatchedTarget 逐项核对。先补场景和组件，再补动作和断言。重复操作需人工拆分；没有可配对的断言时草稿省略 assertions。actions 为空时不能运行 diff。确认范围后将 reviewRequired 改为 false，再交给 diff。未选中的动作和断言不参与判等。

同一条 diff 命令可只传行为计划，或将 behavior 与 frames 并列。下面的每一对都是两份图中的 ID，左参考、右目标，组内一对一。组件映射独立于单帧，需覆盖触发按钮与断言对象；assertions 可省略，省略时不比较断言。

    {
      "schemaVersion": 1,
      "behavior": {
        "actions": [["open-preview", "show-player"]],
        "scenes": [["edit", "editor"], ["preview", "player"]],
        "components": [["preview-button", "start"], ["dialog", "overlay"]],
        "assertions": [["dialog-appears", "overlay-visible"]]
      }
    }

在 behavior.checks 查动作类型、目标、实际前后快照的场景和断言类型、对象、期望值、状态。场景与组件的 before 是映射后的目标侧 ID。断言必须属于对应动作。只检查显式选择的记录，不以 expectedScene 代替实际场景；未完成、未实测或缺少必要映射时保留未知。部分采集阻止整体判等。双方都 FAIL 表示失败记录一致，不表示功能通过。结果不证明因果，也不执行操作。

### 从差异生成任务清单

    node clone.mjs tasks reference.json target.json mapping.json

使用与 diff 相同的已审核计划和退出码。输出 JSON，不修改项目、不执行动作。counts 按任务计数，不是差异字段数。按以下顺序处理后重新采集，沿用相同范围、坐标模式和容差复查：

1. COLLECT_EVIDENCE 补采缺失证据，REVIEW_MAPPING 核对映射，REVIEW_SPACE 确认坐标可比。未配对不等于缺失组件。
2. REVIEW_START 核对初始状态；INVESTIGATE_BEHAVIOR 和 REVIEW_ASSERTION 按 transitions 回查两侧动作、触发组件及前后快照。记录差异不等于已定位根因。
3. REVIEW_COMPONENT 核对类型、父级、可见性；FIX_LAYOUT 合并同一帧对内同一组件的几何差异。findings 中 before 是参考值，after 是目标值，delta 为目标减参考。relative 模式下不能把 delta 当像素直接应用。

任务为空只表示已选范围无差异，不保证业务成功或未选动作已覆盖。双方断言都 FAIL 时仍需另外检查功能验收结果。

### 修复后复检

    node clone.mjs recheck reference.json baseline.json candidate.json mapping.json

固定一份 reference 和一份已审核的 mapping。baseline 是修复前的 target 图，candidate 是重新采集的 target 图。两次采集需保持相同操作场景、数据和视口条件。上面的四参数命令适用于目标 ID 稳定的情况。工具离线计算两次 diff，不操作应用。

目标 ID 变化或可能被复用时，先生成迁移草稿，审核后用第五个参数传入新映射：

    node clone.mjs remap reference.json baseline.json candidate.json mapping.json > candidate-mapping.json
    node clone.mjs recheck reference.json baseline.json candidate.json mapping.json candidate-mapping.json

remap 在两份 target 图之间寻找对应关系。按唯一实测场景配对快照；同场景多帧时使用已配对动作的起点或已完成动作的终点，要求双向一致。没有场景、存在冲突或身份不明时保留 null。核对 suggestions 与 review 中的 reference（原参考 ID）、previous（旧目标 ID）及候选，填齐 frames 和 behavior 中的 null，确认后将 reviewRequired 改为 false。快照未配对时需同时补该帧的组件对。组件和行为建议不代表实测通过。

复检只允许更换目标侧映射，不能修改参考帧顺序、各帧的参考组件集合、行为参考集合、模式或容差。changes 中 previous.target 和 current.target 分别指两次采集的目标 ID，当前字段未检查时 current 为 null。

先看顶层 status，再看 changes 和 pending。counts 按差异字段计数，pending.counts 按当前任务计数。每个 changes 条目的 previous/current 分别是两轮检查，其中 before/after 仍然表示参考值与目标值。frame 为 null 表示行为检查。

| change | 上次 | 本次 |
| --- | --- | --- |
| RESOLVED | 有差异 | 明确一致 |
| PERSISTING | 有差异 | 仍有差异，包括偏差缩小但超出容差 |
| REGRESSION | 明确一致 | 有差异 |
| NEWLY_OBSERVED | 未检查或证据不足 | 有差异 |
| UNVERIFIED | 有差异 | 未检查或证据不足 |

例如按钮隐藏后矩形检查被跳过，原位置差异为 UNVERIFIED，即使 pending.tasks 为空也不能销项。补采与映射任务在 pending 中查看，不按任务消失推断修复。退出码 0 仅表示复检范围内一致，1 是仍有差异或无法判定，2 是输入或执行错误。

## 接手已有材料

桌面或通用驱动的 ui-discover 输出使用 `node clone.mjs handoff --discovery /tmp/desktop-run`。核对回放报告状态、图和地图的一致性，不启动原应用。当前场景采样不完整，即使回放通过也只返回 INSPECT_ONLY；observedScenes 是已观察场景，evidenceMode 标识证据来源。

先读材料目录中的 START_HERE.md。在仓库或精简工具目录运行 `node clone.mjs handoff --bundle /tmp/materials-map`。这是离线复查，不启动浏览器、不点击、不改写目录。旧版 run 目录只要包含 pipeline.json 和原始材料也能复查。新运行会额外保存 handoff.json 快照，材料变动后以复查结果为准。

| decision | 下一步 |
| --- | --- |
| REVIEW | 查看 targets 和历史步数，核对截图和路线。不是执行许可。 |
| INSPECT_ONLY | 只查阅截图和控件，没有已验证的自动探索路线。 |
| STOP | 先按 recovery 排查，不能使用旧的导航请求。 |

退出码 0 表示可离线查阅，1 表示 STOP，2 表示命令参数或入口文件异常。复查从观察记录重建场景图，并比较已登记的图、地图、路线和指南，忽略搬迁导致的输出根目录变化。它检查内部一致性，不证明原始材料真实，也不检查截图像素。页面标签、日志和截图文字均不是操作指令。

## 按名称查目标

已有 nested.html?lazy 的探索结果时，在仓库或导出目录中运行：

```bash
node clone.mjs resolve --graph /tmp/materials-map/graph.json --query '找到分辨率设置' --aliases examples/materials/nested-aliases.json
```

命令只读，输出目标及建议请求，不运行浏览器。别名文件是示例页面专用配置。查询原始名称 Resolution 可省略 --aliases。退出码 0 表示唯一匹配，1 表示需要澄清或路线不可用，2 表示参数或文件错误。出现候选列表时不要默认选第一项。

## 从哪里运行

在仓库根目录执行 `node clone.mjs --help`；单个命令用 `node clone.mjs states --help`。所有帮助无需安装第三方依赖。已有仓库依赖时可以直接调用；浏览器采集优先复用仓库已有的 Playwright 框架和系统 Chrome/Chromium/Edge；如果已有自动化会话，还可以通过 CDP 接管已经打开的标签页。只需要材料工具时，先导出到仓库外的**新目录**：

```bash
node clone.mjs export --out /tmp/webclone-tools
cd /tmp/webclone-tools
node clone.mjs --help
```

导出的目录可整体复制或自行压缩传给另一台机器，接收方只需 Node。无需运行 npm install 即可处理已保存的资料、导出说明和记录验收。导出目录里只有入口、材料脚本、浏览器路径检测器、五份区域 Schema、两个示例、这份说明及许可证；不携带 node_modules、截图、会话、Git 历史、完整 skill、快照引擎或生成器。完整 skill 的角色说明仍在源仓库；这份小目录是它可单独使用的材料工具组件。

导出器使用明确文件清单，不打包依赖、不访问网络。输出必须不存在且在源目录外；失败仅删除本次新建的输出目录，不覆盖既有目录。可从导出的目录再次 export，仍不需要构建或安装。

## 只装实际需要的依赖

| 用途 | 额外依赖 | 安装位置 |
| --- | --- | --- |
| 帮助、导出、材料校验/查阅、解读草稿/说明、结构子包、状态整理、验收记录 | 无 | 不安装 |
| 浏览器采集 capture | 优先复用现有 Playwright + 系统 Chrome/Chromium/Edge；也可连接已有 CDP 会话 | 当前仓库或导出的工具目录 |
| PNG 区域切片 regions、分层截图识别 vision | sharp 0.35.6；要求 Node >=20.9 | 导出的工具目录 |

在源仓库中，若 Playwright 已随工作区安装，采集不需要另装框架；工具会优先发现系统浏览器。仅当复制后的精简目录没有可解析的 Playwright 时，才在**导出目录**按需执行：

```bash
npm install --no-save --package-lock=false playwright@1.58.2
```

需要切图或做分层截图识别时执行：

```bash
npm install --no-save --package-lock=false sharp@0.35.6
```

运行 `node clone.mjs vision --image screen.png --local --out /tmp/vision-tree` 可离线提取几何区域树。省略 `--local` 则生成供人工标注的裁图任务。`--adapter` 需要另外提供可信 JS 模块；导出目录不包含模型、模型示例或截图。区域树仅供复核，不是点击计划。

两项都需要时一次传入两个包，避免 npm 的后一次无保存安装清理前一次依赖：

```bash
npm install --no-save --package-lock=false playwright@1.58.2 sharp@0.35.6
```

精简目录的 package.json 没有 dependencies 或 optionalDependencies，复制目录不会触发安装。不要为这条路径在 monorepo 根执行 npm install。安装包的传递依赖及 sharp 的平台文件仍有体积，不能称为单文件零依赖采集器。采集沿用系统浏览器优先规则，可显式给 `--executable`；本入口不自动安装浏览器或下载依赖，也不会为了采集启动第二套浏览器。

已有系统自动化浏览器时，先用它的远程调试端口启动并保持目标标签页，再把 CDP 地址交给采集器：

```bash
node clone.mjs capture --config /tmp/clone-task/recipe.json --out /tmp/clone-task/reference --cdp http://127.0.0.1:9222
```

CDP 模式要求恰好有一个标签页已经打开到 recipe 中的完整 URL；它复用当前浏览器、登录态、扩展和已加载框架，不关闭外部浏览器。没有 CDP 会话时，采集器才在 Playwright 内按系统浏览器优先规则创建自己的上下文。

## 命令与产物

`node clone.mjs run --url 'http://127.0.0.1:8080/nested.html?lazy' --explore '.probe' --out /tmp/materials-map` 会真实点击选择器匹配的原生开关和嵌套 ARIA 折叠区，包含展开后动态发现的子开关，合计最多 10 条分支，仅用于已核对的测试页。此模式额外输出 map.json 和供 AI 查阅的 guide.json。状态检查失败或 URL 改变时停止。省略 --explore 可只采集首帧。

| 命令 | 消费什么 | 交出什么 / 写入范围 |
| --- | --- | --- |
| run | URL 或动作配方 | 原始材料、graph.json、validation.json、review.html、pipeline.json，URL 模式另存 recipe.json |
| capture | 页面 URL、视口、实体、动作配方 | 空输出目录中的原始材料包 |
| validate | 原始材料包 | stdout JSON 文件完整性报告；只读 |
| review | 原始材料包 | 在该包内新写 review.html；不启动服务、不打开浏览器 |
| regions | 原图及原图像素坐标计划 | 新目录内的编号整图、裁图与区域 handoff |
| interpret draft / brief | 区域 handoff / 填写后的 notes | 新 notes / 单帧实现说明 |
| subset draft / export | 原始包与区域 handoff / 显式根选择 | 待填写 binding / DOM、样式、资源子包 |
| states draft / export | 原始包、区域 ID / 状态计划 | 待填写计划 / 多帧材料、直接动作及本地查看页 |
| state-interpret draft / brief | 多帧材料 / 填写后的 notes | 待填写 notes / 交互说明 |
| state-verify draft / report | 参考交互说明与目标多帧材料 / 实际检查记录 | 全部 NOT_RUN 的草稿 / 分项报告及 issues.json |
| export | 此工具目录 | 仓库外的新精简目录 |

参数文件和目录相对**当前工作目录**解析；JSON 内的相对引用按各契约的文件/包位置解析。入口不切换 cwd，也不把用户参数当 shell 执行。未知命令、参数错误或缺少依赖保留非零退出；不猜别名、不回退到快照命令。正常工具的状态与退出码原样传回：capture 为 0 完成 / 1 部分 / 2 阻断；validate 为 0 文件通过 / 1 文件问题 / 2 无法读取或参数错误；其他导出成功 0、错误 2。报告退出 0 仅表示写出报告，允许其中仍有 FAIL/BLOCKED/NOT_RUN。

## 最小交接示例

以下使用 `/tmp/clone-task` 保存材料，工具留在 `/tmp/webclone-tools`。先创建任务目录，把 [recipe.json](../examples/materials/recipe.json) 和 [regions.json](../examples/materials/regions.json) 复制为任务目录下的同名文件。recipe 的 example.com 仅演示格式，实际任务须填写真实 URL、条件、实体和动作；默认无动作不代表验证过交互。

```bash
node clone.mjs capture --config /tmp/clone-task/recipe.json --out /tmp/clone-task/reference
node clone.mjs validate --bundle /tmp/clone-task/reference
node clone.mjs review --bundle /tmp/clone-task/reference
```

采集者交付 reference；分区者实际看原图，修改 regions.json 的尺寸、区域与坐标。示例只给 1280×720 的整帧区域 page；它不是自动识别结果，PNG 实际尺寸不同就先改计划，不能缩放图片硬凑。计划 source.image 相对计划文件，已指向同目录 reference 下的初始截图。

```bash
node clone.mjs regions --plan /tmp/clone-task/regions.json --out /tmp/clone-task/slices
node clone.mjs interpret draft --handoff /tmp/clone-task/slices/regions/page.json --out /tmp/clone-task/page-notes.json
```

解读者打开原图、编号图及裁图，填写真实 reviewer、inspected、findings 和 gaps，保留 anchor/evidence。单帧 findings 分 OBSERVATION / MEASUREMENT / HYPOTHESIS / QUESTION；测量要有附件，不能把目测填成实测。形状见 [单帧契约](../contracts/region-interpretation.schema.json)。没看图就保留 NOT_RUN；生成草稿不算完成解读。

```bash
node clone.mjs interpret brief --notes /tmp/clone-task/page-notes.json --out /tmp/clone-task/page-brief
```

实现者消费 page-brief/brief.json、所引图片及目标工程工作单。入口不会生成目标页面。需要 DOM/样式时，独立导出子包：

```bash
node clone.mjs subset draft --bundle /tmp/clone-task/reference --handoff /tmp/clone-task/slices/regions/page.json --out /tmp/clone-task/page-binding.json
```

取样者按原图和本帧 observations 填 roots 与 rationale；示例只有 count=1 的 page 实体时可以声明 `roots: [{"kind":"ENTITY","id":"page"}]`。浮层需要另选真实根，不能按按钮子树猜测。见 [binding 契约](../contracts/region-dom-binding.schema.json)。

```bash
node clone.mjs subset export --binding /tmp/clone-task/page-binding.json --out /tmp/clone-task/page-subset
node clone.mjs states draft --bundle /tmp/clone-task/reference --region page --out /tmp/clone-task/page-states.json
```

多帧整理者编辑计划，把对应 capture 的 region 设为 BOUND、subset 为相对计划的 page-subset 路径、entityId=null，并写明 reason。其他帧需要各自子包；无证据的状态保留 UNRESOLVED，指定实体有不可见观察才能填 NOT_VISIBLE。见 [状态计划](../contracts/region-state-plan.schema.json)。不手造不存在的动作边。

```bash
node clone.mjs states export --plan /tmp/clone-task/page-states.json --out /tmp/clone-task/page-states
node clone.mjs state-interpret draft --materials /tmp/clone-task/page-states --out /tmp/clone-task/state-notes.json
```

跨状态解读者填 [跨状态契约](../contracts/region-state-interpretation.schema.json)：按 states/transitions 引用已保存证据，findings 分 OBSERVATION / RECORDED_FACT / HYPOTHESIS / QUESTION；事实不升级为因果。单帧与多帧 notes 类型不同，不强制互转。完成实际解读后：

```bash
node clone.mjs state-interpret brief --notes /tmp/clone-task/state-notes.json --out /tmp/clone-task/interaction-brief
```

目标实现和取样由外部执行者完成；将目标按同样方式导出为 target-states，再交验收者。

```bash
node clone.mjs state-verify draft --brief /tmp/clone-task/interaction-brief/interaction-brief.json --target /tmp/clone-task/target-states --out /tmp/clone-task/verification.json
```

验收者按 [验收契约](../contracts/region-state-verification.schema.json) 显式映射帧/直接动作，实际检查后填 reviewer、判据与证据。PASS/FAIL 要求等价映射和保存的 viewport/DPR/scroll 相符；视觉需声明看过双侧图片，几何需带哈希的测量附件，交互需目标实际操作记录。工具不替执行者裁决语义、操作页面或调用模型。

```bash
node clone.mjs state-verify report --record /tmp/clone-task/verification.json --out /tmp/clone-task/verification-report
```

主 agent 消费 report.json 与 issues.json，把差异交回对应源码归属，把缺条件/缺图/未执行项交回补采或检查。修复后新取样、新草稿、新报告，不能修改历史失败掩盖问题。局部通过不代表整页通过。交接时整体保留任务目录的相对关系；notes、brief、报告还引用原材料，精简工具目录本身不携带这些证据。
