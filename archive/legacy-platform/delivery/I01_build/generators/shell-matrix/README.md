# shell-matrix 生成器

把 A10 壳契约与各壳能力声明（`shells/<name>/capabilities.json`）投影成给人看的壳能力矩阵：平台底线槽位/能力/职责、槽位供给矩阵、壳级能力矩阵、各壳摘要（适配器、契约版本、可选增强缺口）。

用法：`node platform/delivery/I01_build/generators/shell-matrix/build.mjs`（重建）；`… --check`（只比对，不一致退出 1）。

唯一真源：`design-system/A10_design_system/shells/contract/shell-contract.json` 与 `shells/<name>/capabilities.json`；产物 `shells/contract/capability-matrix.md` 为投影，不手改。
