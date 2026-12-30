---
name: absorb-external-assets
description: Decide and execute how Kaiwu takes an external open-source or commercial capability: adopt as licensed material, or reimplement from behavior and specification as a fully self-owned asset.
when: A task proposes adopting, copying, wrapping, reimplementing, replacing, or distributing an external project, library, component, template, or service.
---

# 外部能力吸收

外部东西只有两条路：**当材料**，或**自己重画**。按许可能否放行自由处置分流，不建登记台账，不跟踪上游。

## 分档

1. **材料（许可放行）**：许可允许自由商用、修改、再分发，且只要求保留版权/许可声明（MIT、ISC、BSD、Apache-2.0、CC0 等）。原样落盘，许可与声明随文件保留（例：`icons/svg-icons/appearance/svg/LICENSE`），在资产 `manifest.thirdPartyDependencies` 写明来源与许可，其余不欠。
2. **重画（受限或要完全自主）**：许可受限（copyleft、商用限制）、来源不明，或要求产物完全自主时，不搬表达。只取公开行为、公开规格（标准、WAI-ARIA、交互约定）或互操作观察，用我们自己的模型、契约、令牌、代码与素材做到等价；产物零上游依赖、零声明义务、可任意处置。

## 重画三问（全「能」才算自己的）

- 把上游仓库整个删掉，仍能构建和运行？
- 能任意改许可、任意分发，不欠任何声明或追踪？
- 仓库里没有它的源码、测试夹具、文案、素材残留？

## 边界

- 重写只解决表达；专利、商标、商业秘密与字体/图标专属授权不因此消失，商业发布前按 `法律与许可.md` §5 单独核对。
- 不得一边照搬表达一边宣称重画；不得把未附带 LICENSE 当作许可已消除。
- 行为等价只对我们自己的规格与用户可见效果验收，不以逐像素复刻上游为目标，除非业务明确要求。
- 接入后产物按平台资产活样板形态落地：公开入口 + 契约 + 皮肤 + stories 活样例 + 页面真消费 + 等价测试。

## 交付

材料：来源、版本、许可与声明所在文件。重画：行为规格、与上游的依赖/素材自检三问、等价验收证据、未覆盖风险。
