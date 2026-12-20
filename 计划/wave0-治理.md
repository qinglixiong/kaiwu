# Wave 0 治理计划（核心集登记 + 契约冻结 + 并行施工协议）

> 会话：治理会话（Wave 0，串行）。仓库根：/Users/mac/Desktop/headless-shell/分层重构。
> 基线证据：`检查全部.mjs --quiet` → 25/25 全绿；分支 main；远端 origin（GitHub ssh:443）；core.hooksPath=.githooks。

## 目标与完成定义

1. 核心集（规模档·中）登记进 `分层标准.md`，机动层保持层卡 todo。
2. 旧地基通用缝契约迁移并冻结到 `D_domain/D08_port/contracts/`、`B_edge/B07_contract/contracts/`（条款式 .md）。
3. 并行施工协议：`J09_control_plane/加载协议.md` 增节（指针）+ `J04_skills/流程/并行施工流程.md`（唯一详则）。
4. `.githooks/pre-commit` 适配并行：链接 worktree / KAIWU_PARALLEL=1 时产物只本地重建供门禁比对、不跟进提交；CI 与 post-commit 不改（主干严格门禁不动）。
5. 统一检查全绿 → 重建验收台 → push 走 GitHub Actions → 发布后验证证据链。

完成判据：25/25 绿；D08/B07 契约文件齐备且状态冻结；协议两处落盘且链接可达；pre-commit 仍调用检查全部.mjs（脚本可用性门禁）；CI success 且线上 commit == HEAD。

## 门禁约束（已核对，改动必须满足）

- 检查层表口径：扫 AGENTS/分层标准/认知地图/规则清单 的总数表述（共N层/10域N层/N张层/要求N层齐全）必须=83。核心集登记用「启用 30 个层槽」等措辞，避开上述模式；不动 §三 域标题层数、§三·二 环位合计、§十二 份数。
- 检查文档：白名单只管 根AGENTS/J02/J09；J04 流程卡与 D08/B07 契约 .md 不受白名单限制；全部 md 相对链接必须可达（新文件避免相对链接或确保可达）。
- 检查层结构：层内仅 Markdown = todo；出现产物类扩展名 = built 且需声明门禁。契约用 .md → D08/B07 保持 todo（契约冻结是治理输入，层实现 Wave 1 才建），不产生 none 治理债。
- 检查目录结构/词典：`contracts` 已在 §十三 词典登记，子目录合法。
- 检查脚本可用：pre-commit 必须含「检查全部.mjs」；post-commit 必须含 LOCAL_PUBLISH/发布验收台.mjs/--if-changed（不改 post-commit）。
- 检查流水线：.github/workflows/deploy.yml 必须与 I08 模板逐字节一致 → 不改 workflow。

## 契约迁移映射（只迁通用缝，业务模块不迁）

D08_port/contracts/（11 份，源 foundation/kernel/ports/*.contract.md）：
clock / id / logger / data-source / mail / auth / assembly / runtime / service-adapter / admin / admin-caller。

B07_contract/contracts/（2 份）：
- server.md ← foundation/kernel/ports/server.contract.md（NormalizedRequest/ApiResult/ServerApiFactory/单入口路由/响应头；SqlStore/KV 形状随入口契约保留，实现 Wave1 落 E04/F07）。
- remote-wire.md ← foundation/backends/remote/contract.md 的接口面+wire 条款（REST 数据路由 /query /grouped /keys /aggregate、错误形状、缓存策略 wire）。

不迁：betterauth/kv/local/memory/postgres/sql/sqlite/turso/zeptomail 适配器契约（Wave1 随 E/F 层迁）；edge/full-server/hotbox/static 部署契约（I05 已覆盖六形态）；shell/primitives 设计契约（A10/A02 已建）；7 个业务模块契约。

冻结口径：保留全部行为条款/限制/不支持与数值口径（会话7天、重置token30分钟、限流5次/15分钟、密码≥6、KV值≤65535、表名白名单等）；「实现」节注明迁移源路径与待迁入层，新实现 Wave1 落地后必须过本契约。

## 并行机制设计

- 认领：一域一分支一 worktree（如 ../kaiwu-E_data，分支 wave1/E_data）；分支名即认领，治理会话维护核心集登记。
- 所有权：S2=E_data；S3=F_infrastructure+H_cross_cutting；S4=D_domain(D08只读)+C_application；S5=A_client/A03,A06+I_delivery/I03；治理=J_governance+共享源。
- 共享源单写者（仅治理）：分层标准/目录词典/规则清单/A10令牌主题/检查脚本/J10壳/package.json+锁文件/.githooks/.github/I05清单/I08模板。
- 隔离：git worktree add（或独立 clone + KAIWU_PARALLEL=1）；pre-commit 检测链接 worktree 自动进入并行模式。
- 产物：并行会话本地重建供字节比对门禁，但不提交 out/index.html；治理合并后统一 --fix 重生成入库 → 无产物冲突。
- 合并门禁：治理把分支合入 main 前，在合并树跑 检查全部 --fix --status 全绿 → 重生成产物 → 提交 → push → CI 严格门禁 + 发布后验证。
- 提案队列：共享源/契约改动需求 → GitHub Issue（标题带层码+提案），治理会话统一裁决；不另建常驻文档。

## 步骤与验证

1. 登记核心集（分层标准 §七 后增 §七·一）→ 跑 检查层表口径。
2. 写 D08/B07 契约 .md → 跑 检查目录结构/检查文档/检查层结构。
3. 写 J04 流程卡 + 加载协议增节 → 跑 检查文档（链接）。
4. 改 pre-commit → 跑 检查脚本可用。
5. 检查全部 --fix --status 全绿 → 重建验收台 → 提交 → push → 发布后验证。

每步跑对应门禁，红即停修。回滚：git revert 本次提交；pre-commit 恢复原样（产物跟进提交）。

## 风险与取舍

- 契约 .md 使 D08/B07 仍显示 todo：这是机械判定（无代码），契约冻结≠层已建；Wave1 建层并声明门禁后转 ok。已在协议说明，避免误读。
- 不改 CI：CI 已是主干严格门禁与并发锁，并行适配放在 pre-commit 即可，削弱面最小。
- 旧契约数值口径全部保留，迁移不盲抄；Wave1 实现若达不到契约即红灯。