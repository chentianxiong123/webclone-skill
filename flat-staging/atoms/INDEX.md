# 原子能力索引

生成日期：2026-12-05。共 108 个条目：本地 72、上游 22、mybilibili 工程方法 14。

| ID | 来源 | 原子能力 | 状态 | 处理建议 |
| --- | --- | --- | --- | --- |
| [local.c01](./local.c01.md) | local | 识别新克隆或已有前端修正任务 | 文档；没有通用自动调度器 | keep-as-candidate |
| [local.c02](./local.c02.md) | local | 确定真实参考与页面状态 | 文档；错误页不能作基准 | keep-as-candidate |
| [local.c03](./local.c03.md) | local | 页面与组件视觉侦察 | 文档；不代替看图 | keep-as-candidate |
| [local.c04](./local.c04.md) | local | 路由、文件归属和内容范围规划 | 文档；全站覆盖需任务明确列出 | keep-as-candidate |
| [local.c05](./local.c05.md) | local | 组件最小规格和布局假设 | 文档；不是复制每一个绝对坐标 | keep-as-candidate |
| [local.c06](./local.c06.md) | local | 响应式规则推导 | 文档；单视口不能推得完整响应式 | keep-as-candidate |
| [local.c07](./local.c07.md) | local | 接入已有应用的组件、数据、素材 | 文档；不生成业务后端 | keep-as-candidate |
| [local.c08](./local.c08.md) | local | 失败教训与经验复用 | 文档；站点经验不自动升级成通则 | keep-as-candidate |
| [local.c09](./local.c09.md) | local | 历史调用链诊断 | 文档；调查不等于修复 | keep-as-candidate |
| [local.c10](./local.c10.md) | local | HTTP 获取页面与资源 | 有实现；会话/动态渲染依赖适配器 | keep-as-candidate |
| [local.c11](./local.c11.md) | local | Playwright 页面适配 | 有实现；完整站点适配未本轮验收 | keep-as-candidate |
| [local.c12](./local.c12.md) | local | Puppeteer 页面适配 | 有实现；本轮未完整验收 | keep-as-candidate |
| [local.c13](./local.c13.md) | local | SPA 与 hydration 就绪检测 | 有实现；启发式不是所有页面就绪保证 | keep-as-candidate |
| [local.c14](./local.c14.md) | local | 页面资源发现与 URL 解析 | 有实现；递归深度和开关可控 | keep-as-candidate |
| [local.c15](./local.c15.md) | local | 资源类型过滤和预算 | 有实现；不证明素材保真 | keep-as-candidate |
| [local.c16](./local.c16.md) | local | 超时、重试与混合下载 | 有实现；浏览器与 HTTP 认证须正确传递 | keep-as-candidate |
| [local.c17](./local.c17.md) | local | 单文件快照输出 | 有实现；动态业务不随打包自动恢复 | keep-as-candidate |
| [local.c18](./local.c18.md) | local | 目录快照与资源路径改写 | 有实现；渲染保真需逐例验 | keep-as-candidate |
| [local.c19](./local.c19.md) | local | 框架识别与快照后处理 | 有实现；含 Vue/React/Nuxt/Next/Angular/Astro/SvelteKit/VitePress 等策略 | keep-as-candidate |
| [local.c20](./local.c20.md) | local | 本地快照服务与可选请求代理 | 有实现；代理成功不代表本地业务已实现 | keep-as-candidate |
| [local.c21](./local.c21.md) | local | 资源校验、清理与可选重下载 | 有实现；修改操作应按任务调用 | keep-as-candidate |
| [local.c22](./local.c22.md) | local | 配置合并与参数规范化 | 有实现；不等于整个流程的 schema | keep-as-candidate |
| [local.c23](./local.c23.md) | local | 问题、日志与机器输出 | 有实现；需核对失败退出语义 | keep-as-candidate |
| [local.c24](./local.c24.md) | local | 页面结构纲要、文本定位与计数 | 局部已验；静态查询不代表全状态 DOM | keep-as-candidate |
| [local.c25](./local.c25.md) | local | Markdown 页面视图 | 局部已验；不含完整交互 | keep-as-candidate |
| [local.c26](./local.c26.md) | local | CSS 查询、属性、行与表格提取 | 局部已验；解析/query 既有 145 项范围 | keep-as-candidate |
| [local.c27](./local.c27.md) | local | 表达式筛选与输出格式 | 局部已验；不是任意脚本执行 | keep-as-candidate |
| [local.c28](./local.c28.md) | local | 独立 DOM 结构提取 | 有实现；不再是旧聚合器需要的富对象 | keep-as-candidate |
| [local.c29](./local.c29.md) | local | CSSOM 规则提取 | 有实现；跨域规则和消费者字段需核对 | keep-as-candidate |
| [local.c30](./local.c30.md) | local | 懒加载触发 | 有实现；其他脚本另开浏览器不继承结果 | keep-as-candidate |
| [local.c31](./local.c31.md) | local | 链接清单与 SPA 分类 | Node/离线路径有实现；Python 浏览器路径阻断 | repair-or-retire |
| [local.c32](./local.c32.md) | local | Shadow DOM 观察 | 有实现；封闭 shadow root 不在保证内 | keep-as-candidate |
| [local.c33](./local.c33.md) | local | 页面截图 | 有实现；独立启动、默认视口须检查 | keep-as-candidate |
| [local.c34](./local.c34.md) | local | 组件截图裁剪坐标 | 有实现；脚本名不代表已输出组件图片 | keep-as-candidate |
| [local.c35](./local.c35.md) | local | 可交互元素候选清单 | 有实现；候选存在不代表行为已执行 | keep-as-candidate |
| [local.c36](./local.c36.md) | local | 按钮语义与视觉候选融合 | 有实现；不是完整视觉设计清单 | keep-as-candidate |
| [local.c37](./local.c37.md) | local | 旧状态采集入口 | 已退役；不产生有效 hover 证据 | review-before-keep |
| [local.c38](./local.c38.md) | local | DOM 包含关系映射 | 有实现；不是旧视觉边界映射接口 | keep-as-candidate |
| [local.c39](./local.c39.md) | local | 提取结果基础校验 | 阻断：空对象可假通过，不能作为门禁 | repair-or-retire |
| [local.c40](./local.c40.md) | local | Python 聚合、多视口与会话提取 | 阻断：把 Node CLI 注入浏览器，后续字段也断裂 | repair-or-retire |
| [local.c41](./local.c41.md) | local | CDP 亚像素布局、文本行与绘制顺序 | 有实现；交接消费者字号槽解码有已知错误 | keep-as-candidate |
| [local.c42](./local.c42.md) | local | 网络资源落盘与清单 | 有实现；当前完整链未验 | keep-as-candidate |
| [local.c43](./local.c43.md) | local | 多模态截图边界识别 | 实验；真实 API 未验，mock 非识图验收 | review-before-keep |
| [local.c44](./local.c44.md) | local | 视觉边界到 DOM 与裁图流水线 | 阻断：旧 map-dom 接口及 pixel_diff 导入问题 | repair-or-retire |
| [local.c45](./local.c45.md) | local | 多模态交接包与设计 token 汇总 | 阻断：字段错配、字号解码、缺文件问题 | repair-or-retire |
| [local.c46](./local.c46.md) | local | Vue 占位骨架与测试模板 | 历史实验；可能零组件，恒真测试不证明功能 | review-before-keep |
| [local.c47](./local.c47.md) | local | DOM/CSS/JS 静态解析 | 有实现；不是浏览器审计报告消费者 | keep-as-candidate |
| [local.c48](./local.c48.md) | local | 状态、事件、方法与迁移提示分析 | 有实现；不保证恢复原业务逻辑 | keep-as-candidate |
| [local.c49](./local.c49.md) | local | 框架组件代码生成 | 局部已验；既有 102 项单测不等于新应用验收 | keep-as-candidate |
| [local.c50](./local.c50.md) | local | 公共 API/工具/常量提取 | 有实现；接口真实可用性另验 | keep-as-candidate |
| [local.c51](./local.c51.md) | local | 应用入口和构建配置草稿生成 | 阻断：受控 Vue 草稿缺 build 脚本/依赖，组件接入不完整 | repair-or-retire |
| [local.c52](./local.c52.md) | local | 本地快照转换 | 有实现；转换返回不代表工程可构建 | keep-as-candidate |
| [local.c53](./local.c53.md) | local | 翻译站静态源码生成 | 历史实验；区域与规则带站点假设 | review-before-keep |
| [local.c54](./local.c54.md) | local | 同状态配对采样 | 局部已验；仅配置覆盖范围 | keep-as-candidate |
| [local.c55](./local.c55.md) | local | 真实 hover/focus/click/press 动作 | 局部已验；未配置行为不自动遍历 | keep-as-candidate |
| [local.c56](./local.c56.md) | local | 滚动、等待和显隐断言 | 局部已验；脚本滚动不覆盖所有真实滚轮行为 | keep-as-candidate |
| [local.c57](./local.c57.md) | local | 现有 CDP 标签页观察 | 局部已验；需显式控制是否操作该页面 | keep-as-candidate |
| [local.c58](./local.c58.md) | local | 几何、样式、href 和环境比较 | 局部已验；不自动评价视觉或业务 | keep-as-candidate |
| [local.c59](./local.c59.md) | local | 共同祖先与相对误差诊断 | 局部已验；不能用相对误差掩盖整体漂移 | keep-as-candidate |
| [local.c60](./local.c60.md) | local | CSS 规则来源候选 | 局部已验；无 sourcemap 和完整层叠赢家解释 | keep-as-candidate |
| [local.c61](./local.c61.md) | local | 原生浏览器缩放驱动 | 局部已验：25%—200% 13 档；依赖 Linux/X11 | keep-as-candidate |
| [local.c62](./local.c62.md) | local | 图片与目录像素差异、热图 | 局部已验；错尺寸/漏图不静默缩放通过 | keep-as-candidate |
| [local.c63](./local.c63.md) | local | 旧像素比较实现 | 历史入口；与推荐实现不同，仍有旧调用方 | keep-as-candidate |
| [local.c64](./local.c64.md) | local | 并排、叠图、编号、共同区域 1:1 裁图 | 局部已验；初始保持未审阅 | keep-as-candidate |
| [local.c65](./local.c65.md) | local | 整体、局部与直觉视觉审阅 | 文档；模型必须真的看图 | keep-as-candidate |
| [local.c66](./local.c66.md) | local | 通用交互探测 | 有实现；启发式，不能证明承诺行为或业务正确 | keep-as-candidate |
| [local.c67](./local.c67.md) | local | Next.js 基础模板 | 有文件；未按最新上游同步或独立验收 | keep-as-candidate |
| [local.c68](./local.c68.md) | local | CLI 包装 | 部分阻断；路径、参数和真实子命令不一致 | repair-or-retire |
| [local.c69](./local.c69.md) | local | 平台规则与 Skill 同步 | 阻断；源路径缺失、元数据旧格式；上游已改路线 | repair-or-retire |
| [local.c70](./local.c70.md) | local | Python 环境初始化 | 有实现；不是当前全仓统一安装器，未本次执行 | keep-as-candidate |
| [local.c71](./local.c71.md) | local | 工具自测、类型检查与打包 | 已有局部记录；不是全功能通过，含缺失入口 | keep-as-candidate |
| [local.c72](./local.c72.md) | local | 基线版本与历史变迁追溯 | 基线已创建；旧 README 流程不能自动当新设计 | keep-as-candidate |
| [upstream.u01](./upstream.u01.md) | upstream | 单包发行与统一 CLI | partial | 保留现有源码能力，另评估单包发布边界 |
| [upstream.u02](./upstream.u02.md) | upstream | 全局、项目、CLI 配置优先级 | partial | 补齐优先级和运行时 schema |
| [upstream.u03](./upstream.u03.md) | upstream | 代理环境与显式代理适配 | partial | 保留显式代理与脱敏诊断 |
| [upstream.u04](./upstream.u04.md) | upstream | 严格状态码与 HTML 体积统计 | missing | 加入结果 schema 和失败退出语义 |
| [upstream.u05](./upstream.u05.md) | upstream | 浏览器环境检测与安装门禁 | missing | 补成独立可运行的 preflight |
| [upstream.u06](./upstream.u06.md) | upstream | 浏览器级 hydration 就绪流程 | partial | 与已有 SPA detector 合并为单一契约 |
| [upstream.u07](./upstream.u07.md) | upstream | 绝对资源路径与 URL 规范化 | partial | 把解析、改写和验证统一到输出阶段 |
| [upstream.u08](./upstream.u08.md) | upstream | 可部署快照服务生成 | partial | 保留静态服务与可选代理，记录风险 |
| [upstream.u09](./upstream.u09.md) | upstream | 多 URL 隔离输出 | missing | 纳入任务 manifest，禁止输出互相覆盖 |
| [upstream.u10](./upstream.u10.md) | upstream | 多源、查询串与 fragment 路由命名空间 | missing | 与本地 canonical route 计划合并 |
| [upstream.u11](./upstream.u11.md) | upstream | 保留既有页面并隔离新增路由 | missing | 作为现有应用接入的默认约束 |
| [upstream.u12](./upstream.u12.md) | upstream | 单一 canonical Skill 与薄平台桥接 | partial | 保留一个维护源，退出复制同步链 |
| [upstream.u13](./upstream.u13.md) | upstream | 研究包：page brief、asset map、inspection evidence | partial | 只保留必要证据，不强制大量文书 |
| [upstream.u14](./upstream.u14.md) | upstream | 先完整实现再配对修复 | missing | 作为流程选择，不固定 agent 数 |
| [upstream.u15](./upstream.u15.md) | upstream | 状态化共享组件契约 | partial | 将状态证据写入组件 brief |
| [upstream.u16](./upstream.u16.md) | upstream | 真实 wheel、touch、keyboard、pointer 输入 | partial | 补充当前动作配方的缺口 |
| [upstream.u17](./upstream.u17.md) | upstream | 字体、currentSrc、SVG defs、视频素材健康 | missing | 加入资源健康检查，不只看 HTTP 200 |
| [upstream.u18](./upstream.u18.md) | upstream | 动画、sticky、scroll reveal 与 pin 状态取证 | missing | 按页面需要启用，不能强加动画库 |
| [upstream.u19](./upstream.u19.md) | upstream | 完整共享基础与真实源文件优先 | partial | 提升为跨页面前置检查 |
| [upstream.u20](./upstream.u20.md) | upstream | 路由实际验证与多页面覆盖 | missing | 与页面/状态 manifest 合并 |
| [upstream.u21](./upstream.u21.md) | upstream | 模板工程 check 门禁与容器健康检查 | partial | 只吸收通用门禁，不绑定 Next.js |
| [upstream.u22](./upstream.u22.md) | upstream | 本地快照转换为可编辑工程 | partial | 保留转换入口，明确草稿不可直接验收 |
| [mybilibili.m01](./mybilibili.m01.md) | mybilibili | canonical route 与旧路由 alias 守卫 | selected-method | keep |
| [mybilibili.m02](./mybilibili.m02.md) | mybilibili | 按真实页面路由管理覆盖范围 | selected-method | keep |
| [mybilibili.m03](./mybilibili.m03.md) | mybilibili | Playwright API 拦截的稳定状态测试 | selected-method | keep |
| [mybilibili.m04](./mybilibili.m04.md) | mybilibili | 登录面板状态矩阵与无意请求检查 | selected-method | keep |
| [mybilibili.m05](./mybilibili.m05.md) | mybilibili | 独立登录态浏览器副本 | selected-method | keep |
| [mybilibili.m06](./mybilibili.m06.md) | mybilibili | 真实 URL、接口模式和数据 schema 记录 | selected-method | keep |
| [mybilibili.m07](./mybilibili.m07.md) | mybilibili | mock-first 与全栈联调分层 | selected-method | keep |
| [mybilibili.m08](./mybilibili.m08.md) | mybilibili | 实现、测试、未测、不可验证四态分离 | selected-method | keep |
| [mybilibili.m09](./mybilibili.m09.md) | mybilibili | Vitest、类型检查、构建和架构门禁组合 | selected-method | keep |
| [mybilibili.m10](./mybilibili.m10.md) | mybilibili | Compose 健康端点、构建日志和部署渲染核对 | selected-method | keep |
| [mybilibili.m11](./mybilibili.m11.md) | mybilibili | 真实数据与不可伪造边界 | selected-method | keep |
| [mybilibili.m12](./mybilibili.m12.md) | mybilibili | 交接文档、基线 tag 与历史锚点 | selected-method | keep |
| [mybilibili.m13](./mybilibili.m13.md) | mybilibili | 真实环境未测项风险表 | selected-method | keep |
| [mybilibili.m14](./mybilibili.m14.md) | mybilibili | 跨域/外部板块接入先做路由和数据边界 | selected-method | keep |
