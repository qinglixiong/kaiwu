# dependency-graph · 真实依赖图生成器

## 这是什么

扫描平台源码与项目源码里的**真实 import 实况**，产出 `governance/J02_docs/software-catalog/dependency-graph.json`
（schema `kaiwu.dependency-graph/1`），把「目录里手写声明的依赖」与「代码里实际发生的依赖」放在同一张图上对照。
对应 ADR-0048 决策 4 与规则 R-ARCH-12。

## 为什么

- 系统间依赖若只靠 `catalog.json` 的 `dependsOn` 手写，会与源码漂移；本生成器以源码为事实源投影出 `systemEdges`，
  门禁 `检查依赖图.mjs` 再校验每条实况系统边都被源系统的 `dependsOn` 或 `consumesApis` 覆盖。
- 项目侧 `projectEdges` 记录 `#platform/<sys>` 门面别名与 `#<层码>` 层别名的实际使用，门禁据此守门面边界：
  已开门面系统只许用 `#platform/<sys>`，无门面系统不许出现 `#platform/<sys>`。

## 唯一源与投影

- 源：`governance/J02_docs/software-catalog/catalog.json`（System/Component/API 实体，提供层码→系统、API owner、门面注解）、
  15 个 `platform/<system>/` 源码目录、`projects/*` 项目源码、根 `package.json`（别名映射，随源码变化进入缓存键）。
- 产物：`governance/J02_docs/software-catalog/dependency-graph.json`（**投影，勿手改**；JSON 不支持注释，
  「勿手改」口径写在产物首字段 `note`，措辞与既有 `GENERATED_HEAD` 一致）。

## 扫描口径

- 平台侧：按 catalog 每个 Component 的 `spec.path` 遍历；排除目录 `tests/`、`out/`、`absorbed/`、`node_modules/`，
  排除 `*.test.mjs`；只认 `.mjs/.js/.cjs`。收集静态 `import/export ... from '#<层码>'` 与动态 `import('#<层码>')`，
  得 `layerEdges`（from 层码 → to 层码，count）；再按层归属系统聚合为 `systemEdges`（跨系统，from→to，count，同系统边排除）。
- 项目侧：遍历 `projects/*`；排除目录 `out/`、`data/`、`tests/`、`node_modules/`，排除 `*.test.mjs`。
  收集 `#platform/<sys>` 与 `#<层码>` 引用，得 `projectEdges`（project, alias, system, count）。
- 只统计模块 specifier（import/export/import()）；注释、CSS 色值（如 `#b91c1c`）、模板字符串里的运行时 importMap 键
  都不是模块依赖，天然不计入。未在 catalog 归位的层码不进图（由 `检查依赖方向.mjs` 等门禁另行报错）。
- 输出确定性：数组按字典序排序、对象键按固定顺序、无时间戳；同输入两次构建逐字节一致。

## 产物结构（schema kaiwu.dependency-graph/1）

- `nodes.systems`：15 个系统，字段 `id / version / lifecycle / consumption / facade`（facade 为是否有 `kaiwu.dev/system-entry`）。
- `nodes.layers`：层码 → 系统名（83 层）。
- `nodes.projects`：项目 `id / runtime / systems / recipe`（recipe 取自 `project.json.recipe`，未声明为 null）。
- `layerEdges` / `systemEdges` / `projectEdges`：边数组，边含 `count`（出现次数）。
- `summary`：各类节点与边的计数。

## 用法

- 重建：`node platform/delivery/I01_build/generators/dependency-graph/build.mjs`
- 比对：`node platform/delivery/I01_build/generators/dependency-graph/build.mjs --check`
- 统一编排：`node platform/delivery/I01_build/build-all.mjs --only dependency-graph --no-cache`
- 看守门禁：`node platform/governance/J03_rules/门禁/检查依赖图.mjs`
- 测试：`node --test platform/delivery/I01_build/generators/dependency-graph/tests/`
