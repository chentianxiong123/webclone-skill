# Flat staging：扁平化资料层

生成日期：2026-12-05。基线 tag：pre-restructure-2026-12-05。

这一层先把能力、脚本和 Markdown 打散，供下一阶段重新组合；它不替换现有入口，也不把历史实验自动变成新架构。

## 内容

- `flat-manifest.json`：统一机器清单，记录来源、输入、输出、状态、建议和范围说明。
- `atoms/`：每项能力一个原子条目；local 是本地基线，upstream 是两个上游补充，mybilibili 是筛选后的工程方法。
- `files/`：本项目脚本、Markdown、引擎源码，以及固定上游参考文档的扁平副本，名称带来源和原始路径。
- `scripts-index.md`：脚本/Markdown/源码文件索引；`engine-source-index.md`：apps/packages 源码索引。

## 取舍

- 先平铺，后整理；平铺副本不改写其来源文件，当前纳入内容以源仓目录为准。
- TypeScript 是浏览器、CDP、CLI、编排和契约的主运行时；Python 只作为文件级工具候选。
- mybilibili 只吸收选定的工程方法；旧工作目录中的视觉审阅与精度资料不进入候选层。
- mybilibili 只吸收路由、状态、mock、门禁、交接和运行验证方法，不吸收视觉结论。

下一阶段应基于 manifest 给原子能力定义稳定契约，再决定合并、改写、退出和新的入口。
