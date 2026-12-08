# Capability inventory

Generated from `contracts/capability-catalog.json`. Baseline assessments are historical source notes; current verification lives in `contracts/verification-results-2026-12-06.json` and does not imply untested capabilities passed.

| ID | Capability | Source | Carrier / reference | Input | Output | Baseline assessment |
| --- | --- | --- | --- | --- | --- | --- |
| C01 | 识别新克隆或已有前端修正任务 | local | SKILL.md | 用户请求 | 工作路径、完成范围 | 文档；没有通用自动调度器 |
| C02 | 确定真实参考与页面状态 | local | SKILL.md, measurement-workflow.md | URL、登录/数据/浮层状态 | 可比参考 | 文档；错误页不能作基准 |
| C03 | 页面与组件视觉侦察 | local | INSPECTION_GUIDE.md | 浏览器观察 | 布局、字体、组件、技术线索 | 文档；不代替看图 |
| C04 | 路由、文件归属和内容范围规划 | local | SKILL.md, lessons.md, build-vue.md | 页面清单 | 本地路由与源码归属 | 文档；全站覆盖需任务明确列出 |
| C05 | 组件最小规格和布局假设 | local | measurement-workflow.md, build-vue.md | 截图、测量、状态 | 组件约束与独立验证点 | 文档；不是复制每一个绝对坐标 |
| C06 | 响应式规则推导 | local | measurement-workflow.md | 多宽高样本 | 容器、断点、比例、包裹规则 | 文档；单视口不能推得完整响应式 |
| C07 | 接入已有应用的组件、数据、素材 | local | build-vue.md | 目标工程与参考证据 | 工程内实现 | 文档；不生成业务后端 |
| C08 | 失败教训与经验复用 | local | lessons.md, toolkit-review.md | 历史现象 | 可参考的规则与边界 | 文档；站点经验不自动升级成通则 |
| C09 | 历史调用链诊断 | local | pipeline-closure.md, capability-map.md | Git、源码、复现证据 | 断点与验收范围 | 文档；调查不等于修复 |
| C10 | HTTP 获取页面与资源 | local | core/fetcher, HttpFetcherAdapter | URL、请求选项 | HTML、资源、获取日志 | 有实现；会话/动态渲染依赖适配器 |
| C11 | Playwright 页面适配 | local | adapter-playwright | Page/Context 或启动参数 | 渲染 HTML、认证上下文与获取能力 | 有实现；完整站点适配未本轮验收 |
| C12 | Puppeteer 页面适配 | local | adapter-puppeteer | Page/浏览器选项 | 渲染与获取能力 | 有实现；本轮未完整验收 |
| C13 | SPA 与 hydration 就绪检测 | local | adapter-common/spa-detector | 页面与等待选项 | 就绪检测结果 | 有实现；启发式不是所有页面就绪保证 |
| C14 | 页面资源发现与 URL 解析 | local | core/parser, discovery/recursive-scanner | HTML/CSS/可选 JS/JSON | 资源引用图 | 有实现；递归深度和开关可控 |
| C15 | 资源类型过滤和预算 | local | resource-filter, memory-budget, worker/pool | 预设、扩展名、大小、并发、内存预算 | 下载/解析策略 | 有实现；不证明素材保真 |
| C16 | 超时、重试与混合下载 | local | core/fetcher, assembler, schema | URL、预算、hybrid 域名 | 获取结果和问题记录 | 有实现；浏览器与 HTTP 认证须正确传递 |
| C17 | 单文件快照输出 | local | core/output/single-file | HTML 与资源 | 内联 HTML | 有实现；动态业务不随打包自动恢复 |
| C18 | 目录快照与资源路径改写 | local | core/output/bundle | 页面和资源 | bundle、引用改写 | 有实现；渲染保真需逐例验 |
| C19 | 框架识别与快照后处理 | local | core/framework | 页面特征 | 框架类型、探针与路径策略 | 有实现；含 Vue/React/Nuxt/Next/Angular/Astro/SvelteKit/VitePress 等策略 |
| C20 | 本地快照服务与可选请求代理 | local | core/server, CLI --serve/--run | 快照目录与选项 | Node 服务文件或服务进程 | 有实现；代理成功不代表本地业务已实现 |
| C21 | 资源校验、清理与可选重下载 | local | asset-validator, CLI validate/clean | 快照目录 | 完整性报告、清理结果 | 有实现；修改操作应按任务调用 |
| C22 | 配置合并与参数规范化 | local | core/config, cli/config | 配置文件、环境、CLI | 生效选项与校验 | 有实现；不等于整个流程的 schema |
| C23 | 问题、日志与机器输出 | local | output/issues, output/emit | 运行结果 | issue/log 文件、JSON/文本摘要 | 有实现；需核对失败退出语义 |
| C24 | 页面结构纲要、文本定位与计数 | local | inspect, query/html-query | HTML/URL、关键词或选择器 | 纲要/命中/数量 | 局部已验；静态查询不代表全状态 DOM |
| C25 | Markdown 页面视图 | local | inspect, query/html-query | 页面结构 | Markdown | 局部已验；不含完整交互 |
| C26 | CSS 查询、属性、行与表格提取 | local | query, query-engine | 选择器/行规则 | 文本、属性、表格与统计 | 局部已验；解析/query 既有 145 项范围 |
| C27 | 表达式筛选与输出格式 | local | query/expr, query/index | 行、where、字段 | 筛选与 JSON/TSV/文本 | 局部已验；不是任意脚本执行 |
| C28 | 独立 DOM 结构提取 | local | js/extract-structure-v2.js | URL、深度 | 根 DOM 树与矩形 | 有实现；不再是旧聚合器需要的富对象 |
| C29 | CSSOM 规则提取 | local | js/extract-cssom.js | URL | stylesheets/rules/properties | 有实现；跨域规则和消费者字段需核对 |
| C30 | 懒加载触发 | local | js/extract-lazy-load.js | URL、滚动步数 | 本次会话的加载结果 | 有实现；其他脚本另开浏览器不继承结果 |
| C31 | 链接清单与 SPA 分类 | local | js/extract-links.js | 页面/保存 HTML/JSON | 链接清单 | Node/离线路径有实现；Python 浏览器路径阻断 |
| C32 | Shadow DOM 观察 | local | js/extract-shadow.js | URL | 可访问 shadow root 清单 | 有实现；封闭 shadow root 不在保证内 |
| C33 | 页面截图 | local | js/extract-page-screenshot.js | URL | PNG | 有实现；独立启动、默认视口须检查 |
| C34 | 组件截图裁剪坐标 | local | js/extract-component-screenshot.js | URL | 候选裁剪坐标 JSON | 有实现；脚本名不代表已输出组件图片 |
| C35 | 可交互元素候选清单 | local | js/extract-states-inventory.js | URL | 按钮/链接/输入等数组 | 有实现；候选存在不代表行为已执行 |
| C36 | 按钮语义与视觉候选融合 | local | js/extract-visual-v2.js | DOM 与外观特征 | 候选按钮数组 | 有实现；不是完整视觉设计清单 |
| C37 | 旧状态采集入口 | local | js/extract-states-capture.js | 调用 | 退出码 2 与替代入口提示 | 已退役；不产生有效 hover 证据 |
| C38 | DOM 包含关系映射 | local | js/map-dom.js | URL | DOM/矩形包含关系 | 有实现；不是旧视觉边界映射接口 |
| C39 | 提取结果基础校验 | local | js/validate-extraction.js | JSON | 错误/警告/统计 | 阻断：空对象可假通过，不能作为门禁 |
| C40 | Node 页面、多视口与会话提取 | local | scripts/js/extract-page.mjs | URL 或已打开的 Playwright Page、视口列表、可选 storage state | 分视口 DOM/选定样式/矩形/截图与结构校验结果 | Node 替代入口已实现；旧 Python 聚合器已退役；高级采集功能尚未迁移 |
| C41 | CDP 亚像素布局、文本行与绘制顺序 | local | cdp_snapshot.py | 现有 Page | 解码布局、样式、文本框 | 有实现；交接消费者字号槽解码有已知错误 |
| C42 | 网络资源落盘与清单 | local | resource_harvester.py | 现有 Page 的响应 | 图片/字体/样式等与 manifest | 有实现；当前完整链未验 |
| C43 | 多模态截图边界识别 | local | identify-boundaries.py | 截图、API/provider 或 mock | 标签/边框/类型 | 实验；真实 API 未验，mock 非识图验收 |
| C44 | 视觉边界到 DOM 与裁图流水线 | local | component-boundary-pipeline.py | URL/边界 | 映射和裁剪 | 阻断：旧 map-dom 接口及 pixel_diff 导入问题 |
| C45 | 多模态交接包与设计 token 汇总 | local | component_package.py | 旧 extraction | manifest、文本框、tokens、CSS、截图引用 | 阻断：字段错配、字号解码、缺文件问题 |
| C46 | Vue 占位骨架与测试模板 | local | placeholder-skeleton-generator.py | components JSON | 空盒子骨架与测试文件 | 历史实验；可能零组件，恒真测试不证明功能 |
| C47 | DOM/CSS/JS 静态解析 | local | core/transform 的 analyzer/correlator | HTML/CSS/JS | ComponentSpec、组件关系 | 有实现；不是浏览器审计报告消费者 |
| C48 | 状态、事件、方法与迁移提示分析 | local | js-analyzer, component-analyzer | 静态代码和 DOM | 逻辑草稿、低置信度提示 | 有实现；不保证恢复原业务逻辑 |
| C49 | 框架组件代码生成 | local | codegen 各 generator | ComponentSpec | Vue/React/Angular/Svelte/jQuery 草稿 | 局部已验；既有 102 项单测不等于新应用验收 |
| C50 | 公共 API/工具/常量提取 | local | SharedLogicExtractor | 多组件规格 | shared 草稿 | 有实现；接口真实可用性另验 |
| C51 | 应用入口和构建配置草稿生成 | local | ConfigGenerator, writeApplicationDrafts | 组件与框架选项 | App/main/config/包文件 | 阻断：受控 Vue 草稿缺 build 脚本/依赖，组件接入不完整 |
| C52 | 本地快照转换 | local | convertLocalSnapshot, CLI --convert-local | 本地 bundle | 组件、样式、草稿 | 有实现；转换返回不代表工程可构建 |
| C53 | 翻译站静态源码生成 | local | js/generate-source.mjs | 固定 01/02/03 数据文件 | HTML/CSS/JS | 历史实验；区域与规则带站点假设 |
| C54 | 同状态配对采样 | local | audit/capture.mjs | reference/clone spec | 样本、截图、report | 局部已验；仅配置覆盖范围 |
| C55 | 真实 hover/focus/click/press 动作 | local | audit/capture.mjs states.steps | 状态配方 | 执行动作与状态样本 | 局部已验；未配置行为不自动遍历 |
| C56 | 滚动、等待和显隐断言 | local | audit/capture.mjs | scroll/wait、visible | 状态检查 | 局部已验；脚本滚动不覆盖所有真实滚轮行为 |
| C57 | 现有 CDP 标签页观察 | local | audit/capture.mjs | CDP 地址、标签匹配 | 已有页面采样 | 局部已验；需显式控制是否操作该页面 |
| C58 | 几何、样式、href 和环境比较 | local | audit/compare.mjs | 两侧样本、tolerance | 原始误差与检查结果 | 局部已验；不自动评价视觉或业务 |
| C59 | 共同祖先与相对误差诊断 | local | audit/compare.mjs relativeTo | 节点/祖先矩形 | 原始与相对误差分列 | 局部已验；不能用相对误差掩盖整体漂移 |
| C60 | CSS 规则来源候选 | local | audit/css-sources.mjs | Page、语义节点 | 匹配/内联/继承/伪元素规则 | 局部已验；无 sourcemap 和完整层叠赢家解释 |
| C61 | 原生浏览器缩放驱动 | local | audit/native-zoom.mjs | spec、缩放档位 | X11 Chrome、菜单/视口/DPR 证据 | 局部已验：25%—200% 13 档；依赖 Linux/X11 |
| C62 | 图片与目录像素差异、热图 | local | python/pixel-diff.py | 成对图片/目录 | 百分比、色块诊断、热图、失败退出 | 局部已验；错尺寸/漏图不静默缩放通过 |
| C63 | 旧像素比较实现 | local | scripts/pixel-diff.py | 两图片 | 旧指标与热图 | 历史入口；与推荐实现不同，仍有旧调用方 |
| C64 | 并排、叠图、编号、共同区域 1:1 裁图 | local | audit/visual_board.py | audit report 与截图 | HTML 审阅板、图片、记录模板 | 局部已验；初始保持未审阅 |
| C65 | 整体、局部与直觉视觉审阅 | local | visual-review.md | 实际图片 | 观察、假设、修正与视觉结论 | 文档；模型必须真的看图 |
| C66 | 通用交互探测 | local | python/test-interactions.py | URL | 点击/输入等探测结果 | 有实现；启发式，不能证明承诺行为或业务正确 |
| C67 | Next.js 基础模板 | local | templates/nextjs-clone | 模板文件 | 页面/布局/样式/utils/package 起点 | 有文件；未按最新上游同步或独立验收 |
| C68 | CLI 包装 | local | wrappers/snapshot/inspect/query/codegen/serve/validate | 参数 | pnpm CLI 调用 | 部分阻断；路径、参数和真实子命令不一致 |
| C69 | 平台规则与 Skill 同步 | local | wrappers/sync-*, agents/openai.yaml | 历史单一源 | 平台入口 | 阻断；源路径缺失、元数据旧格式；上游已改路线 |
| C70 | Python 环境初始化 | local | setup.sh, requirements.txt | pip/Playwright | Python 环境 | 有实现；不是当前全仓统一安装器，未本次执行 |
| C71 | 工具自测、类型检查与打包 | local | package scripts, Vitest/Node/Python 测试, tsconfig/turbo | 源码与 fixture | 工具本身的检查 | 已有局部记录；不是全功能通过，含缺失入口 |
| C72 | 基线版本与历史变迁追溯 | local | Git tag, CHANGELOG, README | 提交历史 | 可回看基线和来源 | 基线已创建；旧 README 流程不能自动当新设计 |
| C73 | 多页面规划与候选实现比选 | local | SKILL.md, references/multi-page-build.md, scripts/plan/validate.mjs | 参考 URL、规范路由、页面状态、源码归属和候选实现 | 可验证的构建波次与隔离候选工作区 | 规划器与方法已实现；候选生成和浏览器比选待真实任务验收 |
| C74 | 第一手界面材料与操作前后状态采集 | local | scripts/materials/capture.mjs, references/materials.md, scripts/materials/bilibili-home.example.json | HTTP(S) 参考页、逻辑区域与 CSS 定位、顺序操作及可选可见性预期 | DOM 树、计算样式/CSSOM、资源字节、截图、实体观察与状态转移资料包 | 系统浏览器 fixture 与 B 站首页两种视口已采集；跨域 CSSOM、iframe 与发布 CLI 集成仍有限制 |
| C75 | 资料包引用/内容校验与离线证据查阅 | local | scripts/materials/bundle.mjs, scripts/materials/validate.mjs, scripts/materials/review.mjs, references/materials.md | schemaVersion 1 资料目录；无需访问原站 | 只读 JSON 校验报告；按状态/区域/操作查看的本地 review.html | 独立资料和采集器输出已校验；file:// 查阅支持搬移与源码文字隔离；文件完整性不升级采集状态，尚未纳入发布 CLI |
| C76 | 单侧截图区域切片与独立交接 | local | scripts/materials/regions.mjs, scripts/materials/regions.example.json, references/region-slicing.md | 已保存的原始 PNG 与视觉模型或人提供的区域清单；无需目标页面 | 编号整图、原尺寸裁图、上下文裁图、坐标/关系索引与每区域交接 JSON | 已实现；本轮按用户要求未执行运行验证，视觉及 DOM 映射未验证 |
| C77 | 区域视觉解读契约与实现简报导出 | local | scripts/materials/interpretation.mjs, contracts/region-interpretation.schema.json, references/region-interpretation.md | 带文件版本锚点的切片交接；外部模型或人填写的观察/测量/假设/问题 | 结构化解读草稿；按类型分组、保留证据版本与缺口的实现简报 JSON/Markdown | 已实现；本轮按用户要求未运行验证，结构与哈希检查不证明视觉判断或测量解释正确 |
| C78 | 显式区域 DOM/样式/资源子集与可搬动原材料包 | local | scripts/materials/subset.mjs, scripts/materials/regional-input.mjs, contracts/region-dom-binding.schema.json, references/region-subset.md | 同一 capture 的资料包和切片交接；固定文件版本后显式选择实体/节点根 | 所选子树、祖先上下文、计算样式、文档 CSS/字体、归档资源变体、图片及本地 handoff | 已实现；按用户要求未运行验证。绑定不等于视觉定位确认，资源关联不等于依赖闭包 |
| C79 | 跨状态区域材料、原操作与声明实体字段变化交接 | local | scripts/materials/states.mjs, contracts/region-state-plan.schema.json, references/region-states.md | 同一 v1 资料包、带文件版本锚点的状态计划、可选同帧区域子包及声明实体 ID | 多帧原图/结构/观察、独立区域子包、原直接与边界操作、实体字段差异和静态前后图查阅页 | 已实现；按用户要求未运行验证。材料绑定、可见性观察、字段变化与视觉/交互/因果结论分开 |
| C80 | 跨状态解读契约、审图范围与交互说明导出 | local | scripts/materials/state-interpretation.mjs, contracts/region-state-interpretation.schema.json, references/region-state-interpretation.md | 跨状态区域材料包；解读者按帧、原操作和固定证据填写的观察、记录事实、假设与问题 | 带版本锚点的解读草稿；保留原动作、逐帧审图覆盖和缺口的交互说明 JSON/Markdown | 已实现；按用户要求未运行验证。审图与事实均为外部声明，字段和文件检查不证明语义、因果或目标交互通过 |
| C81 | 目标状态验收记录、显式双侧映射与未完成项交接 | local | scripts/materials/state-verification.mjs, contracts/region-state-verification.schema.json, references/region-state-verification.md | 带锚点的参考交互说明、目标多帧材料、显式帧/操作映射与外部验收结果 | 默认 NOT_RUN 的记录草稿；分类验收报告、双侧证据和未完成项清单 | 已实现；按用户要求未运行验证。工具检查文件、引用和声明约束，不重跑浏览器或自动裁决外部结论 |
| C82 | 材料工具简单入口与零必装依赖的精简目录分发 | local | clone.mjs, scripts/toolkit/commands.mjs, scripts/toolkit/export.mjs, references/lightweight-toolkit.md | 原材料工具参数；导出时提供仓库外的新目录 | 原工具结果与退出码；仅含材料脚本、契约、示例和使用说明的可复制目录 | 已实现；按用户要求未运行验证。离线工具仅用 Node，采集/切图依赖按需安装；不含完整 skill、快照引擎或生成器 |
| U01 | 单包发行与统一 CLI | upstream | kkkqkx123/web-clone@74c01e2 | monorepo packages/apps | 单一 npm 包与 web-clone 命令 | partial |
| U02 | 全局、项目、CLI 配置优先级 | upstream | kkkqkx123/web-clone@74c01e2 | 用户配置 + web-clone.config.json + CLI | 规范化选项 | partial |
| U03 | 代理环境与显式代理适配 | upstream | kkkqkx123/web-clone@74c01e2 | HTTP_PROXY/HTTPS_PROXY 或 adapter.proxy | 浏览器/HTTP 请求 | partial |
| U04 | 严格状态码与 HTML 体积统计 | upstream | kkkqkx123/web-clone@74c01e2 | 快照响应 | 2xx 门禁、htmlBytes 与资源统计 | missing |
| U05 | 浏览器环境检测与安装门禁 | upstream | kkkqkx123/web-clone@74c01e2 | Playwright/Puppeteer 环境 | 可执行性报告 | missing |
| U06 | 浏览器级 hydration 就绪流程 | upstream | kkkqkx123/web-clone@74c01e2 | Page + 就绪规则 | hydrated 页面快照 | partial |
| U07 | 绝对资源路径与 URL 规范化 | upstream | kkkqkx123/web-clone@74c01e2 | HTML/CSS/JS 引用 | 可服务的本地路径 | partial |
| U08 | 可部署快照服务生成 | upstream | kkkqkx123/web-clone@74c01e2 | 快照目录 + 端口/代理选项 | server.js、package.json、启动脚本 | partial |
| U09 | 多 URL 隔离输出 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 多个目标 URL | 独立路由、研究、组件、素材和下载器空间 | missing |
| U10 | 多源、查询串与 fragment 路由命名空间 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | origin/path/query/fragment | 冲突安全的输出命名 | missing |
| U11 | 保留既有页面并隔离新增路由 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 已有工程 + 新目标 | 增量页面与资源 | missing |
| U12 | 单一 canonical Skill 与薄平台桥接 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 一份工作流 | Codex/Claude/Cursor 等入口 | partial |
| U13 | 研究包：page brief、asset map、inspection evidence | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 目标页面 | 可追溯研究资料 | partial |
| U14 | 先完整实现再配对修复 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 观察样本 + 页面目标 | 首轮实现 → 配对修正 | missing |
| U15 | 状态化共享组件契约 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 多状态观察 | 组件 props、状态和行为范围 | partial |
| U16 | 真实 wheel、touch、keyboard、pointer 输入 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 真实输入 | 可验证交互状态 | partial |
| U17 | 字体、currentSrc、SVG defs、视频素材健康 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 资源引用与响应 | 可用素材清单和异常 | missing |
| U18 | 动画、sticky、scroll reveal 与 pin 状态取证 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 滚动/时间/状态 | 动画行为样本 | missing |
| U19 | 完整共享基础与真实源文件优先 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 字体、路由、素材、共享组件 | 一致的应用基础 | partial |
| U20 | 路由实际验证与多页面覆盖 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | 页面清单 | 可访问路由与覆盖报告 | missing |
| U21 | 模板工程 check 门禁与容器健康检查 | upstream | JCodesMore/ai-website-cloner-template@14085f8 | lint + typecheck + build + container | 工程门禁 | partial |
| U22 | 本地快照转换为可编辑工程 | upstream | kkkqkx123/web-clone@74c01e2 | 现有 bundle | 组件、样式、框架草稿 | partial |
| M01 | canonical route 与旧路由 alias 守卫 | mybilibili | 桌面/mybilibili/文档/mybilibili-本机路由与B站路由对比.md | 真实路由清单 + 旧地址 | canonical map、残留检测 | selected-method |
| M02 | 按真实页面路由管理覆盖范围 | mybilibili | 桌面/mybilibili/文档/mybilibili-B站全站页面路由清单.md | 板块路由表 | 页面/状态覆盖清单 | selected-method |
| M03 | Playwright API 拦截的稳定状态测试 | mybilibili | 桌面/mybilibili/文档/mybilibili-项目交接文档.md | page.route /api/* | 成功、空态、错误、重试样本 | selected-method |
| M04 | 登录面板状态矩阵与无意请求检查 | mybilibili | 桌面/mybilibili/登录面板-2026-12-05/README.md | 模式/区号/关闭/提交 | 状态断言和请求计数 | selected-method |
| M05 | 独立登录态浏览器副本 | mybilibili | 桌面/mybilibili/文档/mybilibili-项目交接文档.md | 独立 CDP/登录态副本 | 跨域页面观察 | selected-method |
| M06 | 真实 URL、接口模式和数据 schema 记录 | mybilibili | 桌面/mybilibili/文档/mybilibili-B站全站页面路由清单.md | 参考页面 | 稳定 URL、接口、schema 记录 | selected-method |
| M07 | mock-first 与全栈联调分层 | mybilibili | 桌面/mybilibili/文档/mybilibili-项目交接文档.md | 任务类型 | mock 浏览器验收或真实全栈联调 | selected-method |
| M08 | 实现、测试、未测、不可验证四态分离 | mybilibili | 桌面/mybilibili/文档/mybilibili-未测清单与支付对接规划.md | 工作结果 | 证据等级、风险和下一步 | selected-method |
| M09 | Vitest、类型检查、构建和架构门禁组合 | mybilibili | 桌面/mybilibili/文档/mybilibili-项目交接文档.md | 代码变更 | 测试/类型/构建/门禁证据 | selected-method |
| M10 | Compose 健康端点、构建日志和部署渲染核对 | mybilibili | 桌面/mybilibili/文档/mybilibili-能力缺口盘点与补齐计划.md | Compose/Kustomize/health | 可复现运行证据 | selected-method |
| M11 | 真实数据与不可伪造边界 | mybilibili | 桌面/mybilibili/文档/mybilibili-未测清单与支付对接规划.md | 缺失后端能力 | 空态/不可用状态和记录 | selected-method |
| M12 | 交接文档、基线 tag 与历史锚点 | mybilibili | 桌面/mybilibili/文档/mybilibili-项目交接文档.md | 提交/tag/环境 | 可接手的状态快照 | selected-method |
| M13 | 真实环境未测项风险表 | mybilibili | 桌面/mybilibili/文档/mybilibili-未测清单与支付对接规划.md | 验证计划 | P0/P1/P2 风险与复现命令 | selected-method |
| M14 | 跨域/外部板块接入先做路由和数据边界 | mybilibili | 桌面/mybilibili/文档/mybilibili-B站全站页面路由清单.md | 外部板块 | route、接口和本地实现边界 | selected-method |

## Current evidence coverage

Catalog entries: 118. Result entries: 49. Unassessed catalog entries: 71.

| Verification status | Count |
| --- | ---: |
| REAL | 0 |
| PARTIAL | 39 |
| BLOCKED | 0 |
| RETIRED | 1 |
| UNVERIFIED | 9 |
