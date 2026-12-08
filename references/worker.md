# 子 agent：只加载本次任务需要的知识

读根 SKILL.md 的共享约定、收到的工作单、本页的对应行和选定任务提示词。无需通读主 agent 的规划、上游迁移历史和其他任务手册。遇到范围、条件或输入缺失，返回具体问题和已有结果；可继续不依赖缺失信息的工作。

## 任务与最小阅读范围

| 任务 | 提示词 | 按需读取的方法/工具 |
| --- | --- | --- |
| 视觉分区 | [partition](../prompts/partition.md) | [视觉审阅](visual-review.md)的材料解读与能力边界；[区域环节](region-workflow.md)的交接字段 |
| 基线/区域取样 | [sample](../prompts/sample.md) | [材料采集](materials.md)；已有整图与候选框时读[单侧切片](region-slicing.md)；交接局部结构读[区域子集](region-subset.md)；需要本地参考才读[snapshot](snapshot.md)；具体定位查询可读[inspect](inspect.md)、[query](query.md) |
| 局部视觉解读 | [interpret](../prompts/interpret.md) | [视觉审阅](visual-review.md)；结构化结果用[区域解读](region-interpretation.md)；已保存材料的读取方式见[materials](materials.md) |
| 局部源码实现 | [implement](../prompts/implement.md) | 目标项目自身说明；[测量](measurement-workflow.md)；仅需要生成器时读[codegen](codegen.md)、[Vue](build-vue.md)或[实验路线](htmx-alpine.md) |
| 整体拼装 | [assemble](../prompts/assemble.md) | [区域关系](region-workflow.md)；[测量](measurement-workflow.md)；多路由任务才读[multi-page](multi-page-build.md) |
| 视觉/几何/交互验收 | [verify](../prompts/verify.md) | 指定检查类型对应的[视觉](visual-review.md)、[浏览器检查](evidence-contract.md)、[verify](verify.md) |

已有多帧区域材料时，取样任务按需读[跨状态交接](region-states.md)，解读或消费交互说明时读[跨状态解读](region-state-interpretation.md)；单帧任务无需加载。

有参考交互说明与目标多帧包的验收任务，或消费其未完成项的修复任务，按需读[目标状态验收](region-state-verification.md)。报告工具只整理外部实际检查的结论，不承担检查执行。

同一执行者可以先后领取不同任务；每次以明确输入和交付范围为准，不自动接管后续任务。视觉分区和局部解读有不同输出，整体拼装和整体验收也分开；不把它们合成一个“看图直到做完网站”的提示词。

## 执行与返回

材料命令可用[简单入口](lightweight-toolkit.md)直接执行，不要求 pnpm 或全局安装；只有采集/切图需要额外依赖。采集先复用现有 Playwright 和系统浏览器；工作单提供 CDP 地址时，连接已有目标标签页，不另开浏览器、不关闭借用会话。先确认工作单的工具目录、证据目录和实际 cwd，不为读取 JSON 安装整套快照引擎。

按工作单给出的来源、状态、区域及输入版本执行。只修改被分配的输出文件；共享文件或浏览器状态的使用必须符合声明的归属。定位事实、截图观察、布局假设分别记，无法辨认的细节交回而不是猜一个 PASS。

返回[工作单](../prompts/work-order.md)规定的产物、结果和缺口。工具/验收输出引用实际路径和命令；视觉结论记录实际所看图片及审阅者。释放自己创建的实例，不关闭借用的页面或别人持有的服务。完成本次职责后交接，由主 agent 决定后续。
