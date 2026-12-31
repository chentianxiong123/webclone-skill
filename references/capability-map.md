# 全部能力、边界与建设顺序

跨平台增量请先读[当前平台矩阵](platforms.md)和[自动化指导书](ui-automation-zh.md)。下文编号与基线验收状态保留历史记录，不包含后续所有回归结果。

2026-12-05 根据源码、CLI 帮助、构建和指定测试盘点；2026-12-08 更新项目职责和输出方向，未据此升级运行能力状态。根 SKILL.md 是执行入口；历史实践见 [toolkit-review.md](toolkit-review.md)。

历史能力平铺和当前汇总见[能力清单](capability-inventory.md)、[基线逐文件索引](capability-files.md)及[上游核对/语言选择](upstream-review-2026-12-05.md)。当前 canonical workflow 已加入可执行的多页面规划，以及按相同证据构建和比选候选实现；它仍需在真实多页面任务中完成端到端验收。

区域材料交接的 C76–C81 已补代码与契约；C82 提供[简单入口与精简目录分发](lightweight-toolkit.md)，离线 JSON 工作只需 Node，采集/切图依赖按需安装。以上新增能力均 UNVERIFIED，未执行运行验真；不因整理入口而升级为已验证能力。

## 目标与闭环

当前优先建设[第一手材料采集](materials.md)：结构树、区域身份、声明关系、计算样式/CSSOM、截图、资源及操作前后状态。实现阶段保留方法，暂不推进目标工程生成；仅采集任务交付材料与缺口即可结束。

工具包从 Web、已绑定的 macOS 窗口和离线截图收集证据，支持场景探索、回归、前端新建与对齐。Android 等原生驱动尚未提供。目标工程的后端、打包与系统集成另行验收，见[应用复现](application-reproduction.md)。

浏览器闭环为：参考/范围 → 真站观察 → 单页本地参考（快照/静态反代）→ 同状态取样与识图 → 区域映射与布局规则 → 逐区域实现并放回整页 → 所需业务接入 → 配对测量与实际看图 → 真站证据复核与功能回归 → 证据交接与实例释放。外观、响应式、行为、源码和运行结果是目标；不要求跟随参考技术栈或先建设组件体系。

新克隆流程接入[逐页本地参考](snapshot.md#local-reference-static-serving-and-reverse-proxy)，已有页面小修可直接使用真站证据。前端可用性按任务状态判断，完整离线命中率不是必需门槛；缺图和远端数据状态单独记录。全量 DOM、视觉 API 和代码生成器按需使用。已有应用沿用自己的路由、数据、素材与运行环境。工具执行采集和测量，调用方负责推理、实现与图像判断。agent 调度、模型分配、任务队列和工作流引擎属于外部项目；本工具包提供静态规划检查与有界执行工具。

输出重点维护 Vue 3、React；其他现有框架冻结扩展。[HTMX + Alpine](htmx-alpine.md)探索界面预开发、服务端 HTML 片段接入及单应用交付，目前只有设计方法，没有生成器或完整实例通过的证据。

## 当前全部能力

“已验证”仅指明确测试范围；“有实现”指已核源码，未完成本轮端到端验证；“阻断/历史”不进入默认成功路径。

| 能力            | 入口与功能                                                                                                                  | 验证及边界                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 任务分流        | SKILL：新建/已有应用、真实路由、参考状态与结果范围                                                                          | 已审阅；非可执行调度器                                  |
| HTML/资源快照   | CLI 默认命令、core：HTTP、bundle/single、过滤/大小/并发/重试、递归发现、地址改写                                            | 有实现；全包构建过；站点保真逐例看图                    |
| 浏览器适配      | Playwright/Puppeteer adapter、adapter-common：渲染、SPA检测、参数与 hybrid 下载                                             | 有实现；本轮未完整验收两个适配器                        |
| 框架快照处理    | core/framework：检测、路径处理、hydration 策略                                                                              | 有实现；不保证恢复所有逻辑或登录态                      |
| 校验/清理/转换  | CLI validate、clean、--convert-local：资源完整性、清理、可选重下载、本地生成                                                | 帮助与源码已核；清理不自动执行                          |
| 快照服务/代理   | core/server、--serve --run：逐页本地参考，接入提取、构建与配对审计；也可复用生成的 server.js                                  | 流程已接入；按可用状态使用，本次未新增运行验收          |
| 结构观察/查询   | inspect/query：outline、定位、计数、Markdown、选择器、行、表格、表达式、输出格式                                            | parser/query 5 文件 145 项单测过；非全状态渲染审计      |
| 组件分析/生成   | core/transform、codegen：DOM/CSS/JS 分析、草稿与共享逻辑；Vue 3/React 维护，其余现有框架冻结                                   | 7 文件 102 项单测过；站点构建/业务另验                  |
| 独立 Node 提取  | scripts/js：结构、CSSOM、视觉清单、链接、shadow、懒加载、截图                                                               | 有实现；字段/参数不统一，不可直接注入 page.evaluate     |
| Node 页面提取    | scripts/js/extract-page.mjs：DOM/选定样式/矩形、截图、多视口、storage state 或复用现有 Page                         | 部分验收；不含 CSSOM、CDP、资源采集、懒加载及交互状态    |
| 第一手材料采集 | scripts/materials/capture.mjs：单侧主文档材料包、声明身份/关系、连续动作前后样本、样式/CSSOM、资源字节归档 | fixture 与 B 站首页两种桌面视口已采集；跨域 CSSOM/iframe 有明确缺口，未集成发行 CLI |
| 多模态识别      | identify-boundaries、component-boundary-pipeline：API 边界候选、DOM映射、裁图、mock                                         | 实验；真实 API 未验；pipeline 映射有脚本兼容阻断        |
| 提取交接/骨架   | component_package、placeholder-skeleton-generator：manifest、tokens、文字/截图、Vue骨架                                     | 有实现，依赖旧字段；骨架非页面完成                      |
| 配对审计        | audit/capture、compare：多视口；hover/focus/click/press/scroll/wait；节点/可见性/样式/href、原始误差、祖先诊断、已有CDP标签 | 已验证；仅配置范围，不自动遍历全站                      |
| CSS来源         | audit/css-sources：匹配/内联/继承/伪元素、条件与可用位置                                                                    | 已验证；缺位置标 UNAVAILABLE，无 sourcemap/最终层叠解释 |
| 原生缩放        | audit/native-zoom：独立Xvfb/profile、快捷键、菜单帧、DPR/视口/物理画布、复位                                                | 13档25%—200%已验；限Linux/X11，不导入账号               |
| 像素诊断        | scripts/python/pixel-diff：图片/目录、颜色网格、热图、拒绝错配与漏图                                                        | 4项Python测试过；非结构/业务验收                        |
| 视觉与直觉      | visual-review、visual_board：并排、叠图、编号、共同区域1:1裁图、审阅记录                                                    | 4项Python测试过；必须实际识图，不自动给视觉PASS         |
| Skill 分发      | 根 SKILL.md 为规范工作流；旧 wrappers/sync-* 明确退役                                                                       | 平台同步不在运行路径；新安装目录发现与执行仍待验       |
| 多页面与候选实现 | SKILL.md、references/multi-page-build.md、scripts/plan/validate.mjs：路由/文件归属、依赖波次、同证据隔离候选                   | 规划器测试通过；候选实际构建、浏览器比选和整站集成未验 |

## 已确认的不自洽处

1. **历史 Python/Node 执行错配。** 旧 extractor.py 将 Node CLI 包成浏览器函数执行；实测12个 .js 在该包装下失败。旧聚合入口已退役，C40 由 Node 页面提取器承接其有限的 DOM/样式/多视口/会话范围。pipeline 的 map-dom 和 linked-pages-recorder 浏览器路径仍需逐项核验；HTML离线读链接是另一条路径。旧入口写出的空字段不能算成功。
2. **包装与CLI不一致。** 本轮前复现的 validate、serve、codegen 参数错配已修正，包装使用直接参数传递；现有测试验证帮助/命令路由，不等价于所有包装器完成真实页面工作流。
3. **两个pixel-diff。** scripts/pixel-diff.py与scripts/python/pixel-diff.py指标、目录参数、退出语义不同；前者错尺寸分支缩放图片。当前推荐后者，旧pipeline仍引用前者未迁移。
4. **历史规则冲突。** 固定1440×900、CSS zoom/deviceScaleFactor等同原生缩放、JSON字节数判真、逐字复制每条CSS，无法支持响应式推导。Vue指南已重写；旧通过只对当时样本有效。
5. **package scripts仍有断入口。** browsers:check及其 Playwright/Puppeteer 检查脚本现已存在；test:e2e 配置/测试、test:e2e:build、test:e2e:regression 对应文件仍缺失，test:e2e:all 会间接失败。
6. **中间契约未统一。** 旧rect.w/h、DOM树/数组、placeholder注入，与audit样本/报告不互通。generate-source.mjs读取固定01-dom/02-css/03-interactive文件并含翻译站规则，非任意audit JSON的通用生成器。
7. **分发未闭环。** sync-skills根只回退一层并寻找不存在的.claude源；sync-agent-rules回退至scripts/找AGENTS.md。agents/openai.yaml用历史name/description结构。未完成新目录安装→发现→运行验证。

这些记录说明已复现的问题和适用边界；相应工具代码仍需单独修复与验证。

后续根因追踪见 [pipeline-closure.md](pipeline-closure.md)：已定位4e9aa9e迁移未同步Python调用方；同一浏览器历史/当前对照复现，并发现字段、CDP字号解码、空JSON假通过等后续断点。受控页面修正链12组复验通过；Vue生成链实跑停在草稿缺少build脚本，不能计为完整生成验收。

## 完整建设规划

按闭环维护，不继续堆脚本；无人值守全网克隆、业务后端生成、生产部署不属于当前规划。

| 阶段          | 工作与完成标准                                                                                                           | 当前状态                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------- |
| P0 可用入口   | 明确Node主入口；修复真实调用方断链；迁移同名pixel-diff；保留命令临时目录实际smoke、退出可靠                   | C40 Node替代入口和 wrapper 路由已验；真实工作流仍待做 |
| P1 证据与交接 | 版本化页面/状态/节点/资源/来源契约；旧格式显式转换；route/source与页面清单；问题队列关联图片、节点、误差、规则、复测命令 | audit子链已有格式，全工具统一待做 |
| P1 安装与自检 | 根SKILL唯一源；修元数据/同步；浏览器、Python、可选X11/API依赖检查；新目录演练并保留调用方环境                            | 待做                              |
| P2 视觉诊断   | 区域像素差、文字基线/换行、字体/图片健康、动态遮罩、源码映射与层叠解释；状态不一致先报错                                 | 几何/来源/审阅板已有，新增项待做  |
| P2 覆盖总览   | 多页路由与默认/浮层/滚动/登录覆盖；约定动作；断点与独立验证点；素材差异分类                                              | 路由计划工具已有；跨页实现和浏览器覆盖待真实任务验收 |
| P3 生成闭环   | 快照/提取→框架工程→构建→路由/交互→实际看图，小型合法样本端到端；mock不代替结果                                           | 单测已过，完整链路待做            |
| P3 回归维护   | 固定录制样本、少量授权真页面、独立样本验证规则、已知差异/恢复点；弱模型仅凭问题队列完成一次实际修复                      | 受控回归已有，综合/弱模型演练待做 |

每项交付包含入口、输入/输出、退出语义、依赖、已测案例与未测范围，未满足时保持实验状态。几何、视觉、交互、业务、构建分别报告。

## 本次实际检查

- 上批审计11项Node+8项Python通过，菜单26个读数实际识图确认。
- 本次默认CLI与inspect帮助正常，实际子命令为inspect/query/validate/clean。
- parser/query：5文件145项；codegen：7文件102项，均通过。
- pnpm exec turbo run build --force：7包实际构建通过，0缓存命中。
- SKILL与references本地Markdown链接未发现缺失；失效package命令另记。
- 未运行全仓集成、真实视觉API、账号操作、全站审计；未修改业务应用或启动业务服务。

日志在本机桌面webclone-skill/验收续补-2026-12-05/的capability-*.log及capability-js-wrapper.json。当前仓库检查不代表所有历史站点通过或失效。
