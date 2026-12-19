# 分层重构

独立演进的重构项目：以分层骨架（A 客户端 … J 治理，共十域）承载从原项目拆解、重建的代码与规范。

## 从哪看起

- `skeleton/AGENTS.md`：三条总则（依赖朝内、内核纯、外圈适配）与层码规则。
- `skeleton/J_governance/J02_docs/分层标准.md`：层定义、准入标准、文档纪律。
- `skeleton/J_governance/J03_rules/规则清单.md`：可检查的规则与门禁。
- `skeleton/J_governance/J06_scripts/脚本/检查全部.mjs`：统一检查入口。

## 现状

骨架已成型，各层目前只有约定卡（README），实现按层逐步搬入。设计与这套流程有关的说明只写在上述文件中，本 README 不复制规则内容。
