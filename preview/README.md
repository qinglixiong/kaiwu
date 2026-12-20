# 验收台（preview/）

AI 开发的验收系统：一个入口看十层，每层分组，组内含 视图 / 文档 / 门禁规则。归属交付层 I（`skeleton/I_delivery/I01_build`），不属 A10。

## 结构

| 文件 | 角色 | 是否手改 |
|---|---|---|
| `index.html` | 门户外壳（导航、面包屑、iframe 舞台、深浅主题跟随） | 否，生成 |
| `manifest.json` | 唯一清单：10 层 × 条目（kind: view / doc / rules） | 否，生成 |
| `assets/views.js` | 内容包：每条的完整 HTML + 清单快照 | 否，生成 |
| `views/*.html` | 6 个设计系统视图页（源） | 是 |
| `publish/site-portal/index.html` | 线上单文件包（内联 views.js） | 否，生成 |

## 十层与来源

| 层 | 名称 | 目录 |
|---|---|---|
| A01 | 视图层 | `A_client/A01_view` |
| A02 | 交互层 | `A_client/A02_interaction` |
| A03 | 端侧状态 | `A_client/A03_state` |
| A04 | 领域 | `A_client/A04_domain` |
| A05 | 应用 | `A_client/A05_application` |
| A06 | 适配 | `A_client/A06_adapter` |
| A07 | 基础设施 | `A_client/A07_infrastructure` |
| A08 | 框架绑定 | `A_client/A08_binding` |
| A09 | 平台能力 | `A_client/A09_platform` |
| A10 | 设计系统 | `A_client/A10_design_system` |

- 每层自动挂：`README.md`（文档）、`J02_docs/层内结构/Axx_*.md`（层标准）、`J03_rules/规则清单.md` 中本层前缀的门禁表（A01→R-VW、A02→R-IX、A10→R-DS）。
- 没接入视图的层不隐藏，标「待接入」，文档照常可看。缺 `README.md` 直接构建失败——不允许空层冒充已接入。

## 命令

```bash
node skeleton/I_delivery/I01_build/build-portal.mjs          # 生成门户 + 清单 + views.js
node skeleton/I_delivery/I01_build/build-portal.mjs --check   # 只校验，不写盘
node skeleton/I_delivery/I01_build/build-publish.mjs          # 打成线上单文件
```

## 门禁 R-PV-01..06

| 编号 | 规则 |
|---|---|
| R-PV-01 | 入口 `preview/index.html` 存在，且只从 `assets/` 取内容，不越级引用 |
| R-PV-02 | 清单覆盖 `A_client` 下全部层，层数/名称与目录一致 |
| R-PV-03 | `VIEWS` 登记与 `views/` 目录双向一致（漏挂、孤儿都红灯） |
| R-PV-04 | 每个条目的 HTML 都进了 `views.js` |
| R-PV-05 | 视图内本地引用不悬空 |
| R-PV-06 | 发布包自包含：无相对路径、内联了内容包 |

## 加一条新预览（三步，不改壳）

1. 视图页丢进 `preview/views/`；
2. `build-portal.mjs` 的 `VIEWS` 加一行（id / 层 / 名称 / 文件）；
3. 跑 `build-portal.mjs` → `检查全部.mjs` → `build-publish.mjs`。

文档和门禁表不用登记：按层目录与规则前缀自动发现。
