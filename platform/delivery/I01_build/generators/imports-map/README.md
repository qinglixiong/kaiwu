# imports-map · 层公开面别名映射生成器

## 这是什么
把"每层的公开面（`src/index.mjs`）"投影成根 `package.json`（平台根 `platform/` 不再有第二份） 的 `imports` 别名映射：
每层一个别名 `#<层码小写>`（如 `#d06`、`#a06`），**只**指向该层 `src/index.mjs`。

## 为什么（R-ARCH-05 入口封装·更好线）
- 跨层引用写 `import {…} from '#d06'`，Node 经 `imports` 字段解析到 D06 的 index 正门。
- 想翻墙 `import … from '#d06/invariant.mjs'`？该子路径未在 imports 列出，Node **原生拒绝**
  （`ERR_PACKAGE_IMPORT_NOT_DEFINED`）——违规在解析时就跑不起来，比门禁事后检测强一档。
- 零 npm 依赖、零 node_modules、零构建步骤：`imports` 是 package.json 元数据，克隆即跑。
- 相对路径会绕过 imports 字段，故门禁另堵"跨层相对 src 引用"（须用 #别名），两者合起来＝完整强制。

## 唯一源与投影
- 唯一事实源＝各层 `src/index.mjs` 的存在与位置（机器扫描，含 A10 的 `shells/console/src/index.mjs`）。
- 产物＝根 `package.json`（投影，**勿手改**）。层公开面变了（新增/移动 index）→ 重跑本生成器。

## 用法
- 重建：`node delivery/I01_build/generators/imports-map/build.mjs`
- 比对：`node delivery/I01_build/generators/imports-map/build.mjs --check`
- 看守门禁：`governance/J03_rules/门禁/检查依赖方向.mjs`（别名→层映射、跨层相对 src 判红、imports 新鲜度、原生拒绝负例自测）。
- 统一编排：`delivery/I01_build/build-all.mjs` 按依赖序重建。