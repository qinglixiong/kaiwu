# 地基文档

地基既是项目，也是项目可选择的底座。本页是地基文档与技能的入口，不复制正文。

## 文档槽位

| 槽位 | 状态 | 落点 |
|---|---|---|
| 需求 | 生效 | `foundation/文档/需求/需求清单.md` |
| 规格 | 生效 | `foundation/文档/规格/地基能力规格.md`、`foundation/文档/规格/反馈体系规格.md`（确认/提示/浮层的唯一约定源） |
| 架构 | 生效 | `foundation/文档/架构.md`（当前结构 + 目标态合一，取舍与依据写入本文） |
| 契约 | 生效 | `foundation/文档/契约/接口.md`、`foundation/文档/契约/数据.md` |
| 接口契约（逐缝） | 生成 | `foundation/接口契约.md`（真相源 = 各缝旁 contract.md；llms.txt「接口契约」节同文） |
| 规范 | 生效 | `foundation/文档/规范/代码.md`、`foundation/文档/规范/测试.md`、`foundation/文档/规范/文档.md` |
| 教程 | 生效 | `foundation/文档/教程/` |
| 操作指南 | 生效 | `foundation/文档/操作指南/` |
| 验收 | 生效 | `foundation/文档/验收/验收清单.md` |
| 控制面 | 生效 | `foundation/文档/控制面.md` |
| 绑定表 | 生效 | `foundation/文档/绑定表.md` |
| 资产体系 | 生效 | `foundation/文档/资产体系.md` |
| 商业化 | 生效 | `foundation/文档/商业化.md` |
| 表格体系蓝图 | 生效 | `foundation/文档/表格体系蓝图.md`（总体设计、能力矩阵与分期） |
| 表格矩阵 | 生效 | `foundation/文档/表格矩阵.md`（行为细则与验收覆盖，不重复设计） |
| 门禁清单 | 生成 | `foundation/文档/门禁清单.md` |
| 认知地图 | 生效 | `foundation/文档/认知地图.md`（三张地图：运行时 45 层 / 生命周期 / 计算机纵深；现象→层→目录速查） |

## 技能入口

- `foundation/技能/README.md`：地基专属技能。
- 通用控制面：工作区根 `AGENTS/`。

## 当前入口

- AI 读 `foundation/AGENTS.md`；人读根 `README.md` 与本页。
- 读地基：先看当前状态，再按本页指向取当前有效文档。
- 地基只写"怎么跑"的机制；驾驶舱业务文档（产品、数据模型、信息流水/后台/数据层决策、AI 会话协作）在 `projects/cockpit/文档/`。
- 历史不留在文档；Git 提交是历史。信息三分与归位判据见控制面 `AGENTS/文档/参考/信息归位.md`（槽位契约唯一源 `AGENTS/文档/归位表.json`，自检按表校验本文档树）。
