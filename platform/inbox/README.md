# 内化暂存槽（platform/inbox）

## 是什么

内化暂存槽位是正式三分桶（`frontend`、`backend`、`public`）之外的独立暂存区，承载待内化外部资产；它不属于任何消费侧桶，也不是对外分发的能力包目录。判定式唯一正本见 `platform/governance/standards/准入定义.json` D14.inbox-slot。

## 准入判定

封闭判定：来源外部、尚未完成内化与许可核对的资产落在 `platform/inbox/`；此处不设种类词表、不持有 `.provenance.json` 与 `.capability.json` 凭证身份、不参与项目运行与资产分发。仓库根起算的路径深度与段数仍守 D11 封顶（目录 ≤6 级、路径 ≤7 段）。

## 何时迁出

资产完成内化并满足 versioned、contractSurface、removable 三条件、登记资产版本清单后，按 D3–D5 的桶→种类→能力包口径迁入对应消费侧；未通过内化判定的资产直接清理出本槽位，不归档。
