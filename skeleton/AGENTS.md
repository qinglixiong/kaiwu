# AGENTS.md — 项目结构索引（先读我）

> 本项目按六边形（端口与适配器）+ DDD 分层：**层就是目录，层码就是目录前缀（A01…J08），依赖只能朝内**。
> 完整层表与规则：`J_governance/J02_docs/分层标准.md`；学习导读：`J_governance/J02_docs/认知地图.md`。
> **开工加载顺序（必须）**：先读本页 → 再读 `J_governance/J09_control_plane/加载协议.md` → 再按任务按需读对应层 README / 文档。**任何按卡施工/派工会话同样先读本页与加载协议：第一回合只出归口回执（加载协议 §七）并停下，等用户回「开工」后再建 worktree/改文件。**
> **通用流程**：`J_governance/J04_skills/流程/交付与复盘流程.md`（开工→计划→执行→验证→复盘回写，每轮走完）；文档纪律见 `J_governance/J02_docs/分层标准.md` §十二。

## 四条总则

1. **依赖朝内**：`A_client / B_edge → C_application → D_domain`；`E_data / F_infrastructure / G_ai` 依赖 `D_domain/D08_port` 并实现它；`H_cross_cutting` 可被任何层用；`I_delivery / J_governance` 属开发期，不被运行时依赖。
2. **内核是纯的**：`D_domain` 只写业务规则（聚合、实体、值对象、领域服务、领域事件、不变量、策略），不 import 框架/数据库/网络/UI/时间/随机，不产生副作用；需要外部能力只在 `D_domain/D08_port` 声明接口。
3. **外圈做适配**：界面、接口、数据库、消息、模型、文件等具体实现全部住在外圈层，经端口接入；`C_application/C05_composition_root` 是唯一允许认识所有层的地方（只接线，不写规则）。
4. **对标行业标准**：代码命名、目录结构、架构模式、契约接口、工程实践、交互与视觉一律用行业通用说法与顶级共识做法，不自创叫法、不凑合；常态对标方法唯一源＝`J_governance/J04_skills/技能/industry-best-practice/SKILL.md` §零，默认生效、不必用户提醒。

## 目录 = 层（域字母 A–J，层码 = 域字母 + 两位层序号）

| 域目录 | 六边形环位 | 包含层 |
|---|---|---|
| `A_client` | 驱动适配（端侧） | A01_view … A10_design_system |
| `B_edge` | 接入与边缘 | B01_dns、B02_cdn、B03_compute、B04_load_balancer、B05_api_gateway、B06_bff、B07_contract |
| `C_application` | 内圈编排 + 装配根 | C01_service … C04_scheduler；C05_composition_root = 装配根（最外层特例） |
| `D_domain` | 内核 + 端口 | D01_service … D09_policy；D08_port = 端口声明 |
| `E_data` | 被驱动适配（数据） | E01_repository … E09_replication |
| `F_infrastructure` | 被驱动适配（外部） | F01_message_bus … F07_kernel_capability |
| `G_ai` | 被驱动适配（AI/数据） | G01_data_pipeline … G09_training |
| `H_cross_cutting` | 横切能力 | H01_observability … H08_privacy |
| `I_delivery` | 开发期交付 | I01_build … I09_iac |
| `J_governance` | 开发期治理 | J01_product … J08_legal；J02_docs = 文档与契约；J09_control_plane = 控制面（加载协议）；J10_console = 验收台层（验收口径、发布预检与门禁；界面由派生项目 `projects/console` 承载） |

## 硬规则

- 代码属于哪层就放哪层目录；空层不建目录。
- 平台提供的层不建目录、不写代码：`B01_dns`、`B02_cdn`、`B04_load_balancer`、`I06_runtime`；只在 `I_delivery/I05_deploy` 配置与清单登记。
- 禁止反向依赖、禁止跨层直穿：视图层不得直接 import 数据层；内核只经 `D08_port` 认识外部。
- 业务规则只住 `D_domain`；`C_application` 只编排；`A_client`、`E_data`、`F_infrastructure`、`G_ai`、`H_cross_cutting` 不藏业务规则。
- 单测随层住（`<层目录>/*.test.*`）；跨层集成、契约、端到端、验收测试放 `I_delivery/I03_test`。
- 进任何一层前先读该层 `README.md`（层约定卡：环位 / 放什么 / 不放什么 / 允许依赖 / 检查）；层约定卡均由层表生成，不手改。
- 新层：先过准入五问 → 登记进 `J_governance/J02_docs/分层标准.md` → 再建目录；默认追加到本域末尾。
- 门禁：`J_governance/J03_rules` 按层表校验目录结构、import 方向、内核禁 IO、文档白名单与链接；统一入口 `node J_governance/J06_scripts/脚本/检查全部.mjs`，红灯不得合并。
- 验收台：`node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs` 重建派生项目 `projects/console`（产物 `projects/console/out/index.html` + `chunks/` 入库，门禁逐字节比对；壳与导航片契约在地基 `I01_build/generators/derived-project`；目录树只做物理结构映射，文档树拥有 Markdown 正文，其他模块各自拥有生成视图，整站上传预算由发布预检守住）；本地日常开发统一走默认开发服务 `node 启动.mjs`（一个服务托管全部项目、页面右下角可切换，默认 `http://localhost:5180`，`/healthz` 以 `root` 标识本仓（启动器只复用同仓统一服务），端口被占用自动顺延；`打开验收台.command` 重建后走 `启动.mjs open /console/`，已有默认开发服务直接复用、不另起单项目进程；`启动.mjs console` 剖面只用于单独调试/交付，原 8787 本地预览已下线）；线上固定地址 `https://layered-console.rth1.xyz`（站点有访问密码，未认证 401），**发布主通道是 GitHub Actions：push 即构建+发布**（工作流 `.github/workflows/deploy.yml`，模板 `I_delivery/I08_pipeline/deploy.workflow.yml`，形态见 `I_delivery/I05_deploy/部署清单.yaml`）；线上仍按静态项目独立发布 `projects/console/out/`，与开发统一托管不冲突；本机 post-commit 只做检查，应急发布需 `.local/env.local` 设 `LOCAL_PUBLISH=1`；密钥只在 GitHub Secrets 与本机 `.local/env.local`（不入 Git）。
