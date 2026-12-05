# 重构前能力平铺清单

盘点日期：2026-12-05。基线 tag：`pre-restructure-2026-12-05`；提交：`539e2f7`。这里只盘点现有能力，不把历史实现自动选为新架构。用户排除的技术路线不进入本清单与新设计候选；基线 tag 保留历史。

状态含义：**局部已验**是既有记录中明确范围的实际验证；**有实现**是源码存在，未完成相应完整验收；**阻断**是已定位或复现调用/产物问题；**历史实验**是站点专用或未通用化；**文档**是模型执行指导，不是自动化保证。测试文件的存在不代表本次运行过。

下表按独立能力平铺。一个能力可以有多个载体；同一脚本也可以承担多项能力。所有基线文件另见[逐文件索引](capability-files.md)，包含测试、配置、模板和静态实例，避免只看脚本名称漏项。[上游核对与语言选择](upstream-review-2026-12-05.md)单独记录当前外部证据与建议。

| 编号 | 能力 | 载体 / 入口 | 输入 → 输出 | 状态与边界 |
| --- | --- | --- | --- | --- |
| C01 | 识别新克隆或已有前端修正任务 | SKILL.md | 用户请求 → 工作路径、完成范围 | 文档；没有通用自动调度器 |
| C02 | 确定真实参考与页面状态 | SKILL.md、measurement-workflow.md | URL、登录/数据/浮层状态 → 可比参考 | 文档；错误页不能作基准 |
| C03 | 页面与组件视觉侦察 | INSPECTION_GUIDE.md | 浏览器观察 → 布局、字体、组件、技术线索 | 文档；不代替看图 |
| C04 | 路由、文件归属和内容范围规划 | SKILL.md、lessons.md、build-vue.md | 页面清单 → 本地路由与源码归属 | 文档；全站覆盖需任务明确列出 |
| C05 | 组件最小规格和布局假设 | measurement-workflow.md、build-vue.md | 截图、测量、状态 → 组件约束与独立验证点 | 文档；不是复制每一个绝对坐标 |
| C06 | 响应式规则推导 | measurement-workflow.md | 多宽高样本 → 容器、断点、比例、包裹规则 | 文档；单视口不能推得完整响应式 |
| C07 | 接入已有应用的组件、数据、素材 | build-vue.md | 目标工程与参考证据 → 工程内实现 | 文档；不生成业务后端 |
| C08 | 失败教训与经验复用 | lessons.md、toolkit-review.md | 历史现象 → 可参考的规则与边界 | 文档；站点经验不自动升级成通则 |
| C09 | 历史调用链诊断 | pipeline-closure.md、capability-map.md | Git、源码、复现证据 → 断点与验收范围 | 文档；调查不等于修复 |
| C10 | HTTP 获取页面与资源 | core/fetcher、HttpFetcherAdapter | URL、请求选项 → HTML、资源、获取日志 | 有实现；会话/动态渲染依赖适配器 |
| C11 | Playwright 页面适配 | adapter-playwright | Page/Context 或启动参数 → 渲染 HTML、认证上下文与获取能力 | 有实现；完整站点适配未本轮验收 |
| C12 | Puppeteer 页面适配 | adapter-puppeteer | Page/浏览器选项 → 渲染与获取能力 | 有实现；本轮未完整验收 |
| C13 | SPA 与 hydration 就绪检测 | adapter-common/spa-detector | 页面与等待选项 → 就绪检测结果 | 有实现；启发式不是所有页面就绪保证 |
| C14 | 页面资源发现与 URL 解析 | core/parser、discovery/recursive-scanner | HTML/CSS/可选 JS/JSON → 资源引用图 | 有实现；递归深度和开关可控 |
| C15 | 资源类型过滤和预算 | resource-filter、memory-budget、worker/pool | 预设、扩展名、大小、并发、内存预算 → 下载/解析策略 | 有实现；不证明素材保真 |
| C16 | 超时、重试与混合下载 | core/fetcher、assembler、schema | URL、预算、hybrid 域名 → 获取结果和问题记录 | 有实现；浏览器与 HTTP 认证须正确传递 |
| C17 | 单文件快照输出 | core/output/single-file | HTML 与资源 → 内联 HTML | 有实现；动态业务不随打包自动恢复 |
| C18 | 目录快照与资源路径改写 | core/output/bundle | 页面和资源 → bundle、引用改写 | 有实现；渲染保真需逐例验 |
| C19 | 框架识别与快照后处理 | core/framework | 页面特征 → 框架类型、探针与路径策略 | 有实现；含 Vue/React/Nuxt/Next/Angular/Astro/SvelteKit/VitePress 等策略 |
| C20 | 本地快照服务与可选请求代理 | core/server、CLI --serve/--run | 快照目录与选项 → Node 服务文件或服务进程 | 有实现；代理成功不代表本地业务已实现 |
| C21 | 资源校验、清理与可选重下载 | asset-validator、CLI validate/clean | 快照目录 → 完整性报告、清理结果 | 有实现；修改操作应按任务调用 |
| C22 | 配置合并与参数规范化 | core/config、cli/config | 配置文件、环境、CLI → 生效选项与校验 | 有实现；不等于整个流程的 schema |
| C23 | 问题、日志与机器输出 | output/issues、output/emit | 运行结果 → issue/log 文件、JSON/文本摘要 | 有实现；需核对失败退出语义 |
| C24 | 页面结构纲要、文本定位与计数 | inspect、query/html-query | HTML/URL、关键词或选择器 → 纲要/命中/数量 | 局部已验；静态查询不代表全状态 DOM |
| C25 | Markdown 页面视图 | inspect、query/html-query | 页面结构 → Markdown | 局部已验；不含完整交互 |
| C26 | CSS 查询、属性、行与表格提取 | query、query-engine | 选择器/行规则 → 文本、属性、表格与统计 | 局部已验；解析/query 既有 145 项范围 |
| C27 | 表达式筛选与输出格式 | query/expr、query/index | 行、where、字段 → 筛选与 JSON/TSV/文本 | 局部已验；不是任意脚本执行 |
| C28 | 独立 DOM 结构提取 | js/extract-structure-v2.js | URL、深度 → 根 DOM 树与矩形 | 有实现；不再是旧聚合器需要的富对象 |
| C29 | CSSOM 规则提取 | js/extract-cssom.js | URL → stylesheets/rules/properties | 有实现；跨域规则和消费者字段需核对 |
| C30 | 懒加载触发 | js/extract-lazy-load.js | URL、滚动步数 → 本次会话的加载结果 | 有实现；其他脚本另开浏览器不继承结果 |
| C31 | 链接清单与 SPA 分类 | js/extract-links.js、linked-pages-recorder.py | 页面/保存 HTML/JSON → 链接清单 | Node/离线路径有实现；Python 浏览器路径阻断 |
| C32 | Shadow DOM 观察 | js/extract-shadow.js | URL → 可访问 shadow root 清单 | 有实现；封闭 shadow root 不在保证内 |
| C33 | 页面截图 | js/extract-page-screenshot.js | URL → PNG | 有实现；独立启动、默认视口须检查 |
| C34 | 组件截图裁剪坐标 | js/extract-component-screenshot.js | URL → 候选裁剪坐标 JSON | 有实现；脚本名不代表已输出组件图片 |
| C35 | 可交互元素候选清单 | js/extract-states-inventory.js | URL → 按钮/链接/输入等数组 | 有实现；候选存在不代表行为已执行 |
| C36 | 按钮语义与视觉候选融合 | js/extract-visual-v2.js | DOM 与外观特征 → 候选按钮数组 | 有实现；不是完整视觉设计清单 |
| C37 | 旧状态采集入口 | js/extract-states-capture.js | 调用 → 退出码 2 与替代入口提示 | 已退役；不产生有效 hover 证据 |
| C38 | DOM 包含关系映射 | js/map-dom.js | URL → DOM/矩形包含关系 | 有实现；不是旧视觉边界映射接口 |
| C39 | 提取结果基础校验 | js/validate-extraction.js | JSON → 错误/警告/统计 | 阻断：空对象可假通过，不能作为门禁 |
| C40 | Python 聚合、多视口与会话提取 | extractor.py | URL、提取选项 → 聚合 JSON、截图/CDP | 阻断：把 Node CLI 注入浏览器，后续字段也断裂 |
| C41 | CDP 亚像素布局、文本行与绘制顺序 | cdp_snapshot.py | 现有 Page → 解码布局、样式、文本框 | 有实现；交接消费者字号槽解码有已知错误 |
| C42 | 网络资源落盘与清单 | resource_harvester.py | 现有 Page 的响应 → 图片/字体/样式等与 manifest | 有实现；当前完整链未验 |
| C43 | 多模态截图边界识别 | identify-boundaries.py | 截图、API/provider 或 mock → 标签/边框/类型 | 实验；真实 API 未验，mock 非识图验收 |
| C44 | 视觉边界到 DOM 与裁图流水线 | component-boundary-pipeline.py | URL/边界 → 映射和裁剪 | 阻断：旧 map-dom 接口及 pixel_diff 导入问题 |
| C45 | 多模态交接包与设计 token 汇总 | component_package.py | 旧 extraction → manifest、文本框、tokens、CSS、截图引用 | 阻断：字段错配、字号解码、缺文件问题 |
| C46 | Vue 占位骨架与测试模板 | placeholder-skeleton-generator.py | components JSON → 空盒子骨架与测试文件 | 历史实验；可能零组件，恒真测试不证明功能 |
| C47 | DOM/CSS/JS 静态解析 | core/transform 的 analyzer/correlator | HTML/CSS/JS → ComponentSpec、组件关系 | 有实现；不是浏览器审计报告消费者 |
| C48 | 状态、事件、方法与迁移提示分析 | js-analyzer、component-analyzer | 静态代码和 DOM → 逻辑草稿、低置信度提示 | 有实现；不保证恢复原业务逻辑 |
| C49 | 框架组件代码生成 | codegen 各 generator | ComponentSpec → Vue/React/Angular/Svelte/jQuery 草稿 | 局部已验；既有 102 项单测不等于新应用验收 |
| C50 | 公共 API/工具/常量提取 | SharedLogicExtractor | 多组件规格 → shared 草稿 | 有实现；接口真实可用性另验 |
| C51 | 应用入口和构建配置草稿生成 | ConfigGenerator、writeApplicationDrafts | 组件与框架选项 → App/main/config/包文件 | 阻断：受控 Vue 草稿缺 build 脚本/依赖，组件接入不完整 |
| C52 | 本地快照转换 | convertLocalSnapshot、CLI --convert-local | 本地 bundle → 组件、样式、草稿 | 有实现；转换返回不代表工程可构建 |
| C53 | 翻译站静态源码生成 | js/generate-source.mjs | 固定 01/02/03 数据文件 → HTML/CSS/JS | 历史实验；区域与规则带站点假设 |
| C54 | 同状态配对采样 | audit/capture.mjs | reference/clone spec → 样本、截图、report | 局部已验；仅配置覆盖范围 |
| C55 | 真实 hover/focus/click/press 动作 | audit/capture.mjs states.steps | 状态配方 → 执行动作与状态样本 | 局部已验；未配置行为不自动遍历 |
| C56 | 滚动、等待和显隐断言 | audit/capture.mjs | scroll/wait、visible → 状态检查 | 局部已验；脚本滚动不覆盖所有真实滚轮行为 |
| C57 | 现有 CDP 标签页观察 | audit/capture.mjs | CDP 地址、标签匹配 → 已有页面采样 | 局部已验；需显式控制是否操作该页面 |
| C58 | 几何、样式、href 和环境比较 | audit/compare.mjs | 两侧样本、tolerance → 原始误差与检查结果 | 局部已验；不自动评价视觉或业务 |
| C59 | 共同祖先与相对误差诊断 | audit/compare.mjs relativeTo | 节点/祖先矩形 → 原始与相对误差分列 | 局部已验；不能用相对误差掩盖整体漂移 |
| C60 | CSS 规则来源候选 | audit/css-sources.mjs | Page、语义节点 → 匹配/内联/继承/伪元素规则 | 局部已验；无 sourcemap 和完整层叠赢家解释 |
| C61 | 原生浏览器缩放驱动 | audit/native-zoom.mjs | spec、缩放档位 → X11 Chrome、菜单/视口/DPR 证据 | 局部已验：25%—200% 13 档；依赖 Linux/X11 |
| C62 | 图片与目录像素差异、热图 | python/pixel-diff.py | 成对图片/目录 → 百分比、色块诊断、热图、失败退出 | 局部已验；错尺寸/漏图不静默缩放通过 |
| C63 | 旧像素比较实现 | scripts/pixel-diff.py | 两图片 → 旧指标与热图 | 历史入口；与推荐实现不同，仍有旧调用方 |
| C64 | 并排、叠图、编号、共同区域 1:1 裁图 | audit/visual_board.py | audit report 与截图 → HTML 审阅板、图片、记录模板 | 局部已验；初始保持未审阅 |
| C65 | 整体、局部与直觉视觉审阅 | visual-review.md | 实际图片 → 观察、假设、修正与视觉结论 | 文档；模型必须真的看图 |
| C66 | 通用交互探测 | python/test-interactions.py | URL → 点击/输入等探测结果 | 有实现；启发式，不能证明承诺行为或业务正确 |
| C67 | 渲染 DOM/单块抓取与结构指纹 | progressive-rewrite/scripts/grab-dom.js、trigger-extract.js | URL/类名 → HTML、fingerprint | 历史实验；路径、视口、触发词带站点假设 |
| C68 | 区块定位与 DOM 深度骨架 | progressive-rewrite/scripts/locate.js、sketch-divs.js | 页面/锚点 → 边界、浅层树/草图 | 历史实验；观察工具不直接确定组件架构 |
| C69 | 可见矩形聚类和区域线框图 | progressive-rewrite/scripts/region-map.js | 可见矩形 → 包含区域树、JSON/SVG | 历史实验；视觉包含关系不等于 DOM/业务边界 |
| C70 | 类名映射配置生成与 DOM 改名 | progressive-rewrite/scripts/nav-map-gen.py、dom-map.js | 原 DOM/规则/map → 新类名片段 | 历史实验；保留原结构，不能称为架构重建 |
| C71 | 原 CSS 抽取与类名映射 | progressive-rewrite/scripts/css-extract.py、css-map.js | CSS/map → 规则片段 | 历史实验；截断与媒体上下文/层叠丢失风险 |
| C72 | HTML 区块字符串替换 | progressive-rewrite/scripts/apply.js | 原 HTML、片段/样式/脚本 → 备份与替换结果 | 历史实验；没有通用 DOM/运行时所有权保证 |
| C73 | CSS zoom 多档试验 | progressive-rewrite/scripts/multi-zoom-test.js | 两 URL → CSS zoom 下矩形对比 | 历史实验；不能代替原生浏览器缩放 |
| C74 | 导航、下拉和 mega 菜单示例 | progressive-rewrite/blocks/nav | 固定 HTML/CSS/JS → 导航交互实例 | 历史实验；行为说明有互相矛盾记录 |
| C75 | 语言选择、检索与互换示例 | blocks/langbar、explore/demo | 固定语言数据 → 面板、检索、选择/交换 | 历史实验；不是通用组件库 |
| C76 | Tab、功能按钮、模型选择示例 | blocks/tabs、actionbar、model-selector | 固定数据/点击 → 局部状态和 hash | 历史实验；部分路由/业务尚未接入 |
| C77 | 编辑输入、文件选择和占位显隐示例 | blocks/input-area | 输入与文件选择 → 文本/文件名展示 | 历史实验；未实现上传业务 |
| C78 | 划译浮层与右侧工具栏示例 | blocks/result-area、right-panel、right-tabs、float-fab | 选择/点击 → 固定面板状态 | 历史实验；不是完整翻译服务 |
| C79 | 广告卡、原始 DOM 和区域产物 | blocks/side-ads、components、explore | 固定样本 → 静态参考与映射配置 | 历史资产；无独立通用运行能力 |
| C80 | Next.js 基础模板 | templates/nextjs-clone | 模板文件 → 页面/布局/样式/utils/package 起点 | 有文件；未按最新上游同步或独立验收 |
| C81 | CLI 包装 | wrappers/snapshot/inspect/query/codegen/serve/validate | 参数 → pnpm CLI 调用 | 部分阻断；路径、参数和真实子命令不一致 |
| C82 | 平台规则与 Skill 同步 | wrappers/sync-*、agents/openai.yaml | 历史单一源 → 平台入口 | 阻断；源路径缺失、元数据旧格式；上游已改路线 |
| C83 | Python 环境初始化 | setup.sh、requirements.txt | pip/Playwright → Python 环境 | 有实现；不是当前全仓统一安装器，未本次执行 |
| C84 | 工具自测、类型检查与打包 | package scripts、Vitest/Node/Python 测试、tsconfig/turbo | 源码与 fixture → 工具本身的检查 | 已有局部记录；不是全功能通过，含缺失入口 |
| C85 | 基线版本与历史变迁追溯 | Git tag、CHANGELOG、README | 提交历史 → 可回看基线和来源 | 基线已创建；旧 README 流程不能自动当新设计 |

## 尚不存在或尚未闭环的能力

以下是差距，不计入“现有可用能力”：全工具统一 schema；持有同一浏览器会话的总编排；自动完整路由/状态覆盖；自动布局规则推断；自动无误生成可运行工程；完整 CSS 层叠赢家与源码映射；通用动画/真实滚轮/触摸取证；素材字体健康诊断；全链安装自检；弱模型独立完成修复的验证。现有局部脚本可以辅助，不能因此声称已经具备这些完整能力。

下一步应基于这份清单逐项决定保留、合并、改写或退出，再确定契约与入口；本清单不预设必须保留渐进式快照替换，也不预设每个历史脚本都值得迁移。
