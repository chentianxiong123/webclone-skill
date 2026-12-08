# 目标状态验收与未完成项交接

此工具消费参考的 [C80 交互说明](region-state-interpretation.md) 和目标的 [C79 多帧材料](region-states.md)，建立显式双侧关联，记录外部执行者的视觉、几何、交互结论，导出报告与下一轮问题。不操作浏览器、不生成目标代码、不运行测试，也不调度修复任务。

源码工作区入口 C81，UNVERIFIED；运行验证 NOT_RUN。下面描述已经写入的契约，不是已执行验收的证明。机器结构见 [region-state-verification.schema.json](../contracts/region-state-verification.schema.json)。

## 输入与默认草稿

参考需要原 interaction-brief.json、其 notes 和关联材料，保留相对目录。工具从锚定 notes/材料重建说明并对比，拒绝只改生成简报的内容。目标先用现有采集器记录真实页面，再按 C79 导出独立多帧包；两侧 region ID 相同只表示声明对应，不是定位已确认。

    pnpm materials:state-verify draft --brief /tmp/task/reference-brief/interaction-brief.json --target /tmp/task/target-states --out /tmp/task/verification.json

草稿列出每参考帧的 VISUAL、GEOMETRY 项及每条内部直接操作的 INTERACTION 项，全部 NOT_RUN、criterion=null。不把参考的 PASS/COMPLETED 复制为目标结果。evidence 自动收录两侧保存的图片与记录，ref-/target- 前缀区分来源；不手改该索引和检查的 id/kind/states/transition，也不删除待测项制造“全部通过”。未请求的类型可保留 NOT_RUN 并说明范围，报告没有全站总通过结论。

## 显式关联帧和操作

填写 states 中每条 reference 对应的 target、comparability 和 reason。comparability 是 UNKNOWN / EQUIVALENT / DIFFERENT；target 未关联时必须 UNKNOWN。ID 来自两侧各自包中的状态清单，不默认同名即对应，不用 nodeRef 跨帧定位。一个目标帧不能覆盖多个参考帧；需要独立状态就独立取样。

EQUIVALENT 的 reason 写明路由含义、登录/数据状态、字体/图片就绪、滚动及缩放等条件。工具只额外比较保存的 viewport（含 DPR）与 scroll；相同不证明其他条件等价，不同则不能记录比较型 PASS/FAIL，应补采或保留 BLOCKED。原生缩放与 resize/CSS zoom 仍须区分。不同站点域名和真实本地接口按各项目约定，不要求 URL 字符串相同。

transitions 把参考内部直接边关联目标内部直接边，并说明原因。两端须与 states 映射完全对应，目标边不重复使用；不允许用跳过中间帧的假边、边界边或只有 href 的静态声明代替实际操作。

## 执行者填写结果

先按工作单执行所需检查，再填写 reviewer 的 name/model（人用 human，非视觉工具写实际工具标识）、实际看过的图片 ID inspected，以及 checks[].result：

- status：PASS / FAIL / BLOCKED / NOT_RUN，分别保持范围。
- criterion：这项实际判断的具体标准；PASS/FAIL 必填。不要用“和参考一样”代替需要确认的区域、状态与交互结果。
- reason：实际发现、阻断原因或未执行原因。
- evidence：此项使用的固定证据或几何附件 ID。NOT_RUN 留空，防止把未执行写成有执行证据。

PASS/FAIL 均要求已声明等价且实际条件匹配的目标帧、审阅者、明确判据及证据。材料缺失或条件不等价用 BLOCKED，不把不能判断冒充 FAIL。source/target 包中的条件仍是保存证据，脚本不独立确认其真实性。

| 检查类型 | PASS/FAIL 的附加证据要求 | 不证明什么 |
| --- | --- | --- |
| VISUAL | 此项每个状态均有参考和目标 IMAGE，且在 inspected 中 | 工具不能确认执行者真的看过图或判断正确；局部结论不覆盖整页 |
| GEOMETRY | 有覆盖此项参考状态的 GEOMETRY 附件 | 不从任意报告自动提取数值，不验证 locator、单位或阈值语义 |
| INTERACTION | 有映射的目标直接边及其 TARGET RECORD；PASS 还要求目标 execution=COMPLETED | 动作执行完成不等于业务成功；仍由执行者按 criterion 判断 |

GEOMETRY 附件加入 attachments，含唯一 id、kind=GEOMETRY、相对记录文件的 file、sha256、states（参考状态 ID）、locator 和 conditions。可引用现有 paired audit 的 report.json 或项目已有测量文件；保存阈值、实测差值和条件，不创建第二套测量引擎。脚本核对文件哈希与作用范围，内容解释仍由执行者负责。

一项证据不能引用检查范围外的状态或操作。视觉数字、构建成功、参考站操作成功，都不替代目标的实际证据。无法识图时只交付可完成的几何/记录检查，视觉保留 NOT_RUN；细节方法仍读[视觉审阅](visual-review.md)和[浏览器证据](evidence-contract.md)。

## 输出、修复与重采

    pnpm materials:state-verify report --record /tmp/task/verification.json --out /tmp/task/verification-report

输出目录必须不存在，包含 report.json、report.md、issues.json。退出 0 只表示导出成功；输入、文件版本、字段或引用错误退出 2。报告可含 FAIL/BLOCKED/NOT_RUN；不因命令退出 0 宣称验收通过。

report.json 按三种检查类型分别统计四种结果，保留判据、双侧映射、审阅声明、文件版本和重新计算的相对 evidence 路径。没有整体 PASS 分数、平均相似度或全站结论。工具不复制图片和附件，保留整个任务目录关系；嵌入原条件的旧路径仍是溯源记录。

issues.json 的 openChecks 保留所有非 PASS 项及下一步建议，引用同目录 report.json 读取完整证据；sourceGaps、sourceUnconfirmed 分别保留参考材料缺口、假设和问题。它们不自动分配 agent，不推断根因，也不因目标通过而改写参考事实。

主 agent 依据问题把补采、解读或修复交回对应区域；实现者按归属修改源码，重新采集目标并导出新的多帧包、验收草稿与报告。旧输入或目标版本变化时不能改锚点沿用旧结论。通过新报告关闭有新证据支持的问题，历史报告只读保留；脚本不执行重试或合并历史状态。

这完成的是“材料 → 解读 → 实现工作单 → 目标证据 → 验收记录 → 未完成项”的产物交接。源码实现、真实页面操作与判断由分配的执行者完成；工具不是完整站点复刻器，也没有把外部结论重新验证为机器事实。
