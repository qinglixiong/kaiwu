# 部署形态（overlays）

base 在 `../部署清单.yaml`，这里只放差异。现在接了 **static** 一套。

## 再加一套（比如整机自托管）

1. `mkdir targets/self-hosted`，复制 `static/清单.yaml` 进去；
2. 改 `hosting / url / access / rollback / runtime`，保留 `enabled: true`；
3. 状态清单 `部署清单.yaml` 的 `forms:` 里本来就有它的名字，无需改；
4. 跑 `node J_governance/J06_scripts/脚本/检查全部.mjs --quiet`。

**不要**在 overlay 里写 base 的键（`site / outdir / build / quality_gate / channel / workflow / secrets`）——重复即红灯，防止两处参数打架。

## 停用一套

把 `enabled` 改成 `false`：门禁只校验形状，不要求产物存在；验收台上显示"未启用"（灰）。
