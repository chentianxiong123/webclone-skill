import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const STAGING = join(ROOT, "flat-staging");
const INVENTORY = join(ROOT, "references/capability-inventory.md");
const GENERATED_AT = "2026-12-05";
const BASELINE_TAG = "pre-restructure-2026-12-05";

const excludedLocalIds = new Set(
  Array.from({ length: 13 }, (_, i) => `C${String(i + 67).padStart(2, "0")}`),
);
const excludedPathFragments = [
  "/scripts/progressive-rewrite/",
  "/scripts/progressive-rewrite/gohx/",
];

const upstreamAtoms = [
  [
    "U01",
    "单包发行与统一 CLI",
    "kkkqkx123/web-clone@74c01e2",
    "monorepo packages/apps → 单一 npm 包与 web-clone 命令",
    "partial",
    "保留现有源码能力，另评估单包发布边界",
  ],
  [
    "U02",
    "全局、项目、CLI 配置优先级",
    "kkkqkx123/web-clone@74c01e2",
    "用户配置 + web-clone.config.json + CLI → 规范化选项",
    "partial",
    "补齐优先级和运行时 schema",
  ],
  [
    "U03",
    "代理环境与显式代理适配",
    "kkkqkx123/web-clone@74c01e2",
    "HTTP_PROXY/HTTPS_PROXY 或 adapter.proxy → 浏览器/HTTP 请求",
    "partial",
    "保留显式代理与脱敏诊断",
  ],
  [
    "U04",
    "严格状态码与 HTML 体积统计",
    "kkkqkx123/web-clone@74c01e2",
    "快照响应 → 2xx 门禁、htmlBytes 与资源统计",
    "missing",
    "加入结果 schema 和失败退出语义",
  ],
  [
    "U05",
    "浏览器环境检测与安装门禁",
    "kkkqkx123/web-clone@74c01e2",
    "Playwright/Puppeteer 环境 → 可执行性报告",
    "missing",
    "补成独立可运行的 preflight",
  ],
  [
    "U06",
    "浏览器级 hydration 就绪流程",
    "kkkqkx123/web-clone@74c01e2",
    "Page + 就绪规则 → hydrated 页面快照",
    "partial",
    "与已有 SPA detector 合并为单一契约",
  ],
  [
    "U07",
    "绝对资源路径与 URL 规范化",
    "kkkqkx123/web-clone@74c01e2",
    "HTML/CSS/JS 引用 → 可服务的本地路径",
    "partial",
    "把解析、改写和验证统一到输出阶段",
  ],
  [
    "U08",
    "可部署快照服务生成",
    "kkkqkx123/web-clone@74c01e2",
    "快照目录 + 端口/代理选项 → server.js、package.json、启动脚本",
    "partial",
    "保留静态服务与可选代理，记录风险",
  ],
  [
    "U09",
    "多 URL 隔离输出",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "多个目标 URL → 独立路由、研究、组件、素材和下载器空间",
    "missing",
    "纳入任务 manifest，禁止输出互相覆盖",
  ],
  [
    "U10",
    "多源、查询串与 fragment 路由命名空间",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "origin/path/query/fragment → 冲突安全的输出命名",
    "missing",
    "与本地 canonical route 计划合并",
  ],
  [
    "U11",
    "保留既有页面并隔离新增路由",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "已有工程 + 新目标 → 增量页面与资源",
    "missing",
    "作为现有应用接入的默认约束",
  ],
  [
    "U12",
    "单一 canonical Skill 与薄平台桥接",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "一份工作流 → Codex/Claude/Cursor 等入口",
    "partial",
    "保留一个维护源，退出复制同步链",
  ],
  [
    "U13",
    "研究包：page brief、asset map、inspection evidence",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "目标页面 → 可追溯研究资料",
    "partial",
    "只保留必要证据，不强制大量文书",
  ],
  [
    "U14",
    "先完整实现再配对修复",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "观察样本 + 页面目标 → 首轮实现 → 配对修正",
    "missing",
    "作为流程选择，不固定 agent 数",
  ],
  [
    "U15",
    "状态化共享组件契约",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "多状态观察 → 组件 props、状态和行为范围",
    "partial",
    "将状态证据写入组件 brief",
  ],
  [
    "U16",
    "真实 wheel、touch、keyboard、pointer 输入",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "真实输入 → 可验证交互状态",
    "partial",
    "补充当前动作配方的缺口",
  ],
  [
    "U17",
    "字体、currentSrc、SVG defs、视频素材健康",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "资源引用与响应 → 可用素材清单和异常",
    "missing",
    "加入资源健康检查，不只看 HTTP 200",
  ],
  [
    "U18",
    "动画、sticky、scroll reveal 与 pin 状态取证",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "滚动/时间/状态 → 动画行为样本",
    "missing",
    "按页面需要启用，不能强加动画库",
  ],
  [
    "U19",
    "完整共享基础与真实源文件优先",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "字体、路由、素材、共享组件 → 一致的应用基础",
    "partial",
    "提升为跨页面前置检查",
  ],
  [
    "U20",
    "路由实际验证与多页面覆盖",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "页面清单 → 可访问路由与覆盖报告",
    "missing",
    "与页面/状态 manifest 合并",
  ],
  [
    "U21",
    "模板工程 check 门禁与容器健康检查",
    "JCodesMore/ai-website-cloner-template@14085f8",
    "lint + typecheck + build + container → 工程门禁",
    "partial",
    "只吸收通用门禁，不绑定 Next.js",
  ],
  [
    "U22",
    "本地快照转换为可编辑工程",
    "kkkqkx123/web-clone@74c01e2",
    "现有 bundle → 组件、样式、框架草稿",
    "partial",
    "保留转换入口，明确草稿不可直接验收",
  ],
];

const mybilibiliAtoms = [
  [
    "M01",
    "canonical route 与旧路由 alias 守卫",
    "桌面/mybilibili/文档/mybilibili-本机路由与B站路由对比.md",
    "真实路由清单 + 旧地址 → canonical map、残留检测",
    "keep",
    "工程方法；不读取视觉资料",
  ],
  [
    "M02",
    "按真实页面路由管理覆盖范围",
    "桌面/mybilibili/文档/mybilibili-B站全站页面路由清单.md",
    "板块路由表 → 页面/状态覆盖清单",
    "keep",
    "页面级验收入口",
  ],
  [
    "M03",
    "Playwright API 拦截的稳定状态测试",
    "桌面/mybilibili/文档/mybilibili-项目交接文档.md",
    "page.route /api/* → 成功、空态、错误、重试样本",
    "keep",
    "前端对齐优先 mock，不要求启动完整后端",
  ],
  [
    "M04",
    "登录面板状态矩阵与无意请求检查",
    "桌面/mybilibili/登录面板-2026-12-05/README.md",
    "模式/区号/关闭/提交 → 状态断言和请求计数",
    "keep",
    "只吸收交互测试方法",
  ],
  [
    "M05",
    "独立登录态浏览器副本",
    "桌面/mybilibili/文档/mybilibili-项目交接文档.md",
    "独立 CDP/登录态副本 → 跨域页面观察",
    "keep",
    "凭据和 storage state 不进源码",
  ],
  [
    "M06",
    "真实 URL、接口模式和数据 schema 记录",
    "桌面/mybilibili/文档/mybilibili-B站全站页面路由清单.md",
    "参考页面 → 稳定 URL、接口、schema 记录",
    "keep",
    "记录证据，不把抓取成功当实现完成",
  ],
  [
    "M07",
    "mock-first 与全栈联调分层",
    "桌面/mybilibili/文档/mybilibili-项目交接文档.md",
    "任务类型 → mock 浏览器验收或真实全栈联调",
    "keep",
    "减少无关基础设施干扰",
  ],
  [
    "M08",
    "实现、测试、未测、不可验证四态分离",
    "桌面/mybilibili/文档/mybilibili-未测清单与支付对接规划.md",
    "工作结果 → 证据等级、风险和下一步",
    "keep",
    "禁止把配置存在写成运行通过",
  ],
  [
    "M09",
    "Vitest、类型检查、构建和架构门禁组合",
    "桌面/mybilibili/文档/mybilibili-项目交接文档.md",
    "代码变更 → 测试/类型/构建/门禁证据",
    "keep",
    "门禁按项目实际技术栈选择",
  ],
  [
    "M10",
    "Compose 健康端点、构建日志和部署渲染核对",
    "桌面/mybilibili/文档/mybilibili-能力缺口盘点与补齐计划.md",
    "Compose/Kustomize/health → 可复现运行证据",
    "keep",
    "部署验证与页面验证分开",
  ],
  [
    "M11",
    "真实数据与不可伪造边界",
    "桌面/mybilibili/文档/mybilibili-未测清单与支付对接规划.md",
    "缺失后端能力 → 空态/不可用状态和记录",
    "keep",
    "不编造数量、权益、二维码或交易结果",
  ],
  [
    "M12",
    "交接文档、基线 tag 与历史锚点",
    "桌面/mybilibili/文档/mybilibili-项目交接文档.md",
    "提交/tag/环境 → 可接手的状态快照",
    "keep",
    "保留版本和验证边界",
  ],
  [
    "M13",
    "真实环境未测项风险表",
    "桌面/mybilibili/文档/mybilibili-未测清单与支付对接规划.md",
    "验证计划 → P0/P1/P2 风险与复现命令",
    "keep",
    "测试等级与风险分开管理",
  ],
  [
    "M14",
    "跨域/外部板块接入先做路由和数据边界",
    "桌面/mybilibili/文档/mybilibili-B站全站页面路由清单.md",
    "外部板块 → route、接口和本地实现边界",
    "keep",
    "不因官方链接存在就假设已实现",
  ],
];

function walk(dir) {
  const result = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      [".git", "node_modules", "dist", ".turbo", "flat-staging"].includes(
        entry.name,
      )
    )
      continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) result.push(...walk(path));
    else result.push(path);
  }
  return result;
}

function slug(value) {
  return value
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function parseLocalAtoms(includeExcluded = false) {
  const text = readFileSync(INVENTORY, "utf8");
  const atoms = [];
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(
      /^\| (C\d{2}) \| (.*?) \| (.*?) \| (.*?) \| (.*?) \|$/,
    );
    if (!match) continue;
    const [, id, title, carrier, io, state] = match;
    if (excludedLocalIds.has(id) && !includeExcluded) continue;
    const recommendation = state.includes("阻断")
      ? "repair-or-retire"
      : state.includes("历史实验") ||
          state.includes("实验") ||
          state.includes("已退役")
        ? "review-before-keep"
        : "keep-as-candidate";
    atoms.push({
      id: `local.${id.toLowerCase()}`,
      source: "local",
      sourceId: id,
      title,
      carrier,
      inputOutput: io,
      status: state,
      recommendation,
    });
  }
  return atoms;
}

function writeFile(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function atomMarkdown(atom) {
  const lines = [
    "---",
    `id: ${atom.id}`,
    `origin: ${atom.source}`,
    `title: ${atom.title}`,
    `status: ${atom.status}`,
    `recommendation: ${atom.recommendation}`,
    `source: ${atom.carrier || atom.sourcePath || atom.sourceRef || "see manifest"}`,
    "---",
    "",
    `# ${atom.title}`,
    "",
    `- 来源：${atom.carrier || atom.sourceRef || atom.sourcePath}`,
    `- 输入 → 输出：${atom.inputOutput || atom.io}`,
    `- 当前状态：${atom.status}`,
    `- 平铺处理：${atom.recommendation}`,
    "",
    "这是扁平化资料层中的原子条目。它记录能力边界和来源，不代表已完成合入、运行验证或未来架构决定。",
    "",
  ];
  if (atom.note) lines.push(`- 备注：${atom.note}`, "");
  return lines.join("\n");
}

function main() {
  rmSync(STAGING, { recursive: true, force: true });
  mkdirSync(STAGING, { recursive: true });

  const allLocalAtoms = parseLocalAtoms(true);
  const localAtoms = allLocalAtoms.filter(
    (atom) => !excludedLocalIds.has(atom.sourceId),
  );
  const excludedLocalAtoms = allLocalAtoms.filter((atom) =>
    excludedLocalIds.has(atom.sourceId),
  );
  const upstream = upstreamAtoms.map(
    ([id, title, sourceRef, io, status, recommendation]) => ({
      id: `upstream.${id.toLowerCase()}`,
      source: "upstream",
      sourceId: id,
      title,
      sourceRef,
      inputOutput: io,
      status,
      recommendation,
    }),
  );
  const desktop = mybilibiliAtoms.map(
    ([id, title, carrier, io, recommendation, note]) => ({
      id: `mybilibili.${id.toLowerCase()}`,
      source: "mybilibili",
      sourceId: id,
      title,
      carrier,
      inputOutput: io,
      status: "selected-method",
      recommendation,
      note,
    }),
  );
  const atoms = [...localAtoms, ...upstream, ...desktop];

  for (const atom of atoms) {
    writeFile(join(STAGING, "atoms", `${atom.id}.md`), atomMarkdown(atom));
  }

  const repoFiles = walk(ROOT);
  const artifactFiles = repoFiles.filter((path) => {
    const rel = relative(ROOT, path);
    if (rel.startsWith("flat-staging/")) return false;
    if (excludedPathFragments.some((part) => `/${rel}`.includes(part)))
      return false;
    const ext = extname(path).toLowerCase();
    if (ext === ".md") return true;
    return (
      rel.startsWith("scripts/") &&
      [".py", ".js", ".mjs", ".cjs", ".ts", ".sh"].includes(ext)
    );
  });

  const artifacts = [];
  const addArtifact = (
    path,
    origin,
    sourcePath,
    stagedPrefix,
    typeOverride,
  ) => {
    if (!existsSync(path)) return;
    const stagedName = `${stagedPrefix}__${slug(sourcePath.replaceAll("/", "__"))}`;
    const stagedPath = join(STAGING, "files", stagedName);
    cpSync(path, stagedPath);
    const content = readFileSync(path);
    artifacts.push({
      id: `file.${origin}.${String(artifacts.length + 1).padStart(3, "0")}`,
      origin,
      type:
        typeOverride ||
        (extname(path).toLowerCase() === ".md" ? "markdown" : "script"),
      sourcePath,
      stagedPath: relative(STAGING, stagedPath),
      bytes: statSync(path).size,
      sha256: createHash("sha256").update(content).digest("hex"),
    });
  };
  for (const path of artifactFiles.sort()) {
    addArtifact(path, "local", relative(ROOT, path), "local");
  }

  const upstreamRoot = "/home/a1/桌面/webclone-skill/上游核对-2026-12-05";
  const upstreamFiles = [
    "web-clone/README_zh.md",
    "web-clone/CHANGELOG.md",
    "template/AGENTS.md",
    "template/CHANGELOG.md",
  ];
  for (const rel of upstreamFiles) {
    addArtifact(join(upstreamRoot, rel), "upstream", rel, "upstream");
  }

  const engineSourcePaths = repoFiles
    .filter((path) => {
      const rel = relative(ROOT, path);
      if (!(rel.startsWith("apps/") || rel.startsWith("packages/")))
        return false;
      return [".ts", ".tsx", ".js", ".mjs", ".cjs"].includes(
        extname(path).toLowerCase(),
      );
    })
    .sort();
  for (const path of engineSourcePaths) {
    const rel = relative(ROOT, path);
    const type =
      rel.includes("/__tests__/") || rel.includes("/tests/")
        ? "test-source"
        : "engine-source";
    addArtifact(path, "local", rel, "local", type);
  }
  const engineSourceFiles = engineSourcePaths.map((path) => ({
    sourcePath: relative(ROOT, path),
    type: "engine-source",
    bytes: statSync(path).size,
  }));

  const exclusions = [
    {
      pattern: "scripts/progressive-rewrite/**",
      reason:
        "用户明确舍弃 HTMX/Go 渐进式重写路线；原文件保留但不进入新平铺资料层。",
    },
    {
      pattern: "scripts/progressive-rewrite/gohx/**",
      reason: "Go 实验入口排除。",
    },
    {
      pattern:
        "/home/a1/桌面/mybilibili/** 的识图、截图审阅、像素差、精度对齐文档和产物",
      reason: "用户明确排除旧工作目录的视觉/精度资料。",
    },
    {
      pattern: "Go/HTMX 相关言论和实验",
      reason: "不纳入未来 Skill 能力候选。",
    },
  ];

  const manifest = {
    schemaVersion: 1,
    generatedAt: GENERATED_AT,
    baselineTag: BASELINE_TAG,
    purpose:
      "Non-destructive flat staging of local, upstream and selected engineering methods.",
    sourceRoots: {
      local: ".",
      upstreamArchive: "/home/a1/桌面/webclone-skill/上游核对-2026-12-05",
      legacyWorkspace: "/home/a1/桌面/mybilibili",
    },
    runtimeDirection: {
      primary: "typescript",
      optional: "python-file-tools",
      excluded: ["go", "htmx"],
    },
    exclusions,
    excludedCapabilities: excludedLocalAtoms.map((atom) => ({
      id: atom.sourceId,
      title: atom.title,
      source: atom.carrier,
      reason: "HTMX/Go 渐进式重写历史路线，按用户要求不进入新平铺能力层。",
    })),
    counts: {
      localAtoms: localAtoms.length,
      upstreamAtoms: upstream.length,
      mybilibiliAtoms: desktop.length,
      artifacts: artifacts.length,
      engineSourceFiles: engineSourceFiles.length,
    },
    atoms,
    artifacts,
    engineSourceFiles,
  };

  writeFile(
    join(STAGING, "flat-manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  writeFile(
    join(STAGING, "atoms", "INDEX.md"),
    [
      "# 原子能力索引",
      "",
      `生成日期：${GENERATED_AT}。共 ${atoms.length} 个条目：本地 ${localAtoms.length}、上游 ${upstream.length}、mybilibili 工程方法 ${desktop.length}。`,
      "",
      "| ID | 来源 | 原子能力 | 状态 | 处理建议 |",
      "| --- | --- | --- | --- | --- |",
      ...atoms.map(
        (a) =>
          `| [${a.id}](./${a.id}.md) | ${a.source} | ${a.title} | ${a.status} | ${a.recommendation} |`,
      ),
      "",
    ].join("\n"),
  );

  writeFile(
    join(STAGING, "scripts-index.md"),
    [
      "# 扁平源码与 Markdown 索引",
      "",
      "这里是可追溯的脚本、Markdown 与引擎源码平铺副本；原始路径仍写在 manifest 中，原入口未被改写。",
      "",
      "| ID | 类型 | 原始路径 | 平铺副本 | SHA-256 前 12 位 |",
      "| --- | --- | --- | --- | --- |",
      ...artifacts.map(
        (a) =>
          `| ${a.id} | ${a.type} | \`${a.sourcePath}\` | \`${a.stagedPath}\` | \`${a.sha256.slice(0, 12)}\` |`,
      ),
      "",
    ].join("\n"),
  );

  writeFile(
    join(STAGING, "engine-source-index.md"),
    [
      "# 引擎源码索引",
      "",
      `apps/ 与 packages/ 下共 ${engineSourceFiles.length} 个 TypeScript/JavaScript 源文件。它们在 files/ 中保留平铺副本，但不改变原始执行入口；能力拆分见 atoms，原始源码路径见下表和 manifest。`,
      "",
      "| 原始路径 | 类型 | 字节数 |",
      "| --- | --- | --- |",
      ...engineSourceFiles.map(
        (f) => `| \`${f.sourcePath}\` | ${f.type} | ${f.bytes} |`,
      ),
      "",
    ].join("\n"),
  );

  writeFile(
    join(STAGING, "mybilibili-methods-index.md"),
    [
      "# mybilibili 工程方法索引",
      "",
      "这里只登记从旧工作目录筛选出的工程方法；没有复制识图、截图审阅、像素差或精度对齐资料。每项的详细原子条目在 `atoms/mybilibili.*.md`。",
      "",
      "| ID | 方法 | 来源 |",
      "| --- | --- | --- |",
      ...desktop.map(
        (a) =>
          `| [${a.id}](./atoms/${a.id}.md) | ${a.title} | \`${a.carrier}\` |`,
      ),
      "",
    ].join("\n"),
  );

  writeFile(
    join(STAGING, "README.md"),
    [
      "# Flat staging：扁平化资料层",
      "",
      `生成日期：${GENERATED_AT}。基线 tag：${BASELINE_TAG}。`,
      "",
      "这一层先把能力、脚本和 Markdown 打散，供下一阶段重新组合；它不替换现有入口，也不把历史实验自动变成新架构。",
      "",
      "## 内容",
      "",
      "- `flat-manifest.json`：统一机器清单，记录来源、输入、输出、状态、建议和排除项。",
      "- `atoms/`：每项能力一个原子条目；local 是本地基线，upstream 是两个上游补充，mybilibili 是筛选后的工程方法。",
      "- `files/`：本项目脚本、Markdown、引擎源码，以及固定上游参考文档的扁平副本，名称带来源和原始路径。",
      "- `scripts-index.md`：脚本/Markdown/源码文件索引；`engine-source-index.md`：apps/packages 源码索引。",
      "",
      "## 取舍",
      "",
      "- 先平铺，后整理；不在这一阶段删除或重写原始源码。",
      "- TypeScript 是浏览器、CDP、CLI、编排和契约的主运行时；Python 只作为文件级工具候选。",
      "- Go、HTMX 渐进式重写及旧工作目录中的识图/像素精度资料不进入候选层。",
      "- mybilibili 只吸收路由、状态、mock、门禁、交接和运行验证方法，不吸收视觉结论。",
      "",
      "下一阶段应基于 manifest 给原子能力定义稳定契约，再决定合并、改写、退出和新的入口。",
      "",
    ].join("\n"),
  );

  console.log(JSON.stringify(manifest.counts));
}

main();
