# 平台治理（platform-governance）

导航：[平台基础建设域总索引](../README.md)。

本轮只建 README：职责与依赖，未展开设计与验收。

## 职责

维护不可逆决策记录、工程标准、资产登记表与架构文档树；治理事实单源存放，其他入口只链接不复制。

## 位置与现状

- ADR：[`decisions/adr`](../../../decisions/adr/)，一篇一主题，只记架构、契约、安全、发布类不可逆决策。
- 标准：[`standards`](../../../standards/)，含准入策略、语言体系、发布版本、密钥许可等条目。
- 资产登记表：[资产版本清单.json](../../../standards/资产版本清单.json)，资产版本与成熟度的唯一事实源。
- 本架构树：[`architecture/platform-foundation`](../README.md)。

## 规则

一个主题只有一个 owner；标准条文、版本与成熟度不在第二份文件复述。文档防腐规则唯一 owner：[QUALITY-STANDARDS.md](../frontend-assets/QUALITY-STANDARDS.md)。

## 不做什么

- 不在治理文档里堆任务卡、交付台账或过程快照。
- 不手工维护被登记表覆盖的版本与成熟度数据。
