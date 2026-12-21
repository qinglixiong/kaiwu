# placement-tree · 归位决策树生成器

由 `J_governance/J02_docs/归位判定.json` 投影出 `J_governance/J02_docs/归位决策树.md`（docs-as-code，禁手改）。

- 重建：`node I_delivery/I01_build/generators/placement-tree/build.mjs`
- 比对：`node I_delivery/I01_build/generators/placement-tree/build.mjs --check`
- 看守门禁：`J_governance/J03_rules/门禁/检查归位判定.mjs`

口径：归位权威＝层边界（`层内结构/data/<码>.json` boundary；无 json 的层以分层标准§三 duty＋README 为准）。本包只投影归位判定源，不复制层边界正文；改归位只改源与层边界，重生成。