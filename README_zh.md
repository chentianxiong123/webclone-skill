# webclone-skill

完整功能清单、验证状态、已知断链和建设顺序见[能力地图](references/capability-map.md)。当前已验证的对齐流程不能证明所有历史脚本可串联；Python聚合器、多平台同步和部分旧包装仍有阻断。

Pi Agent Skill — AI 驱动的网页克隆。

**先测量状态，再提取证据、生成或对齐代码。** 快照引擎用于保存可本地复查的参考；已有前端可直接进入配对测量。登录、接口和交互状态均需先验证保真。

> 📚 **示例项目见 [webclone-examples](https://github.com/chentianxiong123/webclone-examples)** —— 百度翻译、B 站首页等真实复刻案例。

---

## 已有前端对齐与响应式验收

先读 [SKILL.md](SKILL.md) 和[测量工作流](references/measurement-workflow.md)。复制 [example.json](scripts/audit/example.json)，填两站 URL、唯一选择器和状态配方，再执行：

```bash
node scripts/audit/capture.mjs --config /path/audit.json --out /path/evidence/run
```

输出数字误差、同状态物理截图、JSON 报告和查看器。此路径验证视口变化及已配置的真实交互；原生缩放和真实账号分别验收。现有工具问题、已修项和下一步见[整理反馈](references/toolkit-review.md)。旧 states-capture 已停用，改走状态配方。

## 快速开始

```bash
# 安装
cd webclone-skill && pnpm install

# Agent 按 SKILL.md 选择新建克隆或已有前端对齐路径
# 一句话即可：
#   "用 clone-website skill 克隆 https://fanyi.baidu.com"
```

或者安装为 Pi Skill：

```bash
cp -r webclone-skill ~/.pi/agent/skills/clone-website
# Pi 下次启动自动加载
```

---

## 架构

```
┌─────────────────────────────────────────────────────────────┐
│                     webclone-skill                           │
│                                                              │
│  ┌──────────────┐   ┌──────────────┐   ┌────────────────┐  │
│  │  web-clone   │   │  提取脚本     │   │  AI 代码生成   │  │
│  │   引擎        │──▶│  (13 个 JS)  │──▶│                │  │
│  │              │   │              │   │  HTML / Vue    │  │
│  │ 快照 + 代理  │   │ DOM · CSS    │   │                │  │
│  └──────────────┘   │ 交互 · 状态  │   │ ← SKILL.md     │  │
│         │           └──────────────┘   │ 驱动 AI Agent   │  │
│         ▼                              └────────────────┘  │
│  ┌──────────────┐                               │            │
│  │ ./snapshot/  │                               ▼            │
│  │ 静态页面     │                         ┌───────────┐     │
│  │ 资源文件     │                         │ ./output/ │     │
│  │ server.js    │                         │ 生成的代码 │     │
│  └──────────────┘                         └───────────┘     │
│                                                              │
│  ┌────────────────────────────────────────────────────────┐ │
│  │  验证: 配对审计 + 实际识图 + 项目交互回归   │ │
│  └────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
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
│  ├─ codegen/     ← 框架代码生成（Vue/React/Angular/Svelte）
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
| 提取 | 按需选择 DOM/CSS 清单                  | 映射同语义、同层级的节点       |
| 规范 | 记录测量值、推导规则、未知值和状态     | 同时确认实际路由与源码入口     |
| 实现 | 生成或编写组件                         | 修改既有布局规则和数据流程     |
| 验证 | 配对状态测量、局部像素诊断、功能和构建 | 同上，保留原始误差和未验收范围 |

原生缩放和真实账号独立验收。提取文件数量不是完成标准，快照也不保证恢复未记录的交互或被阻断的数据。

---

## 输出选项

| 选项         | 输出                            | 适合         |
| ------------ | ------------------------------- | ------------ |
| A: 独立 HTML | 单个 `index.html` + `server.js` | 最快，零依赖 |
| B: Vue 3     | Vue 3 + TypeScript 项目         | 组件化应用   |
| C: Next.js   | Next.js 项目                    | 生产级全栈   |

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
