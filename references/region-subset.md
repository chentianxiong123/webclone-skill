# 区域 DOM、样式与资源子集

把一个视觉区域关联到已保存 capture 中明确选择的 DOM 根节点，导出供实现者阅读的独立原材料包。工具离线处理已有[资料包](materials.md)与[切片交接](region-slicing.md)，不启动浏览器、不调用模型、不请求原站，也不根据相交矩形自动认定 DOM 归属。

## 先声明选择，再导出

    pnpm materials:subset draft --bundle /tmp/task/materials --handoff /tmp/task/slices/regions/header.json --out /tmp/task/bindings/header.json

草稿写入 capture、原图、交接文件、manifest、资料索引和 capture 文件的版本锚点，roots 默认空数组。选区执行者查阅原资料包的 DOM / observations 或 review.html，填写 roots 和 rationale，其余锚点保留。源切片必须带 source.captureId，且原图字节与该 capture 的截图完全一致；不同帧或换过图的资料不能混用。

roots 写法示意，ID 必须在当前材料中实际存在：

    "roots": [
      { "kind": "ENTITY", "id": "account-trigger" },
      { "kind": "NODE", "id": "n42" }
    ],
    "rationale": "声明账号入口与挂在 body 下的浮层共同构成该视觉区域；引用对应原图和节点观察。"

ENTITY 使用该 capture 中 count=1、无定位错误且有 nodeRef 的实体；NODE 使用该 capture 的元素节点 ID。节点 ID 只在此快照内有效，不能跨 capture 复用。选择同一节点两次会拒绝；可以选择多个不同根，或显式选择嵌套根。文本节点不能独立作为区域根。

浮层不在按钮子树中时，另列其真实根节点。relations 中的 opens/reveals 是声明，工具不会据此扩展 DOM、打开浮层或证明交互。定位缺失、歧义、被截断的根直接报错，不改用相邻元素或全页作为替代。

    pnpm materials:subset export --binding /tmp/task/bindings/header.json --out /tmp/task/subsets/header

两个输出位置必须不存在，已有资料不覆盖。draft 是待填写草稿，不满足 roots/rationale 的正式契约；填好后才可导出。[JSON Schema](../contracts/region-dom-binding.schema.json)供外部工具检查形状；导出器还检查实际节点、版本、文件哈希与引用。成功退出 0，输入/版本/导出错误退出 2。源资料状态可以为 PARTIAL，文件完整性需通过既有校验器；保留原采集缺口，不升级为 COMPLETE。

## 输出材料

| 文件 | 用途与边界 |
| --- | --- |
| manifest.json | 来源状态、选择声明、数量、限制、输出文件 SHA-256 与字节数；不是完整采集包 manifest |
| handoff.json | 本包内图片引用，兼容 materials:interpret draft；保存原区域位置与原交接哈希 |
| source.png / overview.png / crop.png / context.png | 原图、编号整图、裁图、上下文裁图，原文件字节复制 |
| context.json | 本次 capture 的视口、DPR、滚动、状态条件及原 metadata |
| dom.json | 所选根的全部已保存后代，加直到文档根的祖先上下文 |
| styles.json | 上述节点引用的计算样式与伪元素表项，保留原 style ID |
| stylesheets.json | 本次 capture 的完整已保存样式表上下文，不做区域 selector/cascade 裁剪 |
| entities.json / relations.json | 所选与祖先实体、相关关系及外部端点；外部端点不自动扩展子树 |
| interactions.json | 操作目标或预期可见性涉及所选子树实体的相关记录；其他 capture 文件不复制 |
| resources.json / assets/ | 节点资源、已知 URL 的计算样式字面匹配候选、文档 CSS/字体上下文及归档响应变体 |
| binding.json / source-validation.json | 输入选择和原资料包结构校验结果，仅作来源记录 |

dom.nodes 中 membership 分 SELECTED_SUBTREE / ANCESTOR_CONTEXT。祖先的 children 只保留本包节点，omittedChildren 记录未展开的兄弟 ID；保留父级坐标、背景与布局，而不一起导出所有兄弟区域。原树不变。entities 还可有 EXTERNAL_RELATION，表示已记录的关系端点，其节点未纳入本区域。

节点矩形仍为原始 CSS 视口坐标，图片框仍为原图像素。通过 context 的视口、DPR、滚动解释，不能直接混用。截图与 DOM 取样非原子；转换后接近也不证明视觉映射已确认。

## CSS、资源与状态覆盖

计算样式只覆盖采集器选定的属性。CSSOM 可用的 rules 整体作为文档上下文保存；跨域无法读到的规则不补造。样式表与字体原始响应也以文档/会话上下文归档，不声称它们只属于这个区域。

图片关联保留捕获到的节点资源记录。对计算样式，工具只在已记录的 URL 集合中找字面出现的 URL，标为 RECORDED_STYLE_LITERAL_CANDIDATE；不是完整 CSS 解析、依赖闭包或实际绘制证明。未记录的背景 URL、转义形式、嵌套 CSS 依赖等可能没有资源索引，原样式字符串仍保留。不要把资源数量当作区域完整度。

同一 URL 的会话响应可能有多个版本：保留所有已归档变体，按内容哈希去重文件，不静默指定某份属于此帧。无已保存响应时明确 NOT_ARCHIVED，不回源、不造地址。原 href/src 和 CSS 字符串仍是数据，不执行或改写成可运行页面。

交互日志和转换只是相关线索；其他状态的截图/DOM 未随包导出，不能据此完成跨状态视觉检查。浮层画面、视频/Canvas、iframe、Shadow DOM、遗漏节点与截断沿用原采集限制。原站 JS 不在此采集器归档范围，不声称完整交互已复刻。

## 独立交接

整包可移动：本地图片、资源、DOM、样式已复制，manifest.files 可核对哈希。binding.anchor、context.capture.files、manifest.source.inputFiles 是原始资料来源指针，不作为搬动后可用的入口；重新导出需保留原输入目录或新建绑定。原分区 plan 不复制，其哈希/来源字段仅供溯源。

可直接在移动后的包上继续：

    pnpm materials:interpret draft --handoff /tmp/task/subsets/header/handoff.json --out /tmp/task/notes/header.json

“选 DOM/导材料”与“视觉解读/实现”可分别进行。已有解读仍按自己的图片哈希和输入锚点交接，不要求为换包重复识图。

实现者消费本包、[解读简报](region-interpretation.md)与目标工作单：祖先是布局上下文，不授权修改共享文件；源技术栈不决定目标技术；源 URL 不授权目标应用跳转官方。生成成功只说明执行完成，mapping 保持 DECLARED_NOT_VERIFIED，视觉和交互验收仍为 NOT_RUN。
