# webclone-skill

[跨平台 UI 自动化指导书](references/ui-automation-zh.md)：公共执行器、平台驱动、应用适配、桌面实机验收和场景图回放。

直接从 `node clone.mjs --help` 开始。[简单材料入口](references/lightweight-toolkit.md)无需构建，可导出为可复制的精简目录；离线 JSON 工具只需 Node，采集和 PNG 切片各自在使用时才需要额外依赖。不提供安装向导，不自动下载依赖。运行验收仍为 NOT_RUN。

区域工作按[产物交接环节](references/region-workflow.md)独立进行：切片、DOM/样式子包、单帧/跨状态解读、实现简报和目标验收记录。新增区域能力仍未运行验证；它们提供材料与说明，不代替 agent 调度或自动宣布复刻通过。

当前优先取得**第一手界面原材料**，目标源码生成放到后面。[材料采集](references/materials.md)将结构、样式、截图、资源及操作关联状态保存为可移动文件包。源码工作区执行 `node scripts/materials/capture.mjs --config recipe.json --out /tmp/materials-run`；agent 调度由外部系统负责。

[跨平台 UI 图 v1](references/ui-graph.md)把场景、组件、坐标、动作和验收结果放到同一数据契约中。现有 Web 材料包可转换为第一种输入；仓库附有必剪故事线的待复验桌面样例。


两张截图即可运行 `node scripts/ui-graph.mjs changes before.png after.png`。已有场景图时，用 `node scripts/ui-graph.mjs analyze graph.json <截图根目录>` 逐动作定位变化区域和关联控件。无需应用专用模板，详见[输入要求和结果说明](references/ui-graph.md#template-free-change-recognition)。

功能清单、验证边界和未完成工作见[能力地图](references/capability-map.md)。当前对齐主流程使用 Node；已退役的 Python 聚合入口和平台同步入口不属于运行链路。

生成目标重点维护 **Vue 3、React**；其他现有框架生成器保留代码并冻结扩展。**HTMX + Alpine.js** 为当前实验重点，见[维护范围](references/codegen.md#output-targets-and-maintenance-scope)与[实现设计](references/htmx-alpine.md)。HTMX 生成器尚未实现。

使用 Web 技术复现界面与应用的工具包和说明书，维护工具、脚本、skill 方法论、经验、开发流程和测试手段。外部 agent 与工作流调用本工具包，并负责调度；目标工程的后端接入及单应用交付纳入方法与工具扩展范围。

不要求跟随参考自己的技术栈。当前可执行核心是浏览器取样与对齐；手机/桌面参考采集及封装交付属于未来方向。职责、逐区域实现与交接格式见[应用复现](references/application-reproduction.md)。仓库和 skill 标识暂不改名。

**先测量状态，再提取证据、生成或对齐代码。** 快照引擎用于保存可本地复查的参考；已有前端可直接进入配对测量。登录、接口和交互状态均需先验证保真。

> 📚 **示例项目见 [webclone-examples](https://github.com/chentianxiong123/webclone-examples)** —— 百度翻译、B 站首页等真实复刻案例。

---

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

## 架构

```
外部调用方：人 / agent / 工作流系统
    │ 任务范围、参考证据、目标工程
    ▼
webclone-skill：工具 + 脚本 + 说明书
    ├─ 观察：浏览器取样、快照、DOM/CSS 提取
    ├─ 实现：源码生成工具、模板与开发方法
    ├─ 验证：配对审计、实际看图、行为检查
    └─ 交接：产物、报告、限制及实例释放归属
    ▼
目标应用：可编辑的 Web 源码 + 按需实现的后端
    │ 当前主要浏览器交付；桌面/手机封装为未来扩展
    ▼
向调用方返回结果与证据
```

---

## 项目结构

```
webclone-skill/
├─ SKILL.md                    ← Pi Agent Skill 定义（启动自动加载）
├─ README.md / README_zh.md    ← 项目文档
│
├─ apps/cli/                   ← web-clone CLI 引擎
├─ packages/                   ← TypeScript monorepo
│  ├─ core/        ← 快照核心（抓取、解析、组装、转换）
│  ├─ codegen/     ← Vue/React 生成器及已冻结的其他框架
│  ├─ adapter-playwright/  ← Playwright 浏览器适配
│  ├─ adapter-puppeteer/   ← Puppeteer 浏览器适配
│  └─ adapter-common/      ← 共享工具
│
├─ scripts/
│  ├─ js/                       ← 页面与组件提取工具
│  │  ├─ extract-structure-v2.js    DOM 树 + 定位（无完整计算样式）
│  │  ├─ extract-cssom.js           完整 CSSOM 遍历
│  │  ├─ extract-states-inventory.js 交互元素清单
│  │  ├─ extract-states-capture.js  已停用，使用 scripts/audit/
│  │  ├─ extract-page-screenshot.js 全页截图
│  │  ├─ extract-page.mjs          DOM/样式/矩形、多视口与会话提取
│  │  ├─ extract-component-screenshot.js 组件截图
│  │  ├─ extract-links.js          链接提取
│  │  ├─ extract-shadow.js         Shadow DOM 遍历
│  │  ├─ extract-visual-v2.js      视觉语义分析
│  │  ├─ extract-lazy-load.js      懒加载检测
│  │  ├─ map-dom.js                DOM 映射
│  │  ├─ validate-extraction.js    提取结果校验
│  │  └─ generate-source.mjs       JSON 数据 → 独立 HTML/CSS/JS
│  ├─ python/
│  │  ├─ pixel-diff.py             像素级视觉对比（热力图）
│  │  └─ test-interactions.py     历史点击/悬浮尝试（非功能断言）
│  └─ wrappers/                    ← CLI 包装器
│
├─ references/                     ← 详细命令文档
│  ├─ snapshot.md / inspect.md / query.md
│  ├─ codegen.md / verify.md
│  └─ INSPECTION_GUIDE.md
│
└─ templates/
   └─ nextjs-clone/               ← Next.js 项目模板
```

---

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

- Node.js >= 20
- pnpm >= 9
- 默认优先复用系统 Chrome/Chromium/Edge；未发现系统浏览器或自动发现的浏览器无法启动时，回退到自动化框架自带浏览器。可用 `WEB_CLONE_BROWSER_PATH` 或 `--executable-path` 显式指定浏览器。
- Python 3（pixel-diff.py 用）

---

## 相关项目

- 引擎：[kkkqkx123/web-clone](https://github.com/kkkqkx123/web-clone)
- AI 提示词工程：[JCodesMore/clone-website](https://github.com/JCodesMore/ai-website-cloner-template)（已集成进 SKILL.md）
  已有前端对齐另见[测量流程](references/measurement-workflow.md)和[视觉审阅](references/visual-review.md)。`audit:zoom` 提供原生缩放取证，`audit:visual` 生成识图审阅板；几何通过不能替代实际看图。
