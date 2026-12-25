# project-gate

> 消费侧桶 `public` · 种类 `test-suites` · 版本 `0.1.2` · 来源 `platform/public/test-suites/project-gate`

> **状态：pinned legacy copy / transitional-legacy。** 仅为兼容存量参考项目保留；该副本仍执行旧固定目录准入，不符合 ADR-0075 的目标政策。新产品不得安装或升级 `project-gate 0.1.2`；现有副本不得静默覆盖。平台目标以 ADR-0075 和平台当前能力包说明为准。

## 职责

项目级自包含质量门：把“项目顶层准入 + 面内结构 + 契约声明集 + 复制资产凭证”从平台治理源码解耦为一个可拷源码分发的版本化能力包。
项目把本包装到 `assets/project-gate/`，`check.mjs` 只做本地相对导入；整目录拷离主仓后仍可直接执行 `node check.mjs`。

## 契约面

只暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源实现为 `src/admission.mjs`，数据为随包固定的 `data/admission.json` / `data/asset-manifest.json`。
公开函数：`checkProjectDir(dir)`、`gateProfile()`、`loadGateDefinition()`、`loadGateManifest()`。

## 升级与退出

升级走显式同步：`node platform/tools/copy-asset.mjs --diff <项目> project-gate` 查看差异，确认后 `--force` 同步并重跑项目 `check.mjs` 与 `tests/*.test.mjs`。
退出：删除项目 `assets/project-gate/` 并把 `check.mjs` 的引用改回自持实现；本包不注册、不上报、不依赖其它能力包。

## 数据版本

`data/admission.json` 与 `data/asset-manifest.json` 是平台唯一事实源在打包时的冻结副本；平台口径变更时提升本包版本并重新拷入项目，不自动传播。