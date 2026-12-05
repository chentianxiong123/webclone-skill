# 重构前逐文件能力索引

基线：pre-restructure-2026-12-05（539e2f7）；2026-12-05。由基线 Git 文件清单核对，按用户排除范围过滤，剩余每个文件一行。只盘点基线文件，本次新增的清单和上游研究文档不计入基线数量。

共 300 个文件；其中 Markdown 24 个。分类统计：包装 6；安装 2；实例 51；工程配置 10；平台入口 1；引擎模块 81；文档 22；模板 5；测试/fixture 53；脚本 43；许可 1；配置 25。

能力编号见[平铺能力表](capability-inventory.md)。用途按源码、模块归属及已知调用方描述；“存在/有实现”不是本次执行通过。“局部已验”仅继承已记录的指定验证范围。测试、fixture、声明、静态资产和配置均独立列出，不膨胀为新的用户能力。

| 文件 | 类型 | 关联能力 | 用途 | 状态 |
| --- | --- | --- | --- | --- |
| [.gitignore](../.gitignore) | 工程配置 | C84 | 依赖锁定、工作区、格式、编译或测试配置：.gitignore | 配置 |
| [CHANGELOG.md](../CHANGELOG.md) | 文档 | C85 | 引擎历史发布说明 | 文档 |
| [LICENSE](../LICENSE) | 许可 | C85 | 引擎及项目许可文本 | 许可 |
| [README.md](../README.md) | 文档 | C85 | 项目说明、安装示例、历史流程与来源 | 文档 |
| [README_zh.md](../README_zh.md) | 文档 | C85 | 中文项目说明、能力入口与两个上游来源 | 文档 |
| [SKILL.md](../SKILL.md) | 文档 | C01–C07、C54–C65 | 任务分流、参考证据、配对修正与交付入口 | 文档 |
| [agents/openai.yaml](../agents/openai.yaml) | 平台入口 | C82 | 历史 agent 元数据 | 阻断：旧格式 |
| [apps/cli/package.json](../apps/cli/package.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [apps/cli/src/__tests__/cli-hydration.test.ts](../apps/cli/src/__tests__/cli-hydration.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [apps/cli/src/__tests__/integration/cli-e2e.test.ts](../apps/cli/src/__tests__/integration/cli-e2e.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [apps/cli/src/__tests__/integration/fixtures/test-page.html](../apps/cli/src/__tests__/integration/fixtures/test-page.html) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [apps/cli/src/__tests__/integration/test-server.ts](../apps/cli/src/__tests__/integration/test-server.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [apps/cli/src/browser.ts](../apps/cli/src/browser.ts) | 引擎模块 | C11–C13 | CLI 浏览器启动与适配选择：browser.ts | 有实现；局部范围另见能力表 |
| [apps/cli/src/cli.ts](../apps/cli/src/cli.ts) | 引擎模块 | C10–C27、C47–C52 | CLI 子命令及参数入口：cli.ts | 有实现；局部范围另见能力表 |
| [apps/cli/src/commands/inspect.ts](../apps/cli/src/commands/inspect.ts) | 引擎模块 | C24–C25 | inspect CLI：inspect.ts | 有实现；局部范围另见能力表 |
| [apps/cli/src/commands/query.ts](../apps/cli/src/commands/query.ts) | 引擎模块 | C26–C27 | query CLI：query.ts | 有实现；局部范围另见能力表 |
| [apps/cli/src/config/cli-adapter.ts](../apps/cli/src/config/cli-adapter.ts) | 引擎模块 | C22 | CLI 配置适配：cli-adapter.ts | 有实现；局部范围另见能力表 |
| [apps/cli/src/config/cli-helper.ts](../apps/cli/src/config/cli-helper.ts) | 引擎模块 | C22 | CLI 配置适配：cli-helper.ts | 有实现；局部范围另见能力表 |
| [apps/cli/src/config/index.ts](../apps/cli/src/config/index.ts) | 引擎模块 | C22 | CLI 配置适配：index.ts | 有实现；局部范围另见能力表 |
| [apps/cli/tsconfig.json](../apps/cli/tsconfig.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [apps/cli/tsup.config.ts](../apps/cli/tsup.config.ts) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [apps/cli/vitest.config.ts](../apps/cli/vitest.config.ts) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [eslint.config.js](../eslint.config.js) | 工程配置 | C84 | 依赖锁定、工作区、格式、编译或测试配置：eslint.config.js | 配置 |
| [explore/README.md](../explore/README.md) | 实例 | C75、C79 | 探索说明、语言面板或保存的原 DOM 页面 | 历史资产 |
| [explore/demo/lang-panel.html](../explore/demo/lang-panel.html) | 实例 | C75、C79 | 探索说明、语言面板或保存的原 DOM 页面 | 历史资产 |
| [explore/demo/langs.html](../explore/demo/langs.html) | 实例 | C75、C79 | 探索说明、语言面板或保存的原 DOM 页面 | 历史资产 |
| [explore/mega-orig.html](../explore/mega-orig.html) | 实例 | C75、C79 | 探索说明、语言面板或保存的原 DOM 页面 | 历史资产 |
| [explore/rendered.html](../explore/rendered.html) | 实例 | C75、C79 | 探索说明、语言面板或保存的原 DOM 页面 | 历史资产 |
| [explore/work/index.html](../explore/work/index.html) | 实例 | C75、C79 | 探索说明、语言面板或保存的原 DOM 页面 | 历史资产 |
| [explore/work/test-tabs.html](../explore/work/test-tabs.html) | 实例 | C75、C79 | 探索说明、语言面板或保存的原 DOM 页面 | 历史资产 |
| [explore/work/test-tabs.html.bak](../explore/work/test-tabs.html.bak) | 实例 | C75、C79 | 探索说明、语言面板或保存的原 DOM 页面 | 历史资产 |
| [package.json](../package.json) | 工程配置 | C84 | 依赖锁定、工作区、格式、编译或测试配置：package.json | 配置 |
| [packages/adapter-common/package.json](../packages/adapter-common/package.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/adapter-common/src/__tests__/exports.test.ts](../packages/adapter-common/src/__tests__/exports.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/adapter-common/src/__tests__/spa-detector.test.ts](../packages/adapter-common/src/__tests__/spa-detector.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/adapter-common/src/automation-options.ts](../packages/adapter-common/src/automation-options.ts) | 引擎模块 | C13 | SPA 就绪检测和公共自动化类型：automation-options.ts | 有实现；局部范围另见能力表 |
| [packages/adapter-common/src/index.ts](../packages/adapter-common/src/index.ts) | 引擎模块 | C13 | SPA 就绪检测和公共自动化类型：index.ts | 有实现；局部范围另见能力表 |
| [packages/adapter-common/src/spa-detector.ts](../packages/adapter-common/src/spa-detector.ts) | 引擎模块 | C13 | SPA 就绪检测和公共自动化类型：spa-detector.ts | 有实现；局部范围另见能力表 |
| [packages/adapter-common/tsconfig.json](../packages/adapter-common/tsconfig.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/adapter-common/vitest.config.ts](../packages/adapter-common/vitest.config.ts) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/adapter-playwright/package.json](../packages/adapter-playwright/package.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/adapter-playwright/src/__tests__/adapter-hydration.test.ts](../packages/adapter-playwright/src/__tests__/adapter-hydration.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/adapter-playwright/src/__tests__/fixtures/mock-factories.ts](../packages/adapter-playwright/src/__tests__/fixtures/mock-factories.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/adapter-playwright/src/__tests__/integration/helpers/browser-setup.ts](../packages/adapter-playwright/src/__tests__/integration/helpers/browser-setup.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/adapter-playwright/src/__tests__/integration/helpers/test-server.ts](../packages/adapter-playwright/src/__tests__/integration/helpers/test-server.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/adapter-playwright/src/__tests__/integration/snapshot-with-playwright.test.ts](../packages/adapter-playwright/src/__tests__/integration/snapshot-with-playwright.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/adapter-playwright/src/__tests__/integration/snapshot-with-real-content.test.ts](../packages/adapter-playwright/src/__tests__/integration/snapshot-with-real-content.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/adapter-playwright/src/__tests__/playwright-fetcher-adapter.test.ts](../packages/adapter-playwright/src/__tests__/playwright-fetcher-adapter.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/adapter-playwright/src/adapter.ts](../packages/adapter-playwright/src/adapter.ts) | 引擎模块 | C11 | Playwright 页面获取适配：adapter.ts | 有实现；局部范围另见能力表 |
| [packages/adapter-playwright/src/index.ts](../packages/adapter-playwright/src/index.ts) | 引擎模块 | C11 | Playwright 页面获取适配：index.ts | 有实现；局部范围另见能力表 |
| [packages/adapter-playwright/src/options.ts](../packages/adapter-playwright/src/options.ts) | 引擎模块 | C11 | Playwright 页面获取适配：options.ts | 有实现；局部范围另见能力表 |
| [packages/adapter-playwright/tsconfig.json](../packages/adapter-playwright/tsconfig.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/adapter-playwright/vitest.config.ts](../packages/adapter-playwright/vitest.config.ts) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/adapter-puppeteer/package.json](../packages/adapter-puppeteer/package.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/adapter-puppeteer/src/__tests__/puppeteer-fetcher-adapter.test.ts](../packages/adapter-puppeteer/src/__tests__/puppeteer-fetcher-adapter.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/adapter-puppeteer/src/adapter.ts](../packages/adapter-puppeteer/src/adapter.ts) | 引擎模块 | C12 | Puppeteer 页面获取适配：adapter.ts | 有实现；局部范围另见能力表 |
| [packages/adapter-puppeteer/src/index.ts](../packages/adapter-puppeteer/src/index.ts) | 引擎模块 | C12 | Puppeteer 页面获取适配：index.ts | 有实现；局部范围另见能力表 |
| [packages/adapter-puppeteer/src/options.ts](../packages/adapter-puppeteer/src/options.ts) | 引擎模块 | C12 | Puppeteer 页面获取适配：options.ts | 有实现；局部范围另见能力表 |
| [packages/adapter-puppeteer/tsconfig.json](../packages/adapter-puppeteer/tsconfig.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/adapter-puppeteer/vitest.config.ts](../packages/adapter-puppeteer/vitest.config.ts) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/codegen/package.json](../packages/codegen/package.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/codegen/src/__tests__/angular-generator.test.ts](../packages/codegen/src/__tests__/angular-generator.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/codegen/src/__tests__/framework-codegen-integration.test.ts](../packages/codegen/src/__tests__/framework-codegen-integration.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/codegen/src/__tests__/framework-codegen.test.ts](../packages/codegen/src/__tests__/framework-codegen.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/codegen/src/__tests__/jquery-generator.test.ts](../packages/codegen/src/__tests__/jquery-generator.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/codegen/src/__tests__/react-generator.test.ts](../packages/codegen/src/__tests__/react-generator.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/codegen/src/__tests__/svelte-generator.test.ts](../packages/codegen/src/__tests__/svelte-generator.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/codegen/src/__tests__/vue-options-generator.test.ts](../packages/codegen/src/__tests__/vue-options-generator.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/codegen/src/angular-generator.ts](../packages/codegen/src/angular-generator.ts) | 引擎模块 | C49–C51 | 框架组件/工程配置/共享逻辑生成：angular-generator.ts | 有实现；局部范围另见能力表 |
| [packages/codegen/src/base-generator.ts](../packages/codegen/src/base-generator.ts) | 引擎模块 | C49–C51 | 框架组件/工程配置/共享逻辑生成：base-generator.ts | 有实现；局部范围另见能力表 |
| [packages/codegen/src/config-generator.ts](../packages/codegen/src/config-generator.ts) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/codegen/src/framework-rules.ts](../packages/codegen/src/framework-rules.ts) | 引擎模块 | C49–C51 | 框架组件/工程配置/共享逻辑生成：framework-rules.ts | 有实现；局部范围另见能力表 |
| [packages/codegen/src/index.ts](../packages/codegen/src/index.ts) | 引擎模块 | C49–C51 | 框架组件/工程配置/共享逻辑生成：index.ts | 有实现；局部范围另见能力表 |
| [packages/codegen/src/jquery-generator.ts](../packages/codegen/src/jquery-generator.ts) | 引擎模块 | C49–C51 | 框架组件/工程配置/共享逻辑生成：jquery-generator.ts | 有实现；局部范围另见能力表 |
| [packages/codegen/src/react-generator.ts](../packages/codegen/src/react-generator.ts) | 引擎模块 | C49–C51 | 框架组件/工程配置/共享逻辑生成：react-generator.ts | 有实现；局部范围另见能力表 |
| [packages/codegen/src/shared-logic-extractor.ts](../packages/codegen/src/shared-logic-extractor.ts) | 引擎模块 | C49–C51 | 框架组件/工程配置/共享逻辑生成：shared-logic-extractor.ts | 有实现；局部范围另见能力表 |
| [packages/codegen/src/svelte-generator.ts](../packages/codegen/src/svelte-generator.ts) | 引擎模块 | C49–C51 | 框架组件/工程配置/共享逻辑生成：svelte-generator.ts | 有实现；局部范围另见能力表 |
| [packages/codegen/src/vue-generator.ts](../packages/codegen/src/vue-generator.ts) | 引擎模块 | C49–C51 | 框架组件/工程配置/共享逻辑生成：vue-generator.ts | 有实现；局部范围另见能力表 |
| [packages/codegen/tsconfig.json](../packages/codegen/tsconfig.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/codegen/vitest.config.ts](../packages/codegen/vitest.config.ts) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/core/package.json](../packages/core/package.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/core/src/__tests__/fixtures/library-integration-single.html](../packages/core/src/__tests__/fixtures/library-integration-single.html) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/integration/helpers/file-helpers.ts](../packages/core/src/__tests__/integration/helpers/file-helpers.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/integration/helpers/snapshot-helpers.ts](../packages/core/src/__tests__/integration/helpers/snapshot-helpers.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/integration/helpers/test-server.ts](../packages/core/src/__tests__/integration/helpers/test-server.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/integration/library-integration.test.ts](../packages/core/src/__tests__/integration/library-integration.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/library-exports.test.ts](../packages/core/src/__tests__/library-exports.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/library-purity.test.ts](../packages/core/src/__tests__/library-purity.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/library-standalone.test.ts](../packages/core/src/__tests__/library-standalone.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/package-exports.test.ts](../packages/core/src/__tests__/package-exports.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/parser.test.ts](../packages/core/src/__tests__/parser.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/query/emit.test.ts](../packages/core/src/__tests__/query/emit.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/query/expr.test.ts](../packages/core/src/__tests__/query/expr.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/query/html-query.test.ts](../packages/core/src/__tests__/query/html-query.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/query/query-engine.test.ts](../packages/core/src/__tests__/query/query-engine.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/resource-filter.integration.test.ts](../packages/core/src/__tests__/resource-filter.integration.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/__tests__/resource-filter.test.ts](../packages/core/src/__tests__/resource-filter.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/adapters/__tests__/adapter-interface-compliance.test.ts](../packages/core/src/adapters/__tests__/adapter-interface-compliance.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/adapters/__tests__/fixtures/test-data.ts](../packages/core/src/adapters/__tests__/fixtures/test-data.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/adapters/__tests__/http-fetcher-adapter.test.ts](../packages/core/src/adapters/__tests__/http-fetcher-adapter.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/adapters/fetcher-adapter.ts](../packages/core/src/adapters/fetcher-adapter.ts) | 引擎模块 | C10 | HTTP 获取和适配器接口：fetcher-adapter.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/adapters/http-fetcher-adapter.ts](../packages/core/src/adapters/http-fetcher-adapter.ts) | 引擎模块 | C10 | HTTP 获取和适配器接口：http-fetcher-adapter.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/adapters/index.ts](../packages/core/src/adapters/index.ts) | 引擎模块 | C10 | HTTP 获取和适配器接口：index.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/assembler.ts](../packages/core/src/assembler.ts) | 引擎模块 | C10–C23、C52 | 快照与本地转换编排 | 有实现；局部范围另见能力表 |
| [packages/core/src/codegen.d.ts](../packages/core/src/codegen.d.ts) | 引擎模块 | C49 | 代码生成模块类型声明 | 有实现；局部范围另见能力表 |
| [packages/core/src/config/__tests__/load-config.test.ts](../packages/core/src/config/__tests__/load-config.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/config/defaults.ts](../packages/core/src/config/defaults.ts) | 引擎模块 | C22 | 配置 schema、默认值、合并和规范化：defaults.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/config/load-config.ts](../packages/core/src/config/load-config.ts) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/core/src/config/normalize.ts](../packages/core/src/config/normalize.ts) | 引擎模块 | C22 | 配置 schema、默认值、合并和规范化：normalize.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/config/schema.ts](../packages/core/src/config/schema.ts) | 引擎模块 | C22 | 配置 schema、默认值、合并和规范化：schema.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/converter.ts](../packages/core/src/converter.ts) | 引擎模块 | C47–C52 | 静态分析转换入口 | 有实现；局部范围另见能力表 |
| [packages/core/src/discovery/__tests__/recursive-scanner.test.ts](../packages/core/src/discovery/__tests__/recursive-scanner.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/discovery/recursive-scanner.ts](../packages/core/src/discovery/recursive-scanner.ts) | 引擎模块 | C14 | 递归资源引用发现：recursive-scanner.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/fetcher.ts](../packages/core/src/fetcher.ts) | 引擎模块 | C10、C16 | 并发资源获取与重试 | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/__tests__/detector.test.ts](../packages/core/src/framework/__tests__/detector.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/framework/__tests__/rewrite-paths.test.ts](../packages/core/src/framework/__tests__/rewrite-paths.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/framework/__tests__/strategies.test.ts](../packages/core/src/framework/__tests__/strategies.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/framework/detector.ts](../packages/core/src/framework/detector.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：detector.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/index.ts](../packages/core/src/framework/index.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：index.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/injector.ts](../packages/core/src/framework/injector.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：injector.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/angular.ts](../packages/core/src/framework/strategies/angular.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：angular.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/astro.ts](../packages/core/src/framework/strategies/astro.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：astro.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/index.ts](../packages/core/src/framework/strategies/index.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：index.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/nextjs.ts](../packages/core/src/framework/strategies/nextjs.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：nextjs.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/nuxt2.ts](../packages/core/src/framework/strategies/nuxt2.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：nuxt2.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/nuxt3.ts](../packages/core/src/framework/strategies/nuxt3.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：nuxt3.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/react18.ts](../packages/core/src/framework/strategies/react18.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：react18.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/static.ts](../packages/core/src/framework/strategies/static.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：static.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/sveltekit.ts](../packages/core/src/framework/strategies/sveltekit.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：sveltekit.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/vitepress.ts](../packages/core/src/framework/strategies/vitepress.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：vitepress.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/vue2.ts](../packages/core/src/framework/strategies/vue2.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：vue2.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/strategies/vue3.ts](../packages/core/src/framework/strategies/vue3.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：vue3.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/framework/types.ts](../packages/core/src/framework/types.ts) | 引擎模块 | C19 | 框架检测、探针或站点路径处理：types.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/index.ts](../packages/core/src/index.ts) | 引擎模块 | C10–C27、C47–C52 | 引擎公共导出 | 有实现；局部范围另见能力表 |
| [packages/core/src/memory-budget.ts](../packages/core/src/memory-budget.ts) | 引擎模块 | C15 | 内存预算及解析降级策略 | 有实现；局部范围另见能力表 |
| [packages/core/src/output/__tests__/output.test.ts](../packages/core/src/output/__tests__/output.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/output/bundle.ts](../packages/core/src/output/bundle.ts) | 引擎模块 | C17–C18、C23、C51 | 快照/草稿/日志输出：bundle.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/output/convert.ts](../packages/core/src/output/convert.ts) | 引擎模块 | C17–C18、C23、C51 | 快照/草稿/日志输出：convert.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/output/emit.ts](../packages/core/src/output/emit.ts) | 引擎模块 | C17–C18、C23、C51 | 快照/草稿/日志输出：emit.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/output/issues.ts](../packages/core/src/output/issues.ts) | 引擎模块 | C17–C18、C23、C51 | 快照/草稿/日志输出：issues.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/output/single-file.ts](../packages/core/src/output/single-file.ts) | 引擎模块 | C17–C18、C23、C51 | 快照/草稿/日志输出：single-file.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/parser/css-parser.ts](../packages/core/src/parser/css-parser.ts) | 引擎模块 | C14 | HTML/CSS/URL 解析：css-parser.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/parser/html-parser.ts](../packages/core/src/parser/html-parser.ts) | 引擎模块 | C14 | HTML/CSS/URL 解析：html-parser.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/parser/url-resolver.ts](../packages/core/src/parser/url-resolver.ts) | 引擎模块 | C14 | HTML/CSS/URL 解析：url-resolver.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/query/expr.ts](../packages/core/src/query/expr.ts) | 引擎模块 | C24–C27 | 查询/表格/表达式/文本输出：expr.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/query/html-query.ts](../packages/core/src/query/html-query.ts) | 引擎模块 | C24–C27 | 查询/表格/表达式/文本输出：html-query.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/query/index.ts](../packages/core/src/query/index.ts) | 引擎模块 | C24–C27 | 查询/表格/表达式/文本输出：index.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/query/query-engine.ts](../packages/core/src/query/query-engine.ts) | 引擎模块 | C24–C27 | 查询/表格/表达式/文本输出：query-engine.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/resource-filter.ts](../packages/core/src/resource-filter.ts) | 引擎模块 | C15 | 资源扩展名分组、预设与过滤 | 有实现；局部范围另见能力表 |
| [packages/core/src/server/generate.ts](../packages/core/src/server/generate.ts) | 引擎模块 | C20 | Node 快照服务或服务文件生成：generate.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/server/index.ts](../packages/core/src/server/index.ts) | 引擎模块 | C20 | Node 快照服务或服务文件生成：index.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/server/static-server.ts](../packages/core/src/server/static-server.ts) | 引擎模块 | C20 | Node 快照服务或服务文件生成：static-server.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/transform/__tests__/transform.test.ts](../packages/core/src/transform/__tests__/transform.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/transform/component-analyzer.ts](../packages/core/src/transform/component-analyzer.ts) | 引擎模块 | C47–C48 | DOM/CSS/JS 静态分析与关联：component-analyzer.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/transform/correlator.ts](../packages/core/src/transform/correlator.ts) | 引擎模块 | C47–C48 | DOM/CSS/JS 静态分析与关联：correlator.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/transform/css-analyzer.ts](../packages/core/src/transform/css-analyzer.ts) | 引擎模块 | C47–C48 | DOM/CSS/JS 静态分析与关联：css-analyzer.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/transform/generator.ts](../packages/core/src/transform/generator.ts) | 引擎模块 | C47–C48 | DOM/CSS/JS 静态分析与关联：generator.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/transform/js-analyzer.ts](../packages/core/src/transform/js-analyzer.ts) | 引擎模块 | C47–C48 | DOM/CSS/JS 静态分析与关联：js-analyzer.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/transform/types.ts](../packages/core/src/transform/types.ts) | 引擎模块 | C47–C48 | DOM/CSS/JS 静态分析与关联：types.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/types.ts](../packages/core/src/types.ts) | 引擎模块 | C22、C47 | 公共引擎类型 | 有实现；局部范围另见能力表 |
| [packages/core/src/validation/__tests__/asset-validator.test.ts](../packages/core/src/validation/__tests__/asset-validator.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/validation/asset-validator.ts](../packages/core/src/validation/asset-validator.ts) | 引擎模块 | C21 | 资源校验、清理与重下载：asset-validator.ts | 有实现；局部范围另见能力表 |
| [packages/core/src/validators.ts](../packages/core/src/validators.ts) | 引擎模块 | C21 | 资源/响应校验辅助 | 有实现；局部范围另见能力表 |
| [packages/core/src/worker/__tests__/pool.test.ts](../packages/core/src/worker/__tests__/pool.test.ts) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [packages/core/src/worker/pool.ts](../packages/core/src/worker/pool.ts) | 引擎模块 | C15 | 并发工作池：pool.ts | 有实现；局部范围另见能力表 |
| [packages/core/tsconfig.json](../packages/core/tsconfig.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/core/vitest.config.ts](../packages/core/vitest.config.ts) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/types/package.json](../packages/types/package.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [packages/types/src/index.ts](../packages/types/src/index.ts) | 引擎模块 | C22、C47–C52 | 引擎及代码生成公共类型：index.ts | 有实现；局部范围另见能力表 |
| [packages/types/tsconfig.json](../packages/types/tsconfig.json) | 配置 | C22、C84 | 对应包的依赖、编译、构建或测试配置 | 配置 |
| [pnpm-lock.yaml](../pnpm-lock.yaml) | 工程配置 | C84 | 依赖锁定、工作区、格式、编译或测试配置：pnpm-lock.yaml | 配置 |
| [pnpm-workspace.yaml](../pnpm-workspace.yaml) | 工程配置 | C84 | 依赖锁定、工作区、格式、编译或测试配置：pnpm-workspace.yaml | 配置 |
| [references/INSPECTION_GUIDE.md](../references/INSPECTION_GUIDE.md) | 文档 | C03 | 视觉、组件、布局、技术栈侦察指导 | 文档 |
| [references/build-vue.md](../references/build-vue.md) | 文档 | C05–C07 | Vue 实现、布局约束与已有工程接入 | 文档 |
| [references/capability-map.md](../references/capability-map.md) | 文档 | C09 | 既有能力地图、断点与旧规划 | 文档 |
| [references/codegen.md](../references/codegen.md) | 文档 | C47–C52 | 框架草稿生成选项与实际构建阻断说明 | 文档 |
| [references/extract.md](../references/extract.md) | 文档 | C28–C45 | 提取入口及 Python/Node 不兼容说明 | 文档 |
| [references/extraction-reference.md](../references/extraction-reference.md) | 文档 | C28–C38 | 旧版内联浏览器提取示例，非当前统一接口 | 文档 |
| [references/inspect.md](../references/inspect.md) | 文档 | C24–C25 | 结构纲要、文本定位、计数与 Markdown 用法 | 文档 |
| [references/lessons.md](../references/lessons.md) | 文档 | C08 | 历史克隆失败经验，需按具体任务判断 | 文档 |
| [references/measurement-workflow.md](../references/measurement-workflow.md) | 文档 | C02、C05–C06、C54–C61 | 取样、状态、误差、断点及原生缩放工作流 | 文档 |
| [references/pipeline-closure.md](../references/pipeline-closure.md) | 文档 | C09 | 迁移历史、契约断点、实际复现与闭环边界 | 文档 |
| [references/python-cli.md](../references/python-cli.md) | 文档 | C40–C46、C62–C63 | 旧 Python 工具用法与已知不可运行路径 | 文档 |
| [references/query.md](../references/query.md) | 文档 | C26–C27 | 查询、行、表格、过滤与格式化用法 | 文档 |
| [references/snapshot.md](../references/snapshot.md) | 文档 | C10–C23 | 快照、资源、浏览器、服务和校验选项 | 文档 |
| [references/toolkit-review.md](../references/toolkit-review.md) | 文档 | C08–C09 | 业务项目经验回流及既有验证边界 | 文档 |
| [references/verify.md](../references/verify.md) | 文档 | C54–C66、C84 | 几何、像素、行为、看图和工具自检入口 | 文档 |
| [references/visual-review.md](../references/visual-review.md) | 文档 | C64–C65 | 整体与局部识图、直觉假设和审阅记录 | 文档 |
| [requirements.txt](../requirements.txt) | 配置 | C83 | Python Playwright/Pillow/NumPy 依赖 | 配置 |
| [scripts/audit/advanced.test.mjs](../scripts/audit/advanced.test.mjs) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [scripts/audit/audit.test.mjs](../scripts/audit/audit.test.mjs) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [scripts/audit/capture.mjs](../scripts/audit/capture.mjs) | 脚本 | C54–C57 | 同状态配对浏览器取样、动作与截图 | 局部已验 |
| [scripts/audit/compare.mjs](../scripts/audit/compare.mjs) | 脚本 | C58–C59 | 环境/矩形/样式/href 比较与相对祖先误差 | 局部已验 |
| [scripts/audit/css-sources.mjs](../scripts/audit/css-sources.mjs) | 脚本 | C60 | CDP CSS 来源候选、内联/继承/伪元素 | 局部已验 |
| [scripts/audit/example.json](../scripts/audit/example.json) | 配置 | C54–C60 | 配对审计的示例 spec | 示例 |
| [scripts/audit/native-zoom.mjs](../scripts/audit/native-zoom.mjs) | 脚本 | C61 | X11 独立 Chrome 原生缩放与菜单证据 | 局部已验 |
| [scripts/audit/test_pixel_diff.py](../scripts/audit/test_pixel_diff.py) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [scripts/audit/test_visual_board.py](../scripts/audit/test_visual_board.py) | 测试/fixture | C84 | 对应模块的回归、测试辅助或输入样本；见路径标识 | 存在；本次未执行 |
| [scripts/audit/visual_board.py](../scripts/audit/visual_board.py) | 脚本 | C64 | 配对报告转并排/叠图/裁图和未审阅记录 | 局部已验 |
| [scripts/cdp_snapshot.py](../scripts/cdp_snapshot.py) | 脚本 | C41 | 解码 CDP 布局、文本行、样式与绘制顺序 | 有实现；状态见能力表 |
| [scripts/component-boundary-pipeline.py](../scripts/component-boundary-pipeline.py) | 脚本 | C44 | 视觉边界、DOM 映射和裁图旧流水线 | 阻断 |
| [scripts/component_package.py](../scripts/component_package.py) | 脚本 | C45 | 旧提取结果打包与设计 token 汇总 | 阻断 |
| [scripts/extractor.py](../scripts/extractor.py) | 脚本 | C40 | 旧 Python 聚合提取与多视口/CDP 编排 | 阻断 |
| [scripts/identify-boundaries.py](../scripts/identify-boundaries.py) | 脚本 | C43 | 多模态边界 API 与 mock | 有实现；状态见能力表 |
| [scripts/js/extract-component-screenshot.js](../scripts/js/extract-component-screenshot.js) | 脚本 | C34 | 输出候选组件裁图坐标 | 有实现；状态见能力表 |
| [scripts/js/extract-cssom.js](../scripts/js/extract-cssom.js) | 脚本 | C29 | 独立浏览器提取 CSSOM | 有实现；状态见能力表 |
| [scripts/js/extract-lazy-load.js](../scripts/js/extract-lazy-load.js) | 脚本 | C30 | 独立浏览器滚动触发懒加载 | 有实现；状态见能力表 |
| [scripts/js/extract-links.js](../scripts/js/extract-links.js) | 脚本 | C31 | 独立浏览器提取链接与分类 | 有实现；状态见能力表 |
| [scripts/js/extract-page-screenshot.js](../scripts/js/extract-page-screenshot.js) | 脚本 | C33 | 独立浏览器页面截图 | 有实现；状态见能力表 |
| [scripts/js/extract-shadow.js](../scripts/js/extract-shadow.js) | 脚本 | C32 | 可访问 Shadow DOM 提取 | 有实现；状态见能力表 |
| [scripts/js/extract-states-capture.js](../scripts/js/extract-states-capture.js) | 脚本 | C37 | 已退役状态采集入口，明确失败退出 | 已退役 |
| [scripts/js/extract-states-inventory.js](../scripts/js/extract-states-inventory.js) | 脚本 | C35 | 交互元素候选数组 | 有实现；状态见能力表 |
| [scripts/js/extract-structure-v2.js](../scripts/js/extract-structure-v2.js) | 脚本 | C28 | DOM 树、矩形与文本提取 | 有实现；状态见能力表 |
| [scripts/js/extract-visual-v2.js](../scripts/js/extract-visual-v2.js) | 脚本 | C36 | 按钮语义与外观启发式候选 | 有实现；状态见能力表 |
| [scripts/js/generate-source.mjs](../scripts/js/generate-source.mjs) | 脚本 | C53 | 翻译站固定数据文件生成静态源码 | 历史实验 |
| [scripts/js/map-dom.js](../scripts/js/map-dom.js) | 脚本 | C38 | DOM 矩形包含关系映射 | 有实现；状态见能力表 |
| [scripts/js/validate-extraction.js](../scripts/js/validate-extraction.js) | 脚本 | C39 | 旧提取校验，存在空对象假通过 | 阻断 |
| [scripts/linked-pages-recorder.py](../scripts/linked-pages-recorder.py) | 脚本 | C31 | URL/旧 JSON/保存 HTML 的链接清单 | 有实现；状态见能力表 |
| [scripts/pixel-diff.py](../scripts/pixel-diff.py) | 脚本 | C63 | 像素差异与热图 | 历史入口 |
| [scripts/placeholder-skeleton-generator.py](../scripts/placeholder-skeleton-generator.py) | 脚本 | C46 | Vue 占位盒子骨架与测试模板 | 有实现；状态见能力表 |
| [scripts/progressive-rewrite/README.md](../scripts/progressive-rewrite/README.md) | 文档 | C67–C79 | 翻译站实验说明；不采用其强制流程 | 历史文档 |
| [scripts/progressive-rewrite/SKILL.md](../scripts/progressive-rewrite/SKILL.md) | 文档 | C67–C79 | 翻译站实验说明；不采用其强制流程 | 历史文档 |
| [scripts/progressive-rewrite/blocks/actionbar/fragment.html](../scripts/progressive-rewrite/blocks/actionbar/fragment.html) | 实例 | C76 | actionbar：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/actionbar/original.html](../scripts/progressive-rewrite/blocks/actionbar/original.html) | 实例 | C76 | actionbar：原始结构参考 | 历史实验 |
| [scripts/progressive-rewrite/blocks/actionbar/script.js](../scripts/progressive-rewrite/blocks/actionbar/script.js) | 实例 | C76 | actionbar：行为示例 | 历史实验 |
| [scripts/progressive-rewrite/blocks/actionbar/style.css](../scripts/progressive-rewrite/blocks/actionbar/style.css) | 实例 | C76 | actionbar：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/blocks/float-fab/fragment.html](../scripts/progressive-rewrite/blocks/float-fab/fragment.html) | 实例 | C78 | float-fab：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/float-fab/script.js](../scripts/progressive-rewrite/blocks/float-fab/script.js) | 实例 | C78 | float-fab：行为示例 | 历史实验 |
| [scripts/progressive-rewrite/blocks/float-fab/style.css](../scripts/progressive-rewrite/blocks/float-fab/style.css) | 实例 | C78 | float-fab：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/blocks/input-area/fragment.html](../scripts/progressive-rewrite/blocks/input-area/fragment.html) | 实例 | C77 | input-area：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/input-area/script.js](../scripts/progressive-rewrite/blocks/input-area/script.js) | 实例 | C77 | input-area：行为示例 | 历史实验 |
| [scripts/progressive-rewrite/blocks/input-area/style.css](../scripts/progressive-rewrite/blocks/input-area/style.css) | 实例 | C77 | input-area：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/blocks/langbar/fragment.html](../scripts/progressive-rewrite/blocks/langbar/fragment.html) | 实例 | C75 | langbar：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/langbar/script.js](../scripts/progressive-rewrite/blocks/langbar/script.js) | 实例 | C75 | langbar：行为示例 | 历史实验 |
| [scripts/progressive-rewrite/blocks/langbar/style.css](../scripts/progressive-rewrite/blocks/langbar/style.css) | 实例 | C75 | langbar：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/blocks/model-selector/fragment.html](../scripts/progressive-rewrite/blocks/model-selector/fragment.html) | 实例 | C76 | model-selector：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/model-selector/script.js](../scripts/progressive-rewrite/blocks/model-selector/script.js) | 实例 | C76 | model-selector：行为示例 | 历史实验 |
| [scripts/progressive-rewrite/blocks/model-selector/style.css](../scripts/progressive-rewrite/blocks/model-selector/style.css) | 实例 | C76 | model-selector：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/blocks/nav/fragment.html](../scripts/progressive-rewrite/blocks/nav/fragment.html) | 实例 | C74 | nav：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/nav/script.js](../scripts/progressive-rewrite/blocks/nav/script.js) | 实例 | C74 | nav：行为示例 | 历史实验 |
| [scripts/progressive-rewrite/blocks/nav/style.css](../scripts/progressive-rewrite/blocks/nav/style.css) | 实例 | C74 | nav：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/blocks/result-area/fragment.html](../scripts/progressive-rewrite/blocks/result-area/fragment.html) | 实例 | C78 | result-area：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/result-area/script.js](../scripts/progressive-rewrite/blocks/result-area/script.js) | 实例 | C78 | result-area：行为示例 | 历史实验 |
| [scripts/progressive-rewrite/blocks/result-area/style.css](../scripts/progressive-rewrite/blocks/result-area/style.css) | 实例 | C78 | result-area：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/blocks/right-panel/fragment.html](../scripts/progressive-rewrite/blocks/right-panel/fragment.html) | 实例 | C78 | right-panel：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/right-panel/measure.json](../scripts/progressive-rewrite/blocks/right-panel/measure.json) | 实例 | C78 | right-panel：实测数据 | 历史实验 |
| [scripts/progressive-rewrite/blocks/right-panel/original.html](../scripts/progressive-rewrite/blocks/right-panel/original.html) | 实例 | C78 | right-panel：原始结构参考 | 历史实验 |
| [scripts/progressive-rewrite/blocks/right-panel/style.css](../scripts/progressive-rewrite/blocks/right-panel/style.css) | 实例 | C78 | right-panel：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/blocks/right-panel/style.full.css](../scripts/progressive-rewrite/blocks/right-panel/style.full.css) | 实例 | C78 | right-panel：完整样式样本 | 历史实验 |
| [scripts/progressive-rewrite/blocks/right-tabs/fragment.html](../scripts/progressive-rewrite/blocks/right-tabs/fragment.html) | 实例 | C78 | right-tabs：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/right-tabs/script.js](../scripts/progressive-rewrite/blocks/right-tabs/script.js) | 实例 | C78 | right-tabs：行为示例 | 历史实验 |
| [scripts/progressive-rewrite/blocks/right-tabs/style.css](../scripts/progressive-rewrite/blocks/right-tabs/style.css) | 实例 | C78 | right-tabs：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/blocks/side-ads/fragment.html](../scripts/progressive-rewrite/blocks/side-ads/fragment.html) | 实例 | C79 | side-ads：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/side-ads/style.css](../scripts/progressive-rewrite/blocks/side-ads/style.css) | 实例 | C79 | side-ads：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/blocks/tabs/fragment.html](../scripts/progressive-rewrite/blocks/tabs/fragment.html) | 实例 | C76 | tabs：静态结构片段 | 历史实验 |
| [scripts/progressive-rewrite/blocks/tabs/script.js](../scripts/progressive-rewrite/blocks/tabs/script.js) | 实例 | C76 | tabs：行为示例 | 历史实验 |
| [scripts/progressive-rewrite/blocks/tabs/style.css](../scripts/progressive-rewrite/blocks/tabs/style.css) | 实例 | C76 | tabs：组件样式 | 历史实验 |
| [scripts/progressive-rewrite/components/actionbar-map.json](../scripts/progressive-rewrite/components/actionbar-map.json) | 实例 | C69–C70、C79 | 区域/骨架产物或类名映射配置 | 历史资产 |
| [scripts/progressive-rewrite/components/nav-map.json](../scripts/progressive-rewrite/components/nav-map.json) | 实例 | C69–C70、C79 | 区域/骨架产物或类名映射配置 | 历史资产 |
| [scripts/progressive-rewrite/components/region-map/README.md](../scripts/progressive-rewrite/components/region-map/README.md) | 实例 | C69–C70、C79 | 区域/骨架产物或类名映射配置 | 历史资产 |
| [scripts/progressive-rewrite/components/region-map/div-sketch.html](../scripts/progressive-rewrite/components/region-map/div-sketch.html) | 实例 | C69–C70、C79 | 区域/骨架产物或类名映射配置 | 历史资产 |
| [scripts/progressive-rewrite/components/region-map/div-sketch.json](../scripts/progressive-rewrite/components/region-map/div-sketch.json) | 实例 | C69–C70、C79 | 区域/骨架产物或类名映射配置 | 历史资产 |
| [scripts/progressive-rewrite/components/region-map/region-map.html](../scripts/progressive-rewrite/components/region-map/region-map.html) | 实例 | C69–C70、C79 | 区域/骨架产物或类名映射配置 | 历史资产 |
| [scripts/progressive-rewrite/components/region-map/region-map.json](../scripts/progressive-rewrite/components/region-map/region-map.json) | 实例 | C69–C70、C79 | 区域/骨架产物或类名映射配置 | 历史资产 |
| [scripts/progressive-rewrite/components/right-panel-map.json](../scripts/progressive-rewrite/components/right-panel-map.json) | 实例 | C69–C70、C79 | 区域/骨架产物或类名映射配置 | 历史资产 |
| [scripts/progressive-rewrite/scripts/apply.js](../scripts/progressive-rewrite/scripts/apply.js) | 脚本 | C72 | 按 div 字符串边界替换片段并注入样式脚本 | 历史实验 |
| [scripts/progressive-rewrite/scripts/css-extract.py](../scripts/progressive-rewrite/scripts/css-extract.py) | 脚本 | C71 | 按类名提取 CSS，存在条数和长度截断 | 历史实验 |
| [scripts/progressive-rewrite/scripts/css-map.js](../scripts/progressive-rewrite/scripts/css-map.js) | 脚本 | C71 | CSS 类名映射，未保留完整条件上下文 | 历史实验 |
| [scripts/progressive-rewrite/scripts/dom-map.js](../scripts/progressive-rewrite/scripts/dom-map.js) | 脚本 | C70 | 保留原 DOM 结构，仅替换 class | 历史实验 |
| [scripts/progressive-rewrite/scripts/grab-dom.js](../scripts/progressive-rewrite/scripts/grab-dom.js) | 脚本 | C67 | 整页或单块渲染 DOM 保存 | 历史实验 |
| [scripts/progressive-rewrite/scripts/locate.js](../scripts/progressive-rewrite/scripts/locate.js) | 脚本 | C68 | 区块定位、结构与规则观察 | 历史实验 |
| [scripts/progressive-rewrite/scripts/multi-zoom-test.js](../scripts/progressive-rewrite/scripts/multi-zoom-test.js) | 脚本 | C73 | CSS zoom 矩形对比实验 | 历史实验 |
| [scripts/progressive-rewrite/scripts/nav-map-gen.py](../scripts/progressive-rewrite/scripts/nav-map-gen.py) | 脚本 | C70 | 导航类名映射配置生成 | 历史实验 |
| [scripts/progressive-rewrite/scripts/region-map.js](../scripts/progressive-rewrite/scripts/region-map.js) | 脚本 | C69 | 可见矩形聚类区域树与 SVG | 历史实验 |
| [scripts/progressive-rewrite/scripts/sketch-divs.js](../scripts/progressive-rewrite/scripts/sketch-divs.js) | 脚本 | C68 | 真实 DOM 深度的浅层骨架 | 历史实验 |
| [scripts/progressive-rewrite/scripts/trigger-extract.js](../scripts/progressive-rewrite/scripts/trigger-extract.js) | 脚本 | C67 | 触发单块并保存 DOM 与结构指纹 | 历史实验 |
| [scripts/python/pixel-diff.py](../scripts/python/pixel-diff.py) | 脚本 | C62 | 像素差异与热图 | 局部已验 |
| [scripts/python/test-interactions.py](../scripts/python/test-interactions.py) | 脚本 | C66 | 启发式交互探测，非业务验收 | 有实现；状态见能力表 |
| [scripts/resource_harvester.py](../scripts/resource_harvester.py) | 脚本 | C42 | 网络响应资源保存与 manifest | 有实现；状态见能力表 |
| [scripts/test-p0-pipeline.py](../scripts/test-p0-pipeline.py) | 脚本 | C44、C84 | 固定翻译站坐标的实验测试 | 有实现；状态见能力表 |
| [scripts/wrappers/codegen.mjs](../scripts/wrappers/codegen.mjs) | 包装 | C81 | codegen 的 pnpm CLI 包装 | 部分阻断；见能力表 |
| [scripts/wrappers/inspect.mjs](../scripts/wrappers/inspect.mjs) | 包装 | C81 | inspect 的 pnpm CLI 包装 | 部分阻断；见能力表 |
| [scripts/wrappers/query.mjs](../scripts/wrappers/query.mjs) | 包装 | C81 | query 的 pnpm CLI 包装 | 部分阻断；见能力表 |
| [scripts/wrappers/serve.mjs](../scripts/wrappers/serve.mjs) | 包装 | C81 | serve 的 pnpm CLI 包装 | 部分阻断；见能力表 |
| [scripts/wrappers/snapshot.mjs](../scripts/wrappers/snapshot.mjs) | 包装 | C81 | snapshot 的 pnpm CLI 包装 | 部分阻断；见能力表 |
| [scripts/wrappers/sync-agent-rules.sh](../scripts/wrappers/sync-agent-rules.sh) | 脚本 | C82 | 历史平台规则复制，源路径已失效 | 阻断 |
| [scripts/wrappers/sync-skills.mjs](../scripts/wrappers/sync-skills.mjs) | 脚本 | C82 | 历史平台 Skill 同步，源路径已失效 | 阻断 |
| [scripts/wrappers/validate.mjs](../scripts/wrappers/validate.mjs) | 包装 | C81 | validate 的 pnpm CLI 包装 | 部分阻断；见能力表 |
| [setup.bat](../setup.bat) | 安装 | C83 | Python 依赖与浏览器安装入口 | 有实现；本次未运行 |
| [setup.sh](../setup.sh) | 安装 | C83 | Python 依赖与浏览器安装入口 | 有实现；本次未运行 |
| [templates/nextjs-clone/package.json](../templates/nextjs-clone/package.json) | 模板 | C80 | Next.js 基础模板的 package.json | 有文件；未独立验收 |
| [templates/nextjs-clone/src/app/layout.tsx](../templates/nextjs-clone/src/app/layout.tsx) | 模板 | C80 | Next.js 基础模板的 layout.tsx | 有文件；未独立验收 |
| [templates/nextjs-clone/src/app/page.tsx](../templates/nextjs-clone/src/app/page.tsx) | 模板 | C80 | Next.js 基础模板的 page.tsx | 有文件；未独立验收 |
| [templates/nextjs-clone/src/globals.css](../templates/nextjs-clone/src/globals.css) | 模板 | C80 | Next.js 基础模板的 globals.css | 有文件；未独立验收 |
| [templates/nextjs-clone/src/lib/utils.ts](../templates/nextjs-clone/src/lib/utils.ts) | 模板 | C80 | Next.js 基础模板的 utils.ts | 有文件；未独立验收 |
| [tsconfig.base.json](../tsconfig.base.json) | 工程配置 | C84 | 依赖锁定、工作区、格式、编译或测试配置：tsconfig.base.json | 配置 |
| [tsconfig.json](../tsconfig.json) | 工程配置 | C84 | 依赖锁定、工作区、格式、编译或测试配置：tsconfig.json | 配置 |
| [turbo.json](../turbo.json) | 工程配置 | C84 | 依赖锁定、工作区、格式、编译或测试配置：turbo.json | 配置 |
| [vitest.config.ts](../vitest.config.ts) | 工程配置 | C84 | 依赖锁定、工作区、格式、编译或测试配置：vitest.config.ts | 配置 |
| [vitest.workspace.ts](../vitest.workspace.ts) | 工程配置 | C84 | 依赖锁定、工作区、格式、编译或测试配置：vitest.workspace.ts | 配置 |
