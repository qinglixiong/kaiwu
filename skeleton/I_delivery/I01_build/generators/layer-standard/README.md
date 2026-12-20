# layer-standard 生成器包

- 产物：`J_governance/J02_docs/层内结构/<层码>_<层名>层内结构标准.md`（42 份，生成物，禁止手改）。
- 源数据：`J_governance/J02_docs/层内结构/data/<层码>.json`（每层一份，唯一事实源）。
- 共享口径：`J_governance/J02_docs/层内结构通用范式.md`（14 维清单、三条线、AI 接入开发期通用要求，唯一一份）。
- 层名/环位：`J_governance/J02_docs/分层标准.md` 层表，经 `J_governance/J06_scripts/脚本/lib/layer-meta.mjs` 解析，不手抄。
- 用法：`node I_delivery/I01_build/build-all.mjs --only layer-standard` 重建；`--check` 只比对，过期/缺失/多余即红灯。
- 门禁：`J_governance/J03_rules/门禁/检查层内标准.mjs`（校验数据 schema、数据↔文件一对一、旧位置不得残留）。