# 前端克隆全流程：断点根因与闭环边界

2026-12-05。用于理解、修复或扩展工具链；日常页面对齐仍从 [measurement-workflow.md](measurement-workflow.md) 开始。能力范围见 [capability-map.md](capability-map.md)。本次调查要回答：为什么工具各自存在，组合后却不能可靠完成页面复刻？

## 结论和历史证据

主因是迁移只替换了被调用脚本，没有同步调用方、输出契约及验收方式。不是 Python 和 Node 语言本身不兼容，也不是给 Node 升级或去掉 import 就能解决。

| 提交 | 实际变化 | 对调用链的影响 |
| --- | --- | --- |
| `4ace268`，2026-05-26 | scripts/js 保存可注入浏览器的函数体；Python 包成函数交给 page.evaluate | 原执行方式与当时脚本形式对应；不代表旧版所有功能正确 |
| `4e9aa9e`，2026-08-19 | 同名12个 JS 改为独立 Node CLI：shebang、import、启动浏览器、进程参数、写文件；多个返回格式也变了 | extractor.py 未同步修改，仍把这些文件注入浏览器 |
| `7eb88d4`，2026-08-19 | 清理一批历史文档、测试和辅助文件 | 还留下指向缺失文件的命令；详见能力地图 |

可在仓库重查：

```bash
git show --stat 4e9aa9e -- scripts/js scripts/extractor.py
git diff 4e9aa9e^ 4e9aa9e -- scripts/extractor.py
git log --oneline -- scripts/extractor.py
git show 4ace268:scripts/js/extract-structure-v2.js
```

第二条没有改动输出；extractor.py 的历史只有初始提交。上述证据说明迁移范围，不推测当时作者的意图。

## 实际有三条主链，不能按名字直接串联

```mermaid
flowchart TD
  R[可信参考与页面状态] --> A[配对审计与实际看图]
  A --> M[模型建立节点映射与布局假设]
  M --> I[在目标工程实现或修正]
  I --> T[运行目标工程与功能检查]
  T --> A
  A --> D[按范围交接规则与证据]
  R -. 可选 .-> S[TypeScript HTML与资源快照]
  S --> C[DOM CSS JS分析生成ComponentSpec]
  C --> G[框架组件和工程草稿]
  G -. 人工接入和构建仍必需 .-> I
  R -. 历史入口 .-> P[Python聚合与边界识别]
  P --> B[执行及字段契约阻断]
```

1. **TypeScript 快照/转换链**：CLI → assembler → converter → DOM/CSS/JS 分析 → ComponentSpec Map → assembleConvert/codegen。输入是 HTML、CSS、JS；输出是组件模板、样式、逻辑草稿、manifest、组件树及可选工程草稿。它没有读取 Python extraction JSON、视觉边界 JSON 或 audit report 的通用适配层。
2. **历史 Python 聚合链**：extractor → 浏览器采集/CDP → extraction JSON → component_package；视觉边界 → map_dom → crops/骨架另有分支。默认路径已有执行阻断；绕过后还存在字段错误和占位产物。
3. **审计修正链**：audit spec → 同状态浏览器动作 → 样本/截图 → compare 与视觉审阅 → 模型诊断和源码修改 → 复验。该链可以服务已有项目，也能验收新工程；它不自动生成业务实现。

scripts/js/generate-source.mjs 是站点专用实验，不构成连接上面三条链的通用转换器。skill 是模型执行这些任务的入口，存在人工/模型推理环节是合理设计；问题在于把尚未连接的环节描述成已经自动打通。

## 不兼容发生在哪些边界

| 边界 | 实际证据 | 为什么只修调用方式不够 |
| --- | --- | --- |
| 运行环境 | extractor.run_eval 将完整 Node 文件包进浏览器函数；5个采集/校验入口均报 SyntaxError；map_dom 同类失败 | 浏览器没有 Node fs/process；应分开浏览器采集函数与宿主编排 |
| 页面和会话 | Python 在一个 Page 采样；当前独立 JS 各自新开浏览器，固定1280×720，Python默认1440×900 | 改成 subprocess 会丢失现有登录、浮层、滚动、视口及瞬时数据；URL相同不代表状态相同 |
| 结构 | 旧输出有 structure/contentInventory/textNodes 等；当前 structure CLI 返回根 DOM 节点 | 旧消费者读不到对应字段；不能用改键名恢复已经不再采集的语义 |
| 视觉与交互 | 旧 visual 是含 typography/images 等的对象，当前为按钮条目数组；旧 inventory 是 candidates 对象且有 cssSelector/xpath/baseStyles，当前为数组且缺这些字段 | 包装成对象也不能补回唯一定位和基线样式；候选清单不等于动作执行结果 |
| CSS | 当前 CSSOM 是 stylesheets[].rules[].properties；component_package 读每个 stylesheet 的 selector/cssText | 数据成功写盘后仍得到空的样式索引或统计 |
| 视觉边界映射 | Python 期待 mapDomComponents(boundaries)，当前 map-dom.js 不再提供该函数，算法及输出改成DOM包含关系 | DOM自身包含关系不等价于截图边界与DOM的对应关系 |
| CDP 交接 | 真实20px/700字体被打包为 none/transform-origin 字符串；读的是样式槽7/8，实际字号/字重在25/26 | 位置信息存在也可能语义损坏；应按快照携带的样式名表解码，不能另写一套索引 |
| 交接文件 | 单视口包 manifest 列出未写入的 viewport_diffs.json；lineText仍是占位符 | 文件清单存在不代表文件齐全或内容真实，多视口差异也不能只写说明文字 |
| 错误传播 | run_eval 异常变成普通字典，聚合仍可写出JSON；当前 validator 对空对象报告0错误、PASSED、exit0 | 下游可能把“缺数据”当成“没有差异”；边界需要必填语义校验和失败退出 |
| 像素比较 | boundary pipeline 导入 pixel_diff，实际文件名 pixel-diff.py；另有两份不一致实现 | 模块入口和指标都需要迁移，不能把修正后的另一份脚本当成旧调用方已经修好 |
| 骨架/测试 | skeleton 依赖 components，extractor不产出该字段；生成测试内 expect(true).toBe(true) | 零组件、空盒子、恒真测试均不能证明克隆完成；占位测试应保持未执行状态 |

历史函数在同一受控 Page 内执行，确实返回旧消费者要求的对象和边界映射；这是迁移断点的对照证据，**不是建议恢复整套历史代码**。旧状态采集本身已有伪 hover 问题。

## 本次实际走通与实际失败的范围

全部证据在本机 `/home/a1/桌面/webclone-skill/闭环追踪-2026-12-05/`，原始图片、日志和临时页面不进入源码仓库。环境：Node26.5.0、Python3.13.5、Playwright1.58.2、Chrome150.0.7871.128、Linux。未启动业务服务或修改业务 Compose。

### 修正链：有界通过

使用无外部资源的受控页面，经 route.fulfill 提供给浏览器；参考与待修页面初始结构相同，只把待修父容器 max-width 从1200改为1100。这个实验验证诊断与复验流程，不验证从未知网站自动生成。

1. 1440×900 默认/真实hover并移入面板/滚动400：首次审计 FAIL。
2. 从报告读父容器 max-width 与原始坐标，修正父约束一处；没有分别偏移各个子节点。
3. 重跑1440×900，加入未用于修正的1280×800、1100×720、850×700；共12组配置检查 PASS，12对截图全尺寸逐像素一致。850px实际换为两列。
4. 实际打开整体对照、1:1面板裁图和窄屏滚动图；视觉审阅记录只给看过的5组样本结论，其余保持 NOT_RUN。没有因像素一致自动填写全部识图结论。

证据：probe.py/probe.log/report.json 为兼容性实验；loop.mjs/loop.log 为修正及生成实验；diagnosis.json、before/report.json、after/report.json、pixels.json、visual-after/visual-review.json 为修正决策及复验。此处 report.json 位于桌面证据根，勿与 after/report.json 混淆。

### 生成链：文件生成完成，工程构建阻断

将同一参考保存为本地 bundle，实际调用 core 公共 convertLocalSnapshot，选 Vue、generateDrafts。得到2个低置信度组件及工程草稿；随后实际执行 npm run build，exit1：Missing script: build。

源码 writeApplicationDrafts 当前只写 name/version/type，既无依赖也无scripts；src 下只有 App.vue/main.js，组件需要另行接入。生成 App 导入 nav/nav.vue、main/main.vue，而组件实际文件为 Nav.vue、Main.vue；模板还用了与HTML标签同名的小写组件。这些都是工程接入必须处理的事实。全局文件仅包含部分规则；不能因生成了局部 style.css 就认定所有子节点样式和媒体规则已经保留。后续视觉/交互验收未运行，不能用前面手工修正页面的 PASS 代替生成结果的验收。

证据：generated/components/、generation-result.json、draft-build.log、draft-build-result.json。未为掩盖问题而给这份草稿临时补依赖、复制组件，再宣称原生成器闭环成功。

已有包构建和组件生成单测通过，测的是工具自身及指定输出，不包含“新生成工程安装→构建→运行→配对审计”的保证。这解释了为什么先前单测全绿仍会有这些断点。

## 能用于真实工作的闭环

| 阶段 | 必须交接的事实 | 进入下一步的条件 |
| --- | --- | --- |
| 范围/参考 | 页面URL与本地路由对应、目标源码入口、登录/数据状态、需要的交互 | 确认实际页面；错误页、不同浮层不能作同状态参考 |
| 看图/取样 | 原图、视口/DPR/滚动/缩放方式、资源就绪、语义节点及共同祖先 | 证据可比；动态数据差异单列，不冒充样式错误 |
| 规则推断 | 整体视觉观察、原始与相对误差、候选CSS来源、布局假设及不确定值 | 知道改哪个约束，保留独立尺寸用于证伪；来源候选不当最终层叠赢家 |
| 实现 | 目标工程中的组件、样式、路由、真实数据/API/素材对应 | 可实际运行；新建可用草稿辅助，已有工程沿用其环境 |
| 自动复验 | 原失败case及未参与推断的case，动作后的可见性与目的地址 | 配置项通过且无未解释原始误差；缺节点不能通过 |
| 视觉/功能验收 | 整体与局部实际看图、交互连续性、业务状态、必要构建检查 | 几何、视觉、交互、业务、构建分别给结论；范围外保持NOT_RUN |
| 回流 | 问题→证据→布局规则→改动→复验命令、已知差异与剩余覆盖 | 更新任务记录与可复用规则；不把临时像素常量泛化为全局规定 |

弱模型需要的是可定位的问题，而不是更多无结构JSON。每个问题至少能回答：哪条路由/状态/尺寸、哪个节点/祖先、对应哪张图、差多少、观察到了什么、假设是什么、改动在哪、怎样重测。图像判断不足时交接原图和裁图；绝不把缺少识图能力转换成视觉PASS。

## 代码修复顺序与完成判据

本次完成根因追踪、实测和文档纠偏；下列代码改造尚未完成。

1. **先消除假成功。** 旧入口缺少必填数据就失败；错误字典不能混作采集结果；零组件和恒真测试不能进入通过统计。用真实失败输入验证非零退出及明确阶段。
2. **确定主入口与状态所有者。** 默认保留审计修正链；如继续维护Python，就从Node CLI拆出可在既有Page执行的纯采集函数，或建立显式同会话适配。不要靠另开浏览器掩盖调用问题。
3. **按消费者逐条修交接。** DOM/视觉/CSS/交互/CDP/图片各写清生产者和消费者、schema版本、坐标单位、节点身份、页面状态、缺失语义；跨版本显式转换并验证，不能静默补空数组。audit spec.version只约束当前审计配置，不能代表全工具格式已经统一。
4. **生成链验收独立补齐。** 先选择一种框架，以一个小型授权样本验证依赖/scripts、入口/组件命名与复制、样式及媒体规则、实际构建、运行、交互，再把运行结果接入同一审计配置。成功后再扩展框架；本次只证实Vue草稿阻断，不概括其他框架结果。
5. **分发和自检最后也要实跑。** 修复缺失命令/包装路径后，从新目录按skill入口发现并执行；区分必需浏览器依赖与可选X11/API依赖。当前未完成这一步，也未做弱模型独立演练。

修复的终点不是“脚本不报语法错”，而是一次任务的输入状态可追溯、阶段产物可消费、失败会传播、实现可运行、差异能修正且结果经过独立复验。真实网站登录、动态接口、原生缩放、安装分发仍要各自取证，受控样本不能代替。

## 2026-12-06 follow-up: bounded Node replacement for C40

The incompatible `scripts/extractor.py` aggregate entrypoint has been retired. C40 now points to `scripts/js/extract-page.mjs`, which supports URL capture, optional Playwright storage-state loading, reuse of an already prepared Playwright `Page`, selected computed styles, bounded DOM structure, viewport screenshots, and multi-viewport capture. The browser integration suite passes against a local fixture, including session reuse, viewport restoration, and storage-state handling.

This does not reconnect the historical consumers: the new result is not the `component_package.py` input schema. CDP snapshots, network resource harvesting, CSSOM/Shadow DOM collection, lazy-load triggering, and interaction-state diffs remain separate or unmigrated. C40 is therefore recorded as `PARTIAL`; no full clone pipeline is claimed.
