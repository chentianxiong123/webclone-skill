# 区域跨状态材料交接

把同一区域在多帧中的原图、结构、已保存实体观察、可选区域子集和原操作记录放在一起，交给后续解读或实现。此工具只整理原材料，不操作浏览器、不调用模型、不生成目标源码，也不执行源站 JS。

实现位于源码工作区，尚未进入发行 CLI。当前能力 C79 为 UNVERIFIED；运行、搬移与集成验证均未执行，不能把已有代码当作运行通过。

## 建立与填写计划

输入是同一个 v1 资料包及其中已存在的 capture。需要新状态时，先独立补采；没有任何 capture 的包不能建计划。不跨多个包推断同一个组件。

```sh
pnpm materials:states draft \
  --bundle /tmp/task/materials --region account \
  --out /tmp/task/state-plan.json
```

草稿列出所有帧，区域默认 UNRESOLVED；可移除不需要的帧、填写标签及状态。最终按原资料包的时间顺序输出，不按填写顺序重排操作。计划格式见 [region-state-plan.schema.json](../contracts/region-state-plan.schema.json)；schema 描述结构，脚本另行检查来源、唯一 ID、同帧子包及观察记录。

每帧独立填写 region，三种情况均须说明 reason：

| status | subset | entityId | 含义与约束 |
| --- | --- | --- | --- |
| BOUND | 相对计划文件的区域子包目录 | null | 使用 [materials:subset](region-subset.md) 导出的同帧子包，region ID 必须一致。是材料绑定声明，不证明区域可见或映射正确 |
| NOT_VISIBLE | null | 已声明实体 ID | 必须有此帧保存的无错误观察：count=0，或 count=1 且 visible=false。表示未匹配或隐藏，不证明像素缺席或 DOM 已删除 |
| UNRESOLVED | null | null | 尚未关联区域材料；保留为缺口，不能改写成不存在 |

例如某帧已导出头像浮层子包：

```json
{
  "id": "state-001",
  "captureId": "001-open-account",
  "label": "打开头像浮层后",
  "region": {
    "status": "BOUND",
    "subset": "subsets/account-open",
    "entityId": null,
    "reason": "按此帧独立选择浮层根并导出；视觉映射待审阅。"
  }
}
```

track 可填最多 200 个已有实体 ID，例如 `["accountButton", "accountPanel"]`，也可为空。只比较这些声明身份的观察字段；每帧重新使用自己的 nodeRef，绝不把 nodeRef 当作跨帧组件身份。同名 region ID 也是人为声明，不自动建立视觉对应。

草稿锁定原 manifest、其索引文件及每帧材料文件的 SHA-256。导出时重新检查；源版本变化须重新建计划并复核，不静默接纳。区域子包还须匹配原 manifest、capture、截图、指纹和输入文件版本，并检查已索引文件的哈希与大小。这些检查不证明来源真实性，也不完整验证子包 DOM 的语义或选择正确性。

## 导出与读取

```sh
pnpm materials:states export \
  --plan /tmp/task/state-plan.json \
  --out /tmp/task/account-states
```

输出目录必须不存在。文件路径只作为本地材料读取，不访问其中记录的 URL。

```text
account-states/
  manifest.json                 # 状态、覆盖范围、限制与输出文件哈希
  plan.json                     # 原计划及来源锚点
  transitions.json              # 原直接操作、边界操作、所选实体字段差异
  source-validation.json        # 来源资料包的结构检查结果
  source/                       # 原实体/关系/操作/资源索引与 manifest
  states/state-001/
    capture/                    # 此帧原图、context、DOM、样式、观察
    region/                     # 仅 BOUND 帧有：完整区域子包
  index.html                    # 静态本地查阅；状态与操作前后图
  README.md
```

每帧均保存完整截图；没有区域子包时不会拿整页图充当区域裁图。index.html 不执行脚本或请求源站。浏览器预览可能缩小，归档 PNG 保持原字节；视觉工作仍需实际审图。

BOUND 帧的 region/handoff.json 可以独立交给 [materials:interpret](region-interpretation.md)。整个输出包可整体搬移供阅读；plan.json、source/ 和 capture/context.json 内保留的原路径属于溯源记录，不是搬移后的入口，也不能假设这些原路径可重新执行。归档资源仅随 region/ 子包复制，未复制全包资源库，没有完整离线网页或浏览器状态回放。

## 操作与变化分别解读

- transitions 只收录两端都已选择的原直接操作；只选一端的边写入 externalTransitions，另一端材料不在本包。删去中间帧不会生成跳步边。
- 原 execution、expectation 和文档级变化保持原义；它们不是新的区域交互验收。COMPLETED 不等于视觉正确，原可见性断言 PASS 也不证明业务成功。
- entityChanges 按 track 比较 count、visible、rect、styles、pseudo、text、attrs、value、checked、selectedIndex；缺失/错误/多匹配为 INCOMPLETE。字段的 beforePresent/afterPresent 区分未记录与显式 null；差异也可能来自其他页面活动。
- visualChange 与 interactionAcceptance 为 NOT_RUN，causality 为 UNPROVEN。字段差异不等于图片差异或操作因果；无字段差异也不表示画面未变。

交接者按状态列出已绑定、不可见观察和未关联缺口；解读者可用独立的 [materials:state-interpret](region-state-interpretation.md) 填写跨状态观察、记录事实、假设和问题，导出交互说明。实现者消费原操作、说明及原图。跨状态语义的自动推断、单帧解读的自动合并与模型调用尚未实现。
