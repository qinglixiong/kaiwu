# project-gate

> 消费侧桶 `public` · 种类 `test-suites` · 版本 `0.1.2` · 来源 `platform/public/test-suites/project-gate`

> **状态：pinned legacy copy / transitional-legacy。** 仅为兼容存量参考项目保留；该副本仍执行旧固定目录准入，不符合 ADR-0075 的目标政策。新产品不得安装或升级 `project-gate 0.1.2`；现有副本不得静默覆盖。平台目标以 ADR-0075 和平台当前能力包说明为准。

## 职责

项目级自包含质量门：把“项目顶层准入 + 面内结构 + 契约声明集 + 复制资产凭证”从平台治理源码解耦为一个可拷源码分发的版本化能力包。
项目把本包装到 `assets/project-gate/`，`check.mjs` 只做本地相对导入；整目录拷离主仓后仍可直接执行 `node check.mjs`。

## 契约面

只暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源实现为 `src/admission.mjs`，数据为随包固定的 `data/admission.json` / `data/asset-manifest.json`。
公开函数：`checkProjectDir(dir)`、`gateProfile()`、`loadGateDefinition()`、`loadGateManifest()`。

## 存量迁移与退出

本副本仅为 pinned legacy 0.1.2 兼容快照。不得运行旧版 `--force` 升级指令，不得将它安装到新产品。现有项目应保持版本锁定，直到 ADR-0075 的新 gate 与项目声明契约正式发布，并具备逐项目迁移和回滚方案。

退出时先检查 `check.mjs` 等真实消费者，将其迁移到新 gate 或项目自持的安全检查，再删除 `assets/project-gate/`；不得直接删除仍被引用的副本。


## 数据版本

`data/admission.json` 与 `data/asset-manifest.json` 是平台唯一事实源在打包时的冻结副本；平台口径变更时提升本包版本并重新拷入项目，不自动传播。