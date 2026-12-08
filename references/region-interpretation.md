# 区域解读与实现简报

消费[区域切片交接文件](region-slicing.md)，把视觉解读保存成可检查引用的 JSON，再单独导出实现简报。解读者可以是不同模型或人；工具不调用模型、不调度 agent、不生成页面代码。入口位于源码工作区。

## 两步使用

    pnpm materials:interpret draft --handoff /tmp/task/slices/regions/header.json --out /tmp/task/notes/header.json

生成草稿后，解读者实际打开图片，再填写 review、findings、gaps；保留 anchor 和四条 IMAGE evidence。草稿不预填观察或声称看过图。

    pnpm materials:interpret brief --notes /tmp/task/notes/header.json --out /tmp/task/briefs/header

导出 brief.json 和 brief.md。前者供程序/后续 agent 读取，后者按观察、测量、假设、问题分组供人查阅。两者由同一份填写结果生成，修改解读后使用新的输出目录重新导出，不编辑生成的简报来维护第二套结论。

草稿文件和简报目录都必须不存在，不覆盖旧版本。成功退出 0，输入/版本/文件/参数错误退出 2。可以导出仍为 NOT_RUN、含未决问题的简报，供后续补采任务使用；导出成功不等于已经完成视觉解读。

## 解读格式

顶层使用 schemaVersion: 1、operation: REGION_INTERPRETATION，另含 anchor、review、evidence、findings、gaps。[JSON Schema](../contracts/region-interpretation.schema.json)供编辑器/外部工具检查字段形状；唯一 ID、类型间引用、已声明的审图范围、文件版本等由 scripts/materials/interpretation.mjs 的 validateInterpretation 和导出过程检查。脚本不加载远程 schema，也不增加 schema 运行时依赖。

- **anchor**：handoff 为相对 notes 文件的交接 JSON 路径，配 handoffSha256、regionId、sourceSha256。工具生成，原材料换版后创建新草稿，不直接更换锚点沿用旧判断。
- **review**：status 为 NOT_RUN 或 RECORDED；后者仅表示填写了实际审图声明，绝不是 PASS。reviewer 填 name 和 model（人可填 human）；inspected 填实际打开的 IMAGE evidence ID。limitation 填模糊、遮挡、未看范围或能力限制；NOT_RUN 时必须说明原因，reviewer 为 null，inspected 留空。不要用模型名称推定图像能力。
- **evidence**：每项含唯一 id、kind、相对 notes 的 file、文件 sha256。默认 source / overview / crop / context 四张图必须保留，与原交接一致。新增浏览器测量文件用 MEASUREMENT，另填 locator（如 JSON Pointer 或 JSONL 行/字段）和 conditions（capture、视口/DPR/状态等取样条件，或指向这些条件的位置）。当前不接收第二帧图片；跨状态变化另用对应状态的解读和动作材料交接。
- **findings**：每项含唯一 id、kind、aspect、text、evidence ID 数组。kind 为 OBSERVATION / MEASUREMENT / HYPOTHESIS / QUESTION；aspect 为 LAYOUT / BACKGROUND / TYPOGRAPHY / MEDIA / DECORATION / STATE / RELATION。只写本区域相关事实；跨区域关系需回查整图。
- **gaps**：未覆盖内容，每项含 text 和 next。空数组只表示未登记，不等于范围完整。

OBSERVATION 必须引用 review.inspected 中的图片，不接受仅有测量而声称“看到”。MEASUREMENT 必须引用 MEASUREMENT evidence，并填写 measurement.value（有限数字或非空字符串）和 measurement.unit；图片估算的尺寸仍放在观察/假设里，不填成浏览器实测。HYPOTHESIS、QUESTION 必须填写 next，说明如何确认、补测或找谁获取输入。

以下是 findings 写法示意，不是本工具实际识图结果；所引证据需由解读者提供：

    {
      "id": "background-boundary",
      "kind": "OBSERVATION",
      "aspect": "BACKGROUND",
      "text": "白色背景连续延伸到区域右边界，不能只给文字容器加白底。",
      "evidence": ["context", "overview"]
    }

    {
      "id": "navigation-height",
      "kind": "MEASUREMENT",
      "aspect": "LAYOUT",
      "text": "指定状态下的导航矩形高度。",
      "evidence": ["browser-geometry"],
      "measurement": { "value": 64, "unit": "css-px" }
    }

    {
      "id": "responsive-rule",
      "kind": "HYPOTHESIS",
      "aspect": "LAYOUT",
      "text": "该区域可能有最小宽度约束；单张截图无法确认。",
      "evidence": ["overview"],
      "next": "在更窄视口补采同一状态的区域几何及祖先布局。"
    }

无法识图时保留 NOT_RUN，可填写已有测量、问题和 gaps；工具会拒绝该记录中的 OBSERVATION。无需伪造“已看图”才能交接。

## 版本、路径和检查边界

工具核对交接 JSON、原图、裁图和上下文图的哈希，导出时再次检查 notes 中所有证据文件；变化则停止，要求重新核对输入。编号整图在草稿创建时锁定哈希，之后也需一致。这是文件版本一致性，不是来源真实性；整套声明被一致修改时，工具不能证明有人真的看过图。

所有 file 路径和 anchor.handoff 相对 notes；简报中的 input、evidence 路径重新计算为相对简报目录。没有复制原材料，单独移动 notes 或 brief 会破坏关联；保留任务目录相对布局，或整体移动整个任务目录。采集条件、原图坐标、区域父级和声明的实体映射从原交接进入简报；entityMapping 保持 DECLARED_NOT_VERIFIED。scope.sourceDeclarations 原样保留交接中的来源字段，其路径仍按原交接解释，不作为简报目录下的文件链接；实际看图使用 evidence 路径。

浏览器测量文件的哈希、引用类型和 locator/conditions 字段会检查，但 locator 是否命中、数值是否来自该字段、取样条件是否可比、观察是否正确仍需审阅者核实。工具不解读任意文件、不验证图片内容、不将截图像素当 CSS 像素，不证明操作因果。

简报中的 checks 分开写文件哈希、结构、语义、目标视觉、交互结果。结构检查不会把 NOT_RUN 升成视觉通过，也不会把假设合并成已知事实。空简报可导出，但不是区域覆盖证明。

## 下游消费

实现者读 brief.json、所引裁图与整图、目标工程工作单。观察描述外观，测量只在其原条件有效，假设需确认，问题和 gaps 交回补采；单图不外推响应式规则。共享背景/容器的改动按工作单归属处理，简报不能授权覆盖路由、真实接口或文件所有权。

本工具解决“单帧解读结果怎样交接”；多帧关联说明使用独立的[跨状态解读](region-state-interpretation.md)，不自动导入或合并本工具的 notes。目标源码生成、区域与 DOM 自动映射、独立视觉验收仍在后续环节。方法见[解读提示词](../prompts/interpret.md)、[实现提示词](../prompts/implement.md)和[区域工作法](region-workflow.md)。
