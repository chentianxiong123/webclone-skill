---
id: local.c14
origin: local
title: 页面资源发现与 URL 解析
status: 有实现；递归深度和开关可控
recommendation: keep-as-candidate
source: core/parser、discovery/recursive-scanner
---

# 页面资源发现与 URL 解析

- 来源：core/parser、discovery/recursive-scanner
- 输入 → 输出：HTML/CSS/可选 JS/JSON → 资源引用图
- 当前状态：有实现；递归深度和开关可控
- 平铺处理：keep-as-candidate

这是扁平化资料层中的原子条目。它记录能力边界和来源，不代表已完成合入、运行验证或未来架构决定。
