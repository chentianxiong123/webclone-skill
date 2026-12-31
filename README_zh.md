# webclone-skill

[English](README.md) | [AI 入口](SKILL.md) | [架构与平台矩阵](references/platforms.md) | [自动化指导书](references/ui-automation-zh.md)

**All to All：输入和输出独立选择。** 中间层以 UI Graph 记录组件、快照和动作，用[结构化 Diff](references/lightweight-toolkit.md#跨项目结构化-diff)比较两侧证据。Web 是一种采集和生成路径，并非输出限制。区域树描述空间关系，场景图记录操作前后的状态。

| 已有输入 | 从这里开始 | 能确认什么 |
| --- | --- | --- |
| 任意平台截图 | [分层视觉识别](references/ui-automation-zh.md#分层视觉识别) | 区域、坐标、待复核项，不推断点击行为 |
| Web 页面 | [材料工具](references/lightweight-toolkit.md) | DOM、样式、资源、状态、已配置动作和响应式变化 |
| macOS 应用 | [AX 驱动与实机要求](references/ui-automation-zh.md#桌面实机) | 已绑定窗口的观察与受限操作；附必剪录制样例 |
| Android、iOS、Windows、Linux 原生应用 | [新平台接入](references/platforms.md#新平台接入) | 可离线处理截图，仓库未提供这些系统的原生驱动 |

## 先跑通离线样例

在安装过依赖的源码仓库根目录执行。截图分析用 sharp，无需外部模型。第二条命令只回放已录制的 macOS 辅助功能数据。每次换一个新的输出目录。

```bash
node clone.mjs vision --image examples/ui-graph/bcut-storyline-run/preview.jpg --local --out /tmp/ui-vision
node scripts/ui-discover.mjs --adapter examples/ui-graph/preview-replay.mjs --driver examples/ui-graph/preview-replay.mjs --limit 1 --out /tmp/ui-replay
node clone.mjs handoff --discovery /tmp/ui-replay
```

查看 /tmp/ui-vision/tree.json 与 /tmp/ui-replay/graph.json。回放 PASS 与交接 INSPECT_ONLY 可以同时成立：样例不证明当前窗口可操作。更多用法见 [UI 图契约](references/ui-graph.md)、[区域交接](references/region-workflow.md)、[能力地图](references/capability-map.md)和[应用复现](references/application-reproduction.md)。

## 已有前端对齐与响应式验收

先读 [SKILL.md](SKILL.md) 和[测量工作流](references/measurement-workflow.md)。复制 [example.json](scripts/audit/example.json)，填两站 URL、唯一选择器和状态配方，再执行：

```bash
node scripts/audit/capture.mjs --config /path/audit.json --out /path/evidence/run
```

输出数字误差、同状态物理截图、JSON 报告和查看器。此路径验证视口变化及已配置的真实交互；原生缩放和真实账号分别验收。现有工具问题、已修项和下一步见[整理反馈](references/toolkit-review.md)。旧 states-capture 已停用，改走状态配方。

## 通用场景探索入口

已绑定的 Web、桌面或其他宿主都可以复用同一个探索入口。宿主只需提供 `driver`，应用只需提供 `adapter`，每次使用一个新的输出目录：

```bash
node scripts/ui-discover.mjs \
  --adapter /path/to/adapter.mjs \
  --driver /path/to/bound-driver.mjs \
  --out /tmp/ui-run-001 \
  --depth 2 --limit 4 --samples 3
```

它会把探索、覆盖率、场景用例、回归执行、场景图、地图和报告串起来。CLI 不发现窗口、不发送全局输入，也不启动目标应用；这些权限留在外部宿主。

驱动最低只需实现 `read()` 和 `click(locator)`。截图、悬停、输入、按键、等待稳定和释放资源都是显式可选能力；用 `capabilities` 数组声明的子集会在装配阶段校验，不能把未实现的桌面或视觉能力伪装成可用。

## 快速开始

```bash
# 材料工具：Node >=20，帮助和离线 JSON 整理无需安装
node clone.mjs --help
node clone.mjs validate --bundle /path/to/materials

# 自动列出候选控件，生成 review.html、graph.json 和无动作的 recipe.json
node clone.mjs run --url https://example.com/ --out /tmp/materials-scan

# 在自己的测试页实际点击指定的原生开关或嵌套 ARIA 折叠区，生成 map.json
node clone.mjs run --url http://127.0.0.1:8080/toggles.html --explore '.probe' --out /tmp/materials-map

# AI 接手：先看材料目录的 START_HERE.md，再离线复查，不会点击
node clone.mjs handoff --bundle /tmp/materials-map

# 执行已核对的配方，包含其中指定的页面操作
node clone.mjs run --config /path/to/recipe.json --out /tmp/materials-run

# 可选：只导出材料工具到仓库外的新目录
node clone.mjs export --out /tmp/webclone-tools

# Agent 按 SKILL.md 选择新建克隆或已有前端对齐路径
# 一句话即可：
#   "用 clone-website skill 克隆 https://fanyi.baidu.com"
```

采集优先复用现有工作区的 Playwright 框架和系统 Chrome/Chromium/Edge；已有自动化浏览器可通过 CDP 接管。采集/切图的其他依赖仅在需要时按[精简使用说明](references/lightweight-toolkit.md)安装。维护完整快照引擎的开发者仍使用现有 pnpm workspace。

或者安装为 Pi Skill：

```bash
cp -r webclone-skill ~/.pi/agent/skills/clone-website
# Pi 下次启动自动加载
```

---

## 架构与项目结构

宿主绑定窗口或页面，平台驱动读取状态，应用适配器定义场景与允许的动作，公共执行器负责探索、回退和复验。截图识别可以独立使用。目标源码生成与应用交付是后续步骤。

```text
clone.mjs                  CLI: materials, vision, handoff, export
contracts/                 UI graph and artifact schemas
scripts/
  ui/                      discovery, sessions, routing, regression
  recognition/             region trees, OCR, pixel evidence
  desktop/                 macOS AX bridge, legacy reports
  adapters/bcut/           application-specific semantics
  materials/               Web capture and evidence bundles
  toolkit/                 command registry and portable export
  audit/                   paired frontend measurements
apps/cli/ + packages/      snapshot engine and Web generators
examples/ui-graph/         replay fixtures and demos
references/ + prompts/     guides and task handoffs
```

`pnpm test:ui` · `pnpm test:materials` · [Vue / React / HTMX](references/codegen.md#output-targets-and-maintenance-scope) · [webclone-examples](https://github.com/chentianxiong123/webclone-examples)

## 流程

| 步骤 | 新建克隆                               | 已有前端对齐                   |
| ---- | -------------------------------------- | ------------------------------ |
| 参考 | 下载快照并检查保真，或使用授权在线页面 | 确认用户给定的参考状态         |
| 提取 | 采集可移动材料包及操作关联状态         | 采集相关证据并映射同语义节点   |
| 规范 | 记录测量值、推导规则、未知值和状态     | 同时确认实际路由与源码入口     |
| 实现 | 生成或编写组件                         | 修改既有布局规则和数据流程     |
| 验证 | 配对状态测量、局部像素诊断、功能和构建 | 同上，保留原始误差和未验收范围 |

原生缩放和真实账号独立验收。提取文件数量不是完成标准，快照也不保证恢复未记录的交互或被阻断的数据。

仅采集任务交付材料包、覆盖与缺口报告并释放实例即可结束；目标工程的实现和验证属于后续明确要求的任务。

---

## 输出选项

| 路径 | 状态 |
| ---- | ---- |
| 独立快照与本地服务 | 用于参考取样，与目标应用生成分开 |
| Vue 3 / React | 维护中的组件草稿；仍需工程集成和构建验收 |
| Next.js 模板 | 保留的 React 模板，不代表全栈生成已验收 |
| Angular / Svelte / jQuery / Vue 2 | 冻结现有实现 |
| HTMX + Alpine.js | 预开发、服务端片段接入与单应用交付的实验方法，尚无生成器入口 |

---

## 要求

- Node.js >= 20 (sharp: >= 20.9)
- pnpm >= 9
- 默认优先复用系统 Chrome/Chromium/Edge；未发现系统浏览器或自动发现的浏览器无法启动时，回退到自动化框架自带浏览器。可用 `WEB_CLONE_BROWSER_PATH` 或 `--executable-path` 显式指定浏览器。
- Python 3（pixel-diff.py 用）

---

## 相关项目

- 引擎：[kkkqkx123/web-clone](https://github.com/kkkqkx123/web-clone)
- AI 提示词工程：[JCodesMore/clone-website](https://github.com/JCodesMore/ai-website-cloner-template)（已集成进 SKILL.md）
  已有前端对齐另见[测量流程](references/measurement-workflow.md)和[视觉审阅](references/visual-review.md)。`audit:zoom` 提供原生缩放取证，`audit:visual` 生成识图审阅板；几何通过不能替代实际看图。
