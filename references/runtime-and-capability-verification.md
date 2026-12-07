# 运行时统一与能力真实性验收

这份文档是重构阶段的执行契约。它把“文件存在”“单测通过”和“能力可被真实调用”分开记录，避免把历史实验误称为已完成能力。

## 运行时决定

主运行时统一为 **Node.js + TypeScript**，最低版本沿用仓库声明的 Node 20。浏览器会话、Playwright/Puppeteer 适配器、CDP、CLI、配置和中间结果编排都由 TypeScript 持有。这样同一个 Page/Context 可以从采样一路传到审计，避免 Python 进程重新打开页面或注入不兼容的脚本。

目标是最终只要求 Node.js + TypeScript。当前 Python 像素比较和视觉审阅板仍是待迁移的历史实现；先按同一批真实 fixture 记录其语义，再逐个移植到 TypeScript 并对照输出，通过后删除 Python 入口。被阻断或重复的 Python 脚本直接修复或退役，不为了保留旧实现而制造永久双运行时。

首选分发形态是一个 Node CLI 包：开发时使用本仓库的 pnpm workspace，用户侧使用构建后的 web-clone bin，通过 npm/pnpm/npx 或 pnpm dlx 调用。已验证本地 tarball 可在独立临时目录安装，安装后的 bin 能输出帮助；打包时将本仓库的 workspace 代码包含在 CLI 内，避免误加载注册表上同名同版本的不同实现。尚未向注册表发布，也未验证发布账号和最终包名；浏览器相关动作仍需单独安装浏览器运行时。

## 能力的真假标准

每一项能力必须有一个正式入口、一个输入契约、一个输出契约、一个最小 fixture 和一条可重复的验证命令。状态只允许使用以下值：

- REAL：真实入口可运行，输出满足契约，并有成功与失败边界证据。
- PARTIAL：入口可调用，但只覆盖明确的子集，缺口已记录。
- BLOCKED：实现存在但当前依赖、入口或运行环境阻断；不能称为可用。
- RETIRED：历史入口明确退出，调用时应给出替代入口或非零退出码。
- UNVERIFIED：只有源码或旧记录，没有本轮可复现证据。

每条结果使用 contracts/capability-result.schema.json 的字段：

```json
{
  "id": "C54",
  "status": "PARTIAL",
  "entrypoint": "scripts/audit/capture.mjs",
  "input": "scripts/audit/example.json",
  "output": "/tmp/webclone-audit-.../report.json",
  "runtime": "node",
  "command": "CHROME_PATH=/usr/bin/google-chrome pnpm test:audit",
  "evidence": ["/tmp/webclone-audit-..."],
  "limits": ["只覆盖配置中的 landmark 和 state"],
  "next": "补充真实登录态和业务状态配方"
}
```

测试文件存在或单元测试通过，只能证明对应层的代码行为；不能自动把整个页面采样、视觉审阅或业务恢复标成 REAL。

## 本轮已实际验收的结果

最近一次完整 workspace 测试 `pnpm exec turbo run test --force` 通过，Turbo 10/10 个任务成功，其中 Playwright 本地浏览器集成为 60 项。`pnpm exec turbo run typecheck --force` 8/8 个任务通过；`pnpm exec turbo run build --force` 7/7 个构建任务通过。所有临时缓存、构建暂存和测试证据写入 `/tmp`，命令退出时清理。Turbo 对若干 test 输出目录仍提示没有配置输出文件；这是缓存配置提示，不影响测试退出码。

- TypeScript 类型检查：pnpm typecheck，8 个 Turbo 任务通过。此前 CLI 的 verbose 类型和 MergedBrowserConfig 导出缺失已修复。
- 配对审计：无浏览器路径环境变量时自动发现并使用 `/usr/bin/google-chrome`；`pnpm test:audit` 的 7 项通过，包含真实 hover、响应式尺寸、故意漂移、HTTP 错误和外部 CDP 标签页观察。
- Python 像素差与视觉审阅板的 fixture 单测：4 + 4 项通过。fixture 中的缺图和额外图片仍按失败统计，测试通过只表示失败语义正确。
- CLI 帮助：pnpm --filter @kkkqkx123/web-clone-cli dev -- --help 可运行。
- 浏览器检查入口此前指向不存在的三个脚本，已补成 scripts/check-browsers.mjs、scripts/check-playwright.mjs、scripts/check-puppeteer.mjs。公共运行时先检测并复用系统 Chrome/Chromium/Edge，再使用自动化包自带浏览器；显式路径可通过 `WEB_CLONE_BROWSER_PATH` 覆盖，`CHROME_PATH` 继续兼容。检查入口明确报告实际优先使用的浏览器来源。

分发 smoke 已通过：构建 CLI、pnpm pack、在独立 /tmp 前缀执行 npm install，再运行安装后的 web-clone --help 成功。过程中修复了 workspace 包版本串线、CLI 未打包本地核心实现、运行时依赖遗漏和 .bin 符号链接未被识别的问题。这里只证明本地 tarball 可安装启动，不代表已发布。

因此当前结论是：Node/TypeScript 已成为主运行时，CLI 的 tarball 安装启动链已做 PARTIAL 验证；最终单运行时尚未完成，因为 C62/C64 的 Python 实现仍待按 fixture 移植或退役。Playwright 自带浏览器缓存缺失时系统 Chrome 已可自动复用；全功能端到端闭环仍未完成。本轮逐项结果见 [机器验收记录](../contracts/verification-results-2026-12-06.json)。

本轮新增的能力核验：C31 的 Node 链接提取器通过 4 项本地 fixture 测试，覆盖保存 HTML、命令行错误、真实浏览器渲染与 extraction JSON；独立 URL 会话不带登录态，因此保留 PARTIAL。C20 本地服务专项集成测试通过 3 项，覆盖静态文件、查询参数、ETag 304、404、无效路径、路径越界与符号链接越界、OPTIONS、上游 503 和错误代理地址；仍未覆盖生成式独立服务、CLI 生命周期、HTTPS、代理请求体和超时。C39 校验器修复了空对象假通过，4 项测试验证有效结构、无效根、错误子节点、零尺寸警告及退出码；当前只验证 DOM 结构输出。C68 包装器按真实 CLI 子命令修正后，6 个包装器的帮助路由回归通过；实际页面工作流仍待验证。C69 的旧平台同步器原先都因来源缺失而失败，现明确退役并以非零码退出，避免无声生成过期副本。能力目录新增 5 项测试，108 条能力索引与 37 条验证结果（含目录工具自身和 C31）可通过校验；其中 73 项仍没有本轮结果，不能按 inventory 总量推断已验真。

本轮目录方案见 [目标目录与闭环结构](target-structure.md)：SKILL.md 保持唯一入口，references/ 保存按需阅读的方法，contracts/ 保存机器契约和能力证据；不再平行创建 docs/。该目录方案是迁移目标，能力验真和闭环跑通之前不做大规模搬迁。当前目录有 108 项能力、38 条验证记录，72 项尚无验证记录。

## 逐项验证顺序

按依赖而不是按编号机械执行：

1. C10–C23：获取、资源、输出、配置、日志和失败退出码。
2. C24–C38：结构、CSSOM、截图、链接、懒加载、Shadow DOM 和交互候选。
3. C54–C66：同状态配对采样、真实输入、几何比较、CSS 候选、像素和视觉审阅。
4. C47–C53：静态分析、代码生成和生成工程的真实 build/run/audit。
5. C31、C40、C44–C46、C63：逐项验收旧入口和已知阻断项；C40 的旧 Python 聚合器已退役并由有界 Node 页面提取器替代，C31 保持独立 URL 会话限制，C44–C46/C63 仍待处理。C39 已修复并进入持续验收，C68 已修正但仍需真实数据验证，C69 已退役。
6. C67、C70–C72：模板、安装、自测、版本和基线维护。

每批结束时更新机器结果文件和对应文档，不使用“全站通过”这种超出证据范围的结论。

## 串联闭环

```text
任务/路由范围
  -> reference + auth/data/state manifest
  -> 真站观察与同会话采样
  -> 逐页快照 + 本地静态/反代参考（创建或复用）
  -> DOM/CSS/资源/截图证据
  -> 布局规则与组件 brief
  -> 本地实现或代码草稿
  -> 项目测试、类型检查、构建
  -> 本地参考与目标实现的同状态配对审计
  -> 数值、像素、视觉、交互审阅
  -> 问题队列
  -> 按共同祖先/共享规则修复
  -> 复测、真站证据复核、交接与版本化证据
  -> 释放本任务实例和临时工作区
```

新克隆任务将逐页本地参考接入构建和审计，已有应用的小修可直接使用真站证据；操作和适用边界统一见[快照文档](snapshot.md#local-reference-static-serving-and-reverse-proxy)。完整离线不作为前端参考可用性的门槛：已确认的布局/交互状态可继续使用，缺图或 API 失败单列其影响；本地无法重现的状态使用真站证据或标 BLOCKED。提取范围和代码生成按需选择，任务、状态、证据、审计报告和问题队列贯穿主链。跨模块输出按对应契约校验，不能静默生成假结果。本次流程接入不升级机器能力验收状态。
