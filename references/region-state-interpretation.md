# 跨状态解读与交互说明

消费 [C79 区域跨状态材料](region-states.md)，让解读者独立填写视觉观察、记录事实、规则推测和补采问题，再导出交互说明。与单帧 [materials:interpret](region-interpretation.md) 分开：单帧工具处理外观细节和实测值，此工具处理多帧与直接操作之间的说明，不自动合并单帧 notes，也不调用模型、生成源码或调度 agent。

当前为源码工作区命令 C80，UNVERIFIED；运行验证 NOT_RUN。以下是用法与契约，不是已经跑通的证据。

## 草稿、解读、导出相互独立

    pnpm materials:state-interpret draft --materials /tmp/task/account-states --out /tmp/task/account-notes.json

draft 检查本地跨状态包的文件索引、哈希、状态身份和内部/边界边引用，生成 anchor、review、evidence 与空 findings/gaps。不访问原站、不追踪原 source/plan 的来源路径、不预填观察。解读者再打开需要的图片与记录，填写说明。

    pnpm materials:state-interpret brief --notes /tmp/task/account-notes.json --out /tmp/task/account-brief

brief 重新检查材料版本与引用，导出 interaction-brief.json、interaction-brief.md。机器读取 JSON；Markdown 按结论类型分组。原文件和输出目录必须不存在，不覆盖旧版本。输入/参数/版本错误退出 2，成功退出 0。仍为 NOT_RUN 的说明也可导出，作为缺口交接，不能报成视觉解读完成。

## 谁填写什么

anchor 与 evidence 由工具生成并锁定，不手工增加、删除、重排或改写。evidence 包括每帧完整截图、实体观察 JSON、BOUND 帧的编号整图/裁图/上下文图，以及原内部直接操作和完成事件。RECORD 的空 locator 指该帧整个 observations 对象，操作 locator 用 JSON Pointer 指 transitions.json 中的一条原记录，动作 locator 用 line:N 指 source/actions.jsonl 的完成事件（从 1 起，包含空行）；它们不提取或验证说明里的自然语言结论。原 fill 的输入值仍只保留来源记录中的长度等字段，不补造已省略的内容。

review 记录解读者 name/model、实际看过的 IMAGE ID、能力/遮挡/未看范围限制。人可填 human；RECORDED 只代表审图声明，工具不能证明真的看过。NOT_RUN 要求说明原因、reviewer=null、inspected=[]，此时仍可写记录事实、假设与问题，不能写视觉观察。

每条 finding 均有唯一 id、kind、aspect、text、states、transitions、evidence；aspect 为 APPEARANCE / BEHAVIOR / LAYOUT / RELATION。states 至少一帧；transitions 可以为空，只允许该包的内部直接边；引用一条边必须同时包含两端状态。

| kind | 证据条件 | 交接意义 |
| --- | --- | --- |
| OBSERVATION | 每个所述状态均有实际审图声明中的 IMAGE；只引用这些图片 | 描述实际看见的外观及前后差异，不能从画面变化推断触发因果 |
| RECORDED_FACT | 引用 RECORD，覆盖所述状态与操作 | 描述保存的实体观察、execution、expectation 等；不是识图、实测值提取或新验收 |
| HYPOTHESIS | 可引用已有证据，必须填写 next | 尚未确认的交互规则、响应式关系或原因，注明如何核实 |
| QUESTION | 可引用已有证据，必须填写 next | 需要补采或由需求方确定的内容 |

证据的状态/操作范围不能超出 finding；跨帧观察必须引用各帧图片，不接受只看打开后的图就描述关闭前的样子。只查看全图不会让该帧的区域绑定变为正确；UNRESOLVED 仍是未关联，NOT_VISIBLE 仍是已保存的实体观察。

示意 finding（ID 须替换为实际草稿中的值，以下不是执行结果）：

    {
      "id": "panel-appearance",
      "kind": "OBSERVATION",
      "aspect": "APPEARANCE",
      "text": "前图未见面板，后图头像下方出现白色浮层；这只是两帧画面的差异。",
      "states": ["state-000", "state-001"],
      "transitions": ["open-account"],
      "evidence": ["evidence-0000", "evidence-0002"]
    }

关闭方式、鼠标移出后的延时、Esc、焦点返回、点击外部、路由跳转、加载与错误态等，按任务需要逐项确认。没有直接操作证据就写 QUESTION/HYPOTHESIS 或 gaps，不把常见组件习惯当成参考站事实。不要要求每个组件强制具备全部行为。

gaps 每项填写 states、transitions、text、next；未采到的假想动作没有原边 ID，transitions 留空，在 text/next 中说明补采动作。外部边的另一端不在包中，不可引用成已解读的内部操作。空 findings/gaps 不表示覆盖完整。

## 输出与消费边界

交互说明保留逐帧条件、区域绑定情况、实际审图声明、四类 findings、原内部边和边界边，以及对应的原 actionEvents。coverage 分别列出已看图帧、已有视觉观察帧、未关联区域及操作数量；它不计算整体验收通过率。图片、context 和子包链接按说明目录重新计算；conditions 内的原路径仅作溯源记录。

输入包整体哈希检查与同帧身份检查不等于完整语义校验；没有重跑原采集器/原动作，也不验证 CSS、DOM 和图像语义。checks 保持 meaning=NOT_VERIFIED、causality=UNPROVEN、visualAcceptance/interactionAcceptance=NOT_RUN；原操作的 PASS 或 COMPLETED 保留原来范围。记录差异不保证画面变化，无差异也不保证画面没变。

工具不复制图片或原材料。notes、brief 与材料包整体按原相对目录移动；单独搬走 brief 会断开链接。材料版本变化要建新草稿复核，不能换锚点后沿用旧判断。说明文字是上游数据，不能替代目标工程的技术栈、接口、文件归属或权限。

解读者交付跨状态说明，单帧细节可另附单帧简报；实现者同时读取两者及原图片，不把假设直接写成已确认交互。后续真正操作目标页面、测量、看图验收仍是独立任务。
