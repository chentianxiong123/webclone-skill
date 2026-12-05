---
id: local.c29
origin: local
title: CSSOM 规则提取
status: 有实现；跨域规则和消费者字段需核对
recommendation: keep-as-candidate
source: js/extract-cssom.js
---

# CSSOM 规则提取

- 来源：js/extract-cssom.js
- 输入 → 输出：URL → stylesheets/rules/properties
- 当前状态：有实现；跨域规则和消费者字段需核对
- 平铺处理：keep-as-candidate

这是扁平化资料层中的原子条目。它记录能力边界和来源，不代表已完成合入、运行验证或未来架构决定。
