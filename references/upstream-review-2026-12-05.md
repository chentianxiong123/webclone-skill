# 上游核对与语言选择

核对日期：2026-12-05。基线见 [能力清单](capability-inventory.md)。本次查了上游提交、目录树、发布说明和关键源码；没有把上游合入，没有安装新包，也没有声称运行过上游的完整克隆链。

## 核对方法与固定版本

Git clone 遇到连接超时和 HTTP/2 错误，改用 GitHub REST API 读取默认分支提交、完整目录树和文件 blob。随后 API 触发限流，剩余文件改从固定提交的 raw 内容读取。并非依据搜索摘要或仓库版本号猜测功能。原始返回、固定版本源码、差异保存在本机桌面 webclone-skill/上游核对-2026-12-05/；不把上游副本放入本项目源码。

| 上游 | 本次确认的默认分支版本 | 时间说明 | 一手证据 |
| --- | --- | --- | --- |
| kkkqkx123/web-clone | 1.1.0；74c01e297c933465229e8ab34223c3ebdac3c3f1 | HEAD 提交 2026-10-22；CHANGELOG 同日 | GitHub 提交/树，package.json，CHANGELOG.md，src/，skills/web-clone/ |
| JCodesMore/ai-website-cloner-template | 0.6.2；14085f8ba2a15b5e7f509c78dfc4017dbbfced6d | HEAD 发布提交 2026-11-26 UTC；CHANGELOG 标注 2026-11-25，二者日期口径不同 | GitHub 提交/树，package.json，CHANGELOG.md，.agents/skills/clone-website/ |

固定来源：

- 引擎：<https://github.com/kkkqkx123/web-clone/tree/74c01e297c933465229e8ab34223c3ebdac3c3f1>
- 克隆 Skill：<https://github.com/JCodesMore/ai-website-cloner-template/tree/14085f8ba2a15b5e7f509c78dfc4017dbbfced6d>

版本指本次读取的仓库源码，不等于已经核验 npm 注册表中最新发布包。后续采用时仍须固定版本并实际运行。

## web-clone：值得关注的变化

| 变化 | 对本项目的意义 | 当前判断 |
| --- | --- | --- |
| 2026-10-22 的 1.1.0 从 monorepo 改为单包 @kkkqkx123/web-clone | 可减少本地维护引擎多包、相互依赖和构建的负担；Skill 可作为独立工具的消费者 | 值得验证“依赖固定上游包”的方案；先确认本地增强和所需 API，不直接覆盖现有 packages |
| 公开 exports 提供根 API、types、codegen、Playwright/Puppeteer adapters | 支持把快照、适配器、转换能力按需调用 | 主要是分发与接口组织，不能算新增了完整视觉克隆流程 |
| snapshot 增加接受部分选项的 TS 重载，保留内部默认值合并 | 编写调用方时不必补齐全部 SnapshotOptions 字段 | 可参考其调用接口 |
| CLI 增加 --verbose 获取日志摘要；Puppeteer evaluate 类型等修正 | 改善诊断及接入类型体验 | 可选吸收，收益有限 |
| 上游仍提供浏览器检查、分析、对照脚本和自身 Skill | 本地 package scripts 缺失入口可以对照其真实文件评估恢复或退出 | 不因上游存在就无条件复制；先核对与实际主流程的关系 |
| 当前 upstream 不含本地 --executable-path CLI/适配选项 | 本地系统 Chrome 的选择能力可能在直接替换时丢失 | 必须显式评估与保留所需能力 |
| codegen 主要是导入路径、类型及清理调整 | 未见修复本地已发现的应用草稿完整性问题 | 上游 writeApplicationDrafts 仍写最小 package，无 scripts/依赖；本次是源码确认，未重跑上游生成工程 |

差异核对把 upstream src/core、src/codegen、src/cli 和 adapters 映射回本地 packages/apps，再比 Git blob 和逐行 diff。不能把路径迁移和 import 改名统计为新能力。原始差异文件为 engine-diff.patch。

## JCodesMore：更有价值的是方法变化

本地合入的是较早的长篇 Skill 与平台同步方式。上游现在根 Skill 约 70 行，按需读取 inspection-guide 与 framer-and-motion；下列变化直接影响重构，而非只是升级模板依赖。

| 变化 | 新上游的做法 | 可借鉴的方向 |
| --- | --- | --- |
| 2026-09-17，0.5.0：单一 Skill 源 | .agents/skills/clone-website 为规范源；Claude 命令是薄桥接；删除大量平台生成副本与同步脚本 | 一个维护源，按实际支持的入口分发；无需继续修复所有旧平台复制链 |
| 2026-10-05，0.6.0/0.6.1：重整完整流程 | 先映射任务与观察，做完整首轮实现，再比较修复；不再强制固定 agent 数或每组件大量文书 | 小型 page brief + 必要 section brief；按任务复杂度拆解，不把旧实验节奏作为制度 |
| 从单帧测量转向规则观察 | 改变宽度、高度、输入、状态；视口要包含比设计更宽的样本 | 测量结果是约束推断证据，不是照抄单张图的常量 |
| 明确参考和实现的界限 | 截图、iframe、下载的生产 bundle 只是参考；产物必须是可编辑、可工作的本地代码 | 与快照逐块移植路线有实质区别；取证工具与产品源码分开 |
| 强调真实输入 | 使用 wheel/touch/keyboard/pointer；指出脚本滚动可能绕过平滑滚动行为 | 当前 audit 的 scrollTo 不覆盖所有滚轮行为，应列为能力缺口 |
| 完整共享基础 | 字体、容器、素材、路由、全页行为先形成一致基础；共享组件包含已观察状态 | 避免各页各自猜导航和断点；并行只是可选组织方式 |
| 素材正确性 | 取真实字体文件/字重、currentSrc、SVG defs、视频；验证内容格式和裁剪 | 可补充资源健康与来源映射，不能只以 HTTP 200 当成功 |
| Framer/Motion 专项参考 | 隐藏的桌面/移动重复 DOM、hydration/入场、Lenis、pin 距离与释放、反向滚动、SVG 周期 | 值得增加按需参考和可配置动作；无需给所有普通页面强加动画库 |
| 比较与交付收紧 | 同视口/位置/状态；初始/活动/结束态；整页与局部识图；构建加实际渲染比较 | 可接本地已有配对测量和审阅板，不另造一套重复验收 |
| 0.6.2 的模板维护 | 依赖安全更新、容器 healthcheck 修复等 | 属于模板工程维护；不是新的克隆推理能力 |

取舍边界：上游默认允许未纳入范围的链接继续指向源站，并以 mock 为部分任务默认边界；这些默认不适用于所有已有业务应用。沿用用户要求的本地路由、真实数据、账号和项目运行环境。Next.js 模板也不成为本 Skill 的强制输出框架。这里列的是可借鉴内容，尚未宣称已在本地实现。

## Python 还是 TypeScript

**建议 TypeScript 作为主运行时；Python 作为可选图像计算工具。** 这是针对本项目现有资产和后续维护成本的选择，不是说 Python 无法做浏览器自动化，也不是说旧链断裂由 Python 引起。

| 工作 | 建议 | 原因与边界 |
| --- | --- | --- |
| 浏览器会话、状态动作、CDP、DOM/CSS 取证 | TypeScript | 与现有 Node 审计、TS 引擎、浏览器内 JS 接近；便于持有同一 Page/Context，减少跨进程会话丢失 |
| CLI、配置、任务运行记录和中间契约 | TypeScript | 配置、生产者、消费者共享类型；仍需运行时 schema 校验，TS 类型不能校验任意 JSON |
| HTML/CSS/JS 解析与代码生成 | TypeScript | 现有 AST/框架模块已在该生态；先判断是否保留上游引擎依赖，不整仓重写 |
| 像素差、裁剪、叠图、审阅板 | 暂留 Python | Pillow/NumPy 实现已有有界测试；作为纯文件输入输出工具，无需另开浏览器 |
| 多模态模型调用 | 优先跟随 TS 编排 | 模型/provider 是可选边界，不成为主流程必需；不为一个接口再造浏览器会话 |
| Skill 说明与判断规则 | Markdown | 决策指导保留在模型层，脚本负责可复现的测量和处理 |

如果用户最终要求单一运行时，倾向全 TypeScript，再用 Node 图像库承接小量计算；应先用真实图片集比较数值、缩放、裁剪和失败退出语义。没有必要为了“统一语言”先重写已验证的 Python 图像工具。若仅开发独立的图像/研究工具，Python 完全合理。

与语言选择同等重要的约束是：浏览器采集函数和宿主文件/进程逻辑分离；由一个明确的所有者维护会话；中间产物有版本和语义校验；失败非零退出，缺数据不静默成功。选 TS 并不会自动实现这些约束。

## 下一轮设计输入

本轮先完成基线和能力平铺。建议下一轮对 C01–C85 标记保留/合并/改写/退出，确认有限的核心入口、可选引擎边界、页面/状态/节点/素材契约，再做一条实际可运行的任务闭环。上游的精简 Skill、规则观察和动画专项可作为输入；不会因上游采用某项默认策略就自动替用户决定架构。
