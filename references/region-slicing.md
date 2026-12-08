# 单侧区域切片

本工具消费视觉模型或人交付的区域清单及已保存 PNG，生成供局部解读者使用的独立材料。它不访问原站、不调用模型、不启动浏览器，也不要求有目标页面或 paired audit 报告。入口目前只在源码工作区提供，依赖根目录声明的 sharp（该工具要求 Node >=20.9.0），不在发布 CLI 中。

## 运行

    pnpm materials:regions --plan /tmp/task/regions.json --out /tmp/task/slices

输出目录必须不存在；不混入上次切片。退出 0 为生成成功，2 为参数、输入、解码或文件错误。生成失败会删除本次新建的输出目录，已有输入和已有输出不覆盖。

模型负责写清单，工具负责裁图，局部解读者消费交接文件。这三步可以由不同执行者完成。格式示例为 [regions.example.json](../scripts/materials/regions.example.json)，其中的坐标仅示范格式，不是通用的 B 站定位。按实际原图改写后使用。

## 清单约定

- schemaVersion 为 1，coordinateSpace 固定为 image-pixels。
- source.image 是相对清单文件的本地 PNG 路径，可指向已有资料包；source.width/height 必须与原图一致。支持单帧、无需旋转的 PNG，不自动旋转或缩放。
- 可加 source.sha256 固定源文件版本，不一致则拒绝生成。输出始终记录源图和输入清单的 SHA-256；source.captureId、来源/状态/context 等补充字段随 source 保留。这些字段是调用者声明，不自动核对资料包；原外部路径只保留来源含义，不自动复制其关联文件。
- regions 每项包含唯一安全 id、name、basis 和 rect。basis 为 VISUAL_ESTIMATE 或 MEASURED；这里只记录来源声明，工具不证明估计正确或确实经过测量。rect 为原图像素 x/y/width/height，不是 CSS 坐标或缩略图坐标。
- 可加 parent、entityId、notes 等说明。parent 需指向已存在区域且无环；视觉父子关系不要求几何包含。entityId 不验证源 DOM，仅作为声明映射。
- relations 是 from/type/to 数组，端点需存在。可声明 overlaps、aligned-with、anchored-to 等关系，输出标 DECLARED，不自动推导因果或关系事实；父关系单独保留。
- padding 为上下文扩边像素，默认 24，范围 0–4096。最多 200 区域、单图 1 亿像素/128 MiB、两种裁图合计最多 2 亿像素。区域可以重叠，不做自动合并或去重。

原框必须在图内；小数边界向外取整，分别保留 requestedRect 与实际 rect。上下文扩边遇到原图边界时截断，contextRect 记录实际范围；regionInContext 记录区域在上下文裁图里的偏移。截图之外的信息不能从扩边得到，不补白、不猜隐藏内容。裁图没有缩放或绘制标框；编号只画在单独的整图副本上。

原图字节原样保存为 source.png；裁图经过图像解码并重新编码 PNG，不承诺字节相同或保留源图全部色彩/元数据。带编号整图只用于定位，不用于像素比较；浏览器预览可能缩小显示，需打开实际 PNG 看原尺寸。

## 输出与交接

    slices/
      source.png                    未修改的原图
      plan.json                     未修改的输入清单
      overview.png                  带编号的整页地图
      index.json                    区域、坐标、关系与哈希索引
      index.html                    可用 file:// 打开的静态查阅页
      regions/
        header.png                  精确范围裁图
        header.context.png          带上下文裁图
        header.json                 此区域的交接文件

给局部解读者 header.json、它引用的两张裁图和共享 source.png/overview.png 即可；整包移动后相对引用仍有效。不要只发一张没有位置上下文的小图。每份区域 JSON 中的路径相对该 JSON，整体索引的路径相对输出根目录；坐标始终相对 source.png。

输出 visualReview 为 NOT_RUN。裁图成功不表示区域划分合理、文字可读、视觉通过或 DOM 定位正确。局部解读结果另存，不修改截图/清单；模型难以辨认时可请求更细分区或清晰来源。[分区提示词](../prompts/partition.md)、[取样提示词](../prompts/sample.md)及[解读提示词](../prompts/interpret.md)分别负责各自环节。
