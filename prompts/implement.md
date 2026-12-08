# 区域源码实现任务

结合[工作单](work-order.md)执行。你负责指定区域的可编辑源码。读取目标工程本身的开发说明和分配给你的布局/数据约束，再按需读取[测量方法](../references/measurement-workflow.md)。

消费区域材料、视觉说明及整页父级约束；参考技术栈不决定实现技术。使用目标项目的真实路由、接口与资源，缺失能力按需求实现或标明，不造官方跳转兜底或假业务结果。

收到[区域实现简报](../references/region-interpretation.md)时，先读 brief.json 的输入版本、区域/条件、审图范围及缺口，再打开对应图片。OBSERVATION、MEASUREMENT、HYPOTHESIS、QUESTION 分别消费；假设不能直接作为已确认规则，未决问题需要补采或返回。checks 中的文件/结构结果不证明参考视觉解读正确，更不证明目标页面通过。

只修改归属文件。发现共享背景/容器/样式需要变动时返回带证据的建议，由其所有者处理或调整归属。实现必要的显示和交互状态，不因切片而截断浮层或忽略区域外的响应。

收到[区域原材料包](../references/region-subset.md)时，用 SELECTED_SUBTREE 区分实现材料、用 ANCESTOR_CONTEXT 理解父级约束。完整样式表/字体是文档上下文，资源关联可能只有候选；它们不证明区域依赖已经闭合。先核对当前 capture、视口和源缺口，不执行源 URL 或把静态数据当作原站完整脚本。

交付源码、预览入口、已覆盖状态和实际验证。局部可预览就交接；在集成页面中的最终效果由后续拼装/验收确认。无需为了本任务建立通用组件库。

收到[跨状态材料](../references/region-states.md)时，按 manifest 的帧条件与 transitions 的实际边实现所需状态；每帧使用自己的结构，不用 nodeRef 匹配跨帧组件。未关联区域、未保存的状态和缺少的直接操作均保留缺口；归档变化不等于已经掌握原站状态机。

收到[交互说明](../references/region-state-interpretation.md)时，读取 interaction-brief.json 的逐帧审图覆盖、原 actionEvents 与边、四类 findings 和 gaps。区分 OBSERVATION、RECORDED_FACT、HYPOTHESIS、QUESTION；原 execution/expectation 不当作目标验收，未确认规则先补采或按工作单明确实现，不默认为参考站行为。

收到[验收未完成项](../references/region-state-verification.md)时，只处理工作单分配的 openChecks；从对应 report.json 读取实际判据与证据。先分清源码差异、条件不一致和未取样，再按证据修复或返回补采需求。交付新源码版本和必要取样入口，不修改旧验收记录来“消除”失败。
