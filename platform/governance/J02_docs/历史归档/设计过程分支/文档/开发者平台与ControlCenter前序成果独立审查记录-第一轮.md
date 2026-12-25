# 开发者平台与 Control Center 前序成果独立审查记录（第一轮）

> 审查分支：`review/developer-platform-audit-2026-12-26`
> 审查基线：PR #5 施工线 `work/developer-platform-stage0-1` 的证据提交 `152623229215ed0599857fa7265eb28aefc460ff`
> PR #5 当前可见状态：OPEN；关联 Actions run `51826280652` 与 `51826176790` 均 success。
> 本文是首席架构师独立审查记录，不是施工回执，不代表阶段 0–2 已验收。只记录已能由当前源码/设计直接支持的发现；未审查部分明确标为待审，不以推测代替事实。
> 本轮没有修改 PR #5、main、许可证、仓库可见性或生产资源。

---

## 1. 第一轮结论

**阶段 2.0.1 不能仅凭 128 项测试通过和 Actions 绿色就验收。**源码复核已发现多项实质性安全语义与验证缺口，包括：lease 成功提交缺少最终 fencing、发布 revision 可省略、过期核验仍可发布、幂等命中绕过完整身份策略、rejected intent 可重复处理、OIDC claims 未交叉绑定、revoked registration 被误报成功、临时 projectId 哨兵与合法 ID 冲突、commit/projection 快照可被引用篡改、核验多对象写入缺少原子边界，以及新增测试没有进入 PR 必需 CI。

这些不是风格意见，而是会影响身份授权、状态一致性、迟到 worker、公开投影和自动回归的行为问题。阶段 2.0.1 需要继续修正并重新复验。

总体架构方向暂时没有发现需要立即整体推翻的根本错误：公共发现面与私有控制面分离、产品仓库独立、平台能力按需消费、Control Center 可独立部署、低成本与可移植性等原则彼此基本一致。但这只是方向层面的初步判断；ADR-0069 与开发者平台架构的完整一致性、目标领域模型、身份与授权模型、部署适配器契约、AI-native 工作流是否可执行，仍需继续审查。

---

## 2. 已确认问题（需要修正）

### AUD-201：lease fencing 未覆盖成功核验提交路径

**严重程度：高；阶段 2.0.1 阻塞项。**

源码位置：`tooling/registration-simulator/src/registration-engine.mjs` 的 `runVerification`。

观察到的行为：

- 函数入口取得 lease，并把 Registration 推进到 `verifying`。
- 失败分支通过局部 `complete(...)` 调用 `db.validateLease(...)`。
- 但成功分支在获取 RepositoryFacts、读取声明、计算发布决策后，直接构造 `status: 'verified'` 的 Registration，并调用 `db.saveRegistration(...)`。
- 成功分支在该次持久化之前没有再次验证 leaseId、workerId、fencingRevision 和 leaseExpiresAt。

因此，如果 lease 在 worker 执行期间过期并被另一 worker 重新 claim，旧 worker 仍可能在成功路径写入旧结果。当前 F15 只在旧 worker 开始执行前就让 lease 过期，因此验证的是“入口时已失效”，没有验证“执行过程中 lease 过期、另一 worker 接管、旧 worker在最终提交前迟到”的竞态。

**修正要求：**

1. 所有核验结果写入必须经过同一个提交函数。
2. 提交函数在写入 Registration、Verification、PublicationDecision 和 CatalogSync 前，对 lease token 做最终 fencing 校验。
3. 最终提交必须同时校验 Registration expected revision，避免 lease 有效但业务快照已被其他事件推进。
4. 增加可控 fake port：在旧 worker 读取完 facts/声明后、最终提交前推进时钟并让 worker-2 claim 新 lease；旧 worker最终提交必须失败，所有状态与投影保持 worker-2/新 revision 的结果。
5. 测试必须检查 Registration、Attempt、Decision、CatalogSync、publisher queue 均未被旧 worker部分写入。

### AUD-202：发布接口未强制 revision fencing

**严重程度：高；阶段 2.0.1 阻塞项。**

源码位置：`registration-engine.mjs` 的 `publishCatalogSync` 与 `applyEvent` 的 `catalog_publish_succeeded/catalog_publish_failed` 分支。

观察到的行为：

- `publishCatalogSync({ projectId, decisionRevision, syncRevision, projection })` 中，只有调用方传入 revision 时才比较；省略 `decisionRevision` 或 `syncRevision` 不会拒绝。
- projection 也允许省略，并回退使用当前内存中的 queued projection。
- `applyEvent` 对发布成功/失败事件同样把 revision 比较写成可选判断。

这意味着接口并没有贯彻设计要求的“发布请求和迟到完成事件必须绑定 projectId + decisionRevision + syncRevision”。一个只持有 projectId 的旧调用者可以在状态已变化后，命中当前 queued sync 并发布当前 projection；这不能证明旧 worker 结果被 fencing。

**修正要求：**

1. 对发布开始和发布完成两个入口，decisionRevision、syncRevision 必须是必填参数。
2. 缺失、格式非法、与当前值不一致，一律返回稳定错误，不调用 publisher、不改变 CatalogSync。
3. 发布任务必须绑定不可变 projection snapshot 的摘要/版本；不得仅凭 projectId 在迟到时重新取“当前 projection”代替旧任务的输入。
4. 若内部事件仅供模拟器使用，也必须使用与真实异步完成回调相同的必填契约。
5. 增加缺 revision、只带一项 revision、旧 revision、projection 摘要不匹配、当前 revision 正常成功等独立测试。



### AUD-205：幂等命中发生在完整 OIDC 身份策略校验之前

**严重程度：高；阶段 2.0.1 阻塞项。**

源码位置：`registration-engine.mjs` 的 `submitRegistrationIntent`。

观察到的执行顺序是：

1. `oidc.verify(tokenHandle)` 取得 claims；
2. 仅用 `claims.repository_id` 构造幂等 scope；
3. 查询 Idempotency-Key；
4. 若命中且 request/instance hash 一致，直接返回既有 intent response；
5. 只有未命中时才调用 `evaluateWorkflowIdentity` 检查 issuer、audience、subject、ref、workflow_ref、时间窗与 JTI 重放。

因此，命中已有幂等记录的请求没有经过完整身份策略校验。即使底层 `oidc.verify` 负责 token 验签，它也不等同于本模块要求的 issuer/audience/repository subject/workflow/ref/时间/JTI 策略。应先完成身份策略验证，再决定是否允许幂等重放；同时明确合法重放时 JTI 的消费规则。

**修正要求：**

1. 在返回任何幂等缓存响应前，先验证 token 的完整 WorkflowIdentity 与当前策略。
2. 幂等记录必须与规范化身份边界绑定；至少核对 repositoryId、ownerId、instanceId 及所需 workflow 身份约束。
3. 无效 subject/ref/workflow、过期 token、错误 audience/issuer 不得通过命中旧 Idempotency-Key 获得响应。
4. 新增“先创建合法 intent，再用同 repositoryId 但 subject/ref/workflow 不合法的身份重放相同 key”的端到端拒绝测试。
5. 保留合法相同身份/相同 key 的幂等行为，并定义重复 JTI 与新 JTI 的差异。

### AUD-206：rejected Intent 未被 processIntent 当作终态处理

**严重程度：中高；阶段 2.0.1 阻塞项。**

源码位置：`registration-engine.mjs` 的 `processIntent`。

当前入口只对 `succeeded` 与 `cancelled` 返回幂等重放，对 `processing` 返回处理中；没有对 `rejected` 做终态处理。失败路径 `rejectWith` 会将 intent 状态写为 `rejected`，但后续再次调用 `processIntent({intentId})` 仍会继续执行，可能重复读取仓库、重复写 Attempt，或在 Registration 已 rejected 时尝试非法状态迁移。

**修正要求：**

1. 明确 Intent 状态机及终态；`rejected` 应默认终态，除非设计明确规定创建新 Intent 进行重试。
2. 对 rejected intent 重复 process 必须返回稳定的原结果/终态错误，不得重新执行仓库读取或创建 Attempt。
3. 增加声明非法、仓库绑定冲突、projectId 冲突后重复 process 的独立测试；断言 Repository Port 读取计数与 Attempt 数不再增加。


### AUD-207：OIDC 的 subject、repository、repository_id 与 workflow_ref 未做交叉绑定

**严重程度：中高；阶段 2.0.1 阻塞项。**

源码位置：`tooling/registration-simulator/src/oidc-policy.mjs` 的 `evaluateWorkflowIdentity`。

当前实现分别检查 `sub` 是否在 allowedSubjects、`ref` 是否在 allowedRefs、`workflow_ref` 是否在 allowedWorkflowRefs，但没有验证这些 claims 是否指向同一个仓库/所有者/分支/工作流，也没有从 subject/ref/workflow_ref 解析并与 `repository`、`repository_id`、`repository_owner_id` 交叉比较。后续 Repository Port 会验证 repository_id 和 owner_id，但没有完整验证 identity.repository 与 workflow_ref 的一致性。

真实 GitHub 签名 token 的 claims 由 GitHub 生成，不能把该模拟器缺口直接等同于可伪造真实 JWT；但阶段 2.0 的策略契约明确要求身份字段绑定，模拟器必须拒绝内部矛盾的规范化身份，才能证明授权决策正确。

**修正要求：**

1. 将允许的仓库身份策略定义为结构化记录，而不是三组互不关联的字符串 allowlist。
2. 验证 `sub`、`repository`、`repository_id`、`repository_owner_id`、`ref`、`workflow_ref` 彼此一致。
3. workflow_ref 必须属于同一个 repository，且路径/ref 与允许的工作流策略一致。
4. 增加交叉拼接 claims 测试：每个单字段都分别在 allowlist，但组合来自不同仓库/owner/workflow 时必须拒绝。

### AUD-208：revoked Registration 可接受新 Intent，但被误报为 succeeded

**严重程度：中高；阶段 2.0.1 阻塞项。**

源码位置：`registration-engine.mjs` 的 `submitRegistrationIntent`、`processIntent` 和 `runVerification`。

当前提交阶段通过 `db.findByRepository(repositoryId)` 复用已有 Registration，没有区分其是否已 revoked。处理阶段调用 `runVerification` 时，若 Registration 是 terminal revoked，函数直接返回 `{ registration, errorCode: null, lateWriteRejected: true }`；随后 `processIntent` 仅按 `errorCode` 是否为空决定 Intent 状态，因此会把没有实际执行核验的 Intent 标为 `succeeded`。

这没有复活 Registration，但会产生“登记成功/核验成功”的错误任务状态，并且没有实现设计中“revoked 记录不可复活；若重新登记必须创建新的历史记录并走明确流程”的要求。

**修正要求：**

1. 对已 revoked 的 Registration，默认拒绝复用并返回明确 terminal 错误。
2. 若产品允许重新登记，必须通过显式新登记流程创建新的 Registration 历史记录，不能复用原 revoked ID。
3. `runVerification` 的 terminal no-op 必须返回明确结果类型，不能以 `errorCode: null` 被上层误判为成功。
4. 增加“撤销后再次提交 intent → process”的端到端测试，断言旧 Registration 仍 revoked、Intent 不是 succeeded、Attempt/Verification/Publisher 无新增成功副作用。

### AUD-209：用 `pending-` 项目 ID 前缀充当绑定状态哨兵

**严重程度：中；需要修正或明确保留约束。**

源码位置：`registration-engine.mjs` 的首次登记创建与 `processIntent`。

首次登记用 `projectId: pending-${repositoryId}` 作为临时值，随后通过 `reg.projectId.startsWith('pending-')` 判断是否尚未绑定真实 ProjectDeclaration。项目 Schema 的 projectId pattern 允许普通项目 ID 使用 `pending-...` 前缀，因此该前缀并不是保留命名空间，业务身份与内部处理状态发生混用。

**修正要求：**

1. 不用合法业务 ID 字符串编码内部状态；改用显式 `bindingStatus` / `declarationBound` 或 nullable projectId（以契约选择最简单可靠者）。
2. 若坚持保留前缀，必须在 ProjectDeclaration Schema 中明确禁止该命名空间，并对历史 ID 兼容性给出迁移规则；优先采用显式字段。
3. 增加真实 projectId 为 `pending-1001` 的测试，确保不会被误判为临时登记。


### AUD-210：将 Kaiwu 仓库自身 AGPL 许可误用为所有公开项目的统一准入许可证

**严重程度：高；阶段 1.1.1 架构/策略修正项。**

权威事实：

- `platform/governance/J08_legal/许可策略.yaml` 的 `license.spdx: AGPL-3.0` 描述的是 Kaiwu 仓库自身的许可证正本（同时指向本仓 LICENSE、NOTICE、CONTRIBUTING.md）。
- `publication-policy.mjs` 的 `loadAuthorityLicense()` 读取该单值，并要求每个项目的 `RepositoryVerification.licenseSpdx === allowedLicense`。
- 阶段 1.1.1 设计与回执进一步把这一单值当作公共项目发布的唯一允许许可证。

这把“平台仓库自身采用什么许可证”与“被索引的每个独立项目采用什么许可证”混为一谈。开发者平台架构明确允许多个独立产品、公共项目目录和各自许可证信息；独立项目可以依法采用 MIT、Apache-2.0、BSD 等不同许可证。当前实现会把这些合法且已正确声明的项目全部拒绝，仅允许与 Kaiwu 平台本身完全相同的 AGPL-3.0。除非产品目标被明确限定为“只索引与 Kaiwu 同许可证的项目”，否则这不符合公共项目目录的领域语义。

**修正要求：**

1. 保留 `许可策略.yaml` 作为 Kaiwu 自身源码/资产的许可证事实源，不再将其单值直接当作所有外部项目的 allowlist。
2. 为项目公开许可建立独立策略：核验目标仓库的许可证事实，验证 SPDX 标识属于有效/已知值，区分未声明、NOASSERTION、检测不确定、明确许可证；未确认时 fail closed。
3. 若 Kaiwu 对目录有许可证政策限制，应定义独立的“目录收录政策/允许许可证类别”，而不是复用本仓许可证字段；政策应允许合理的多许可证集合并可版本化。
4. PublicCatalogProjection 展示的是该项目自身经核验的许可证，不得被替换成 Kaiwu 平台许可证。
5. 增加 MIT、Apache-2.0、BSD-3-Clause、AGPL-3.0、无许可证、未知许可证等测试；前几类按明确目录政策决定，不得仅因其与 Kaiwu 自身许可证不同而拒绝。
6. 更新阶段 1.1.1 设计、回执和测试映射；不能只在代码里放宽匹配而不更新权威策略语义。


### AUD-211：Fake Repository Port 的 commit snapshot 只做浅冻结

**严重程度：中高；阶段 2.0.1 阻塞项。**

源码位置：`tooling/registration-simulator/src/fake-ports.mjs` 的 `FakeGitHubRepositoryPort.setDeclaration`。

当前实现通过 `Object.freeze({ ...snap })` 冻结外层 snapshot，但没有深冻结 `snap.declaration` 及其嵌套对象，也没有在保存和读取时复制不可变值。调用方仍可能通过原始 declaration 引用或 `readFileAtCommit` 返回的嵌套引用修改已保存 commit 的内容，而不再次调用 `setDeclaration`，从而绕过同 SHA 不同内容拒绝逻辑。

**修正要求：**

1. 在 Fake Port 边界对 snapshot 做深拷贝并深冻结，或保存不可变序列化字节/内容摘要；读取时返回安全副本。
2. 外部修改原始输入对象、读取结果对象都不得改变 Port 内已保存的 commit snapshot。
3. 增加两个独立测试：保存后修改原始输入；读取后修改返回值；再次读取同一 SHA 的声明内容必须完全不变。

### AUD-212：queued PublicCatalogProjection 可通过返回对象引用被调用方篡改

**严重程度：高；阶段 2.0.1 阻塞项。**

源码位置：`registration-engine.mjs` 的 `setSync/runVerification/publishCatalogSync`。

`runVerification` 将 projection 对象引用存入闭包内的 `queuedProjections`，同时把同一个对象作为 `result.projection` 返回调用方。调用方修改返回对象后，闭包中的预期 projection 也被同步修改。之后 `publishCatalogSync` 在未显式传 projection 时直接取该引用，`JSON.stringify(actual) === JSON.stringify(expected)` 自比较仍然成立，篡改字段可能被发布。当前 revision 检查不能防止同一引用对象被修改。

**修正要求：**

1. 入队时生成不可变投影快照，至少深拷贝/深冻结，并计算稳定摘要。
2. 对外返回的 projection 必须是隔离副本，修改响应对象不能改变内部 queued snapshot。
3. 发布时验证持久化/排队快照的摘要与任务 revision 绑定；不依赖对象同引用比较。
4. 增加“修改 runVerification 返回的 projection 后再 publish”的测试，publisher 收到的数据必须仍与原始 allowlist 投影一致，且篡改尝试应被拒绝或无效化。

### AUD-213：核验成功路径的多个状态写入缺少原子提交边界

**严重程度：中高；需在阶段 2.0.2 明确处理。**

源码位置：`registration-engine.mjs` 的 `runVerification` 成功分支。

成功路径先将 Registration 写成 `verified`，随后才构造 RepositoryVerification、计算 PublicationDecision、生成 projection、写 CatalogSync 和 Attempt。上述操作不是一个原子事务。如果策略计算、Schema 校验或后续 Store 写入失败，可能留下 Registration 已 verified、但 Decision/Sync/Attempt 未完整落地的部分状态。异常处理随后仍使用旧的 verifying revision 调用失败提交，可能再触发 revision conflict，无法自动恢复到一致状态。

**修正要求：**

1. 在内存模拟器中定义一个明确的原子提交边界：先完成全部校验与纯计算，再一次性提交 Registration、Verification、Attempt 终态、CatalogSync 和投影快照。
2. 若 Store 需要多次写入，提供事务/批量提交能力或可证明的回滚策略；不得依赖调用顺序“通常不会失败”。
3. 注入每个提交步骤失败，断言最终状态只能是完整旧状态或完整新状态，不允许部分 verified。
4. 明确 Verification 是否作为独立记录持久化；若 `lastVerificationId` 指向一条记录，Store 必须能按 ID 查询该记录，不能只保留 ID 而丢失事实正文。


### AUD-214：PR 必需 CI 未执行公共目录与登记模拟器测试套件

**严重程度：高；阶段 1.1–2.0.1 验收阻塞项。**

核验依据：

- 当前 PR #5 施工分支的 `.github/workflows/pr-checks.yml` 只有四个主要步骤：PR 回执、`build-all.mjs`、`validate-schemas.mjs --ci`、L2 分层质量门。
- 对 PR #5 最终证据提交关联的 Actions run `51826280652`，直接读取 job log 后检索 `registration-simulator`、`public-catalog`、`F01`、`F26` 等关键字符串，均无匹配。
- 因此，该 Actions run 的绿色只证明其执行的 Schema/构建/L2 门禁通过，不能证明回执中所称 128 项 simulator/public-catalog 测试被该 PR 的必需 CI 自动执行。
- 回执记录的 `git archive` 干净检出后 `node --test ...` 128 pass 属于施工回执中的手动执行证据；当前 PR workflow 没有把该命令列为步骤，也没有从该 run 上传可复核测试报告。

**修正要求：**

1. 将 `tooling/public-catalog/tests/*.test.mjs`、`tooling/registration-simulator/tests/*.test.mjs` 及相关 Schema validator tests 接入 PR 必需 CI，或通过现有测试编排器明确证明它们被调用。
2. CI 必须在干净 checkout 中执行，测试失败必须使 required check 失败。
3. 测试报告应明确显示各套件名称、测试数、pass/fail/skip；不能仅用 L2 总项数代替业务测试结果。
4. 保留现有 L2 门禁，不得通过把测试放到非必需 workflow、手动步骤或仅在回执里写“通过”来满足要求。
5. 在阶段 2.0.2 修正完成后，要求 PR Actions 直接执行全部相关测试，并由首席架构师核对日志与测试源码。



### AUD-216：PR #4 的工作区与资产卸载新增测试未纳入该 PR 的 Actions 验证

**严重程度：中高；PR #4 的相应施工成果需补 CI 证据。**

核验依据：

- PR #4 的 `work/architecture-realignment` 新增 `tooling/workspace/tests/workspace.test.mjs`、`tooling/workspace/tests/autonomy.test.mjs` 和 `platform/tools/tests/uninstall-asset.test.mjs`。
- PR #4 最终证据提交关联 Actions run `51807622708` 的 job steps 仍只有 PR 回执、构建、Schema 校验和 L2；直接检查该 run job log，没有出现上述三套测试文件/套件名称。
- 日志中可见的若干测试结果属于锁文件、admin-demo 等既有测试，不是新增工作区 CLI 或卸载闭环测试。

因此，PR #4 的绿色 Actions 不能证明新增工作区 CLI 与资产卸载闭环测试已在 PR 必需 CI 中执行。施工回执中所称本地/手动测试可以作为补充证据，但不能替代合并前的自动回归门禁。

**修正要求：**将这三套测试接入现有 PR 检查或现有测试编排器；CI 日志必须明确出现套件名和测试结果。不得新建平行 CI，也不得只在回执中写测试通过。


### AUD-217：资产卸载引用扫描只检查 frontend/backend/tests，遗漏标准项目模块与根入口

**严重程度：高；与 AUD-215 合并修正，但单独验收。**

源码位置：`platform/tools/copy-asset.mjs` 的 `uninstallAsset`。

除扩展名范围过窄外，扫描器只遍历项目根目录下的 `frontend`、`backend`、`tests` 三个目录。Kaiwu 当前标准项目还包含 `modules/`、`pages/`、`server.mjs`、`build.mjs`、项目配置和其他项目自有目录；这些位置若引用 `assets/<name>/...`，当前卸载检查完全看不到。卸载测试只在旧式 `backend/ref.ts` 构造引用，无法证明新标准项目目录结构安全。

**修正要求：**

1. 从项目根目录按项目边界扫描所有受支持的源码/配置文件，明确排除 `node_modules`、`dist`、构建输出、Git 元数据和二进制目录；不能只硬编码三个旧目录。
2. 覆盖 `modules/`、根级入口、项目自有扩展目录、页面与测试目录。
3. 增加在 `modules/business/.../view.mjs`、`server.mjs`、根级入口和 TSX/Vue 等文件中引用资产时阻止卸载的测试。
4. 未知项目结构或扫描错误时 fail closed，不得继续删除。

### AUD-215：能力资产卸载引用扫描遗漏常见前端源码扩展名

**严重程度：高；PR #4 能力资产卸载闭环需修正。**

源码位置：`platform/tools/copy-asset.mjs` 的 `uninstallAsset` 引用扫描。

当前扫描器只读取扩展名匹配 `mjs/js/ts/json/html/css` 的文件，遗漏常见的 `jsx/tsx/vue/svelte` 等源码文件。若某项目在这些文件中引用 `assets/<name>/...`，卸载前扫描可能返回零引用，随后 `--apply` 删除仍在使用的资产目录。现有卸载测试只在 `.ts` 文件中构造引用，未覆盖上述扩展名。

**修正要求：**

1. 依据 Kaiwu 实际支持的项目源码类型，覆盖 JSX/TSX/Vue/Svelte 等常见文件及其他被允许的引用载体；不要盲目扫描二进制或大型生成目录。
2. 引用识别应覆盖静态 import/export、动态 import、require、CSS url/引用、模板字符串中明确的资产路径，以及项目已登记的 alias 形式。
3. 对无法可靠解析的引用形式，宁可阻止卸载并提示人工检查，不得误报“无引用”。
4. 为每种支持的扩展名增加“存在引用必须阻止卸载”的测试，并保留预览默认不删除、显式 apply、平台源不受影响的现有行为。

### AUD-204：公共目录多文件产物写入并非整体原子提交

**严重程度：中；阶段 1.1.1 验收项需补证。**

源码位置：`tooling/public-catalog/build.mjs` 的 `atomicWriteFiles`。

观察到的行为：函数先写完全部临时文件，再逐个执行 `fs.renameSync(temp, target)`。单个 rename 在同一文件系统内通常是原子替换，但三个文件（`catalog.json`、`search-index.json`、`index.html`）不是一个事务。如果第一个或第二个 rename 成功后，后续 rename 失败，目录会处于新旧文件混合状态。当前实现只能保证单文件替换原子性，不能保证整个公共目录版本整体原子切换。

**修正要求：**

1. 若阶段目标要求多个文件作为同一发布版本一致可见，应改为版本化输出目录 + 原子切换单一 manifest/pointer，或其他能证明整体切换原子性的简单方案。
2. 若保持当前逐文件 rename，则必须明确将保证降级为“单文件原子替换”，并证明消费者不会观察到混合版本；不能继续声称整个产物集原子提交。
3. 增加故障注入测试：在第二/第三个替换点模拟失败，验证消费者只会看到完整旧版本或完整新版本，不会看到混合版本。
4. 保留临时文件清理、失败不覆盖旧版本、干净检出复验。

### AUD-203：发布前没有检查 Verification 是否仍有效

**严重程度：高；阶段 2.0.1 阻塞项。**

源码位置：`registration-engine.mjs` 的 `publishCatalogSync`。

观察到的行为：

- 发布只检查 Registration 当前为 `verified`、CatalogSync 为 `queued` 和 revision（当前 revision 比较还可省略）。
- Registration 保留了 `nextVerificationAt`，但发布前没有比较当前时间。
- PublicationDecision 的 `eligible` 是核验时计算结果；发布时没有重新检查 `expiresAt`，也没有确认 decision 的资格仍然有效。

因此，核验过期后如果过期事件尚未送达或处理，原 queued 项目仍可能被发布。事件驱动的撤销不能代替发布边界自身的有效期检查。

**修正要求：**

1. 将可验证的 `verificationExpiresAt` 纳入当前发布资格快照，或在发布前通过独立策略重新验证核验有效期。
2. 当前时间达到/超过 expiresAt 时必须 fail closed，并推进/安排撤下状态。
3. 不能依赖 Webhook、Cron 或某个过期事件恰好先到达来保护发布入口。
4. 测试覆盖 queued 后时钟跨越 expiresAt、尚未调用 `verified_fact_expired` 事件就发起发布的场景；publisher queue 必须为零。

---

## 3. 需要继续审查的实现语义（尚未定论）

以下项目已定位到代码路径，但本轮还没有完成足够的端到端验证，不在此提前判定通过或失败：

1. **Intent 并发领取**：`processIntent` 读取 pending intent 后直接保存 processing，没有 expected processingRevision/CAS。需要确认目标是单进程确定性模拟，还是要证明未来 API 多请求并发下的唯一领取；若后者，当前内存顺序执行无法证明原子性。
2. **同 worker 重复 lease claim**：`claimVerification` 对相同 workerId 返回已有有效 lease。需确认 workerId 是否是每次执行唯一标识；若只是固定 worker 名称，重复执行可能共享 lease。
3. **withdraw 失败语义**：`withdraw` 调用 publisher.withdraw 后忽略返回结果，仍将 CatalogSync 记录为 withdrawn。需要增加 publisher 暂时失败时的可观测 retry 状态，避免把“请求已发出”误报成“公共目录已撤下”。
4. **状态转换统一性**：失败路径使用 transition policy，但成功路径直接保存 `status: verified`。应统一经受控转换/提交路径，避免未来新增状态时绕过转换表。
5. **模拟器与生产契约的边界**：当前所有 Ports 均为 fake，测试通过只证明确定性模拟器内部语义，不证明 GitHub OIDC、GitHub App 安装令牌、Webhook 签名、真实 API、数据库事务和分布式任务在生产中成立。阶段状态必须明确标注为“模拟器阶段通过”，不能描述为真实自动登记闭环已上线。

---

## 4. 架构层第一轮观察

### 4.1 方向一致性（暂时认可，尚非最终批准）

目标架构文档与 ADR-0069 的核心方向目前看基本一致：

- 平台仓库承载规范、资产源、模板和开发期工具。
- 商业产品保持独立仓库、数据、部署与生命周期。
- 集中工作区只管理开发体验，不成为产品运行时依赖。
- Control Center 被定位为独立产品/参考实现，而非平台仓库里的永久子系统。
- 公共静态发现面不承载私有数据或动态控制面。
- 资产复制安装优先，只有真实共享运行时价值才采用包依赖。

这些方向与用户确定的“项目优先、平台能力按需消费、AI 上下文最小化、低成本但不牺牲安全”的总目标并不冲突。

### 4.2 需要补足的架构决策

1. **Control Center 的身份/租户边界**：架构文档列出 Workspace、Member、Role、Project 等实体，但尚未形成完整的身份主体、实例所有者、租户隔离、邀请/撤权、账户恢复、会话撤销和审计安全模型。阶段 3 开工前必须单独冻结。
2. **登记系统与 Control Center 的归属**：文档一方面描述公共登记/验证和静态目录同步，另一方面要求私有登记数据写入项目所有者自己的 Control Center。必须明确谁是 Registration 记录的权威所有者、公共目录发布器只持有哪些最小数据、官方服务不可用时私有 Control Center 是否仍独立可用。
3. **Public Catalog 与项目声明的版本绑定**：需要明确目录投影绑定的 declaration commit、verification revision、registration revision、decision revision 和发布 revision，及其撤回传播与缓存失效语义。
4. **Provider Adapter 契约**：当前列出方法名称，但缺少统一的分页、限流、超时、重试、幂等、授权过期、部分失败、资源身份稳定键、能力发现和副作用分级契约。
5. **备份/恢复与数据可移植性**：文档提出备份和导出，但尚未定义一致性边界、恢复点/恢复时间目标、加密、保留、恢复演练和跨数据库迁移验证。
6. **AI-Native 可操作性**：总架构的 AI-Native / Human-Friendly 原则已明确，但需落实到任务发现、机器可读操作契约、授权/风险声明、dry-run、执行结果验证、交接记录、上下文按需加载与 AI 成本指标，不能只停留在原则章节。

### 4.3 全局开发流程与用户交互规则冲突

当前根 `AGENTS.md` 和平台 `AGENTS.md` 中存在要求施工 AI “第一回合只出归口回执并停下，等用户回‘开工’后再建 worktree/改文件”，以及“先复述需求并确认”的通用纪律。

这与用户已确立的 Kaiwu 最高协作原则存在冲突：用户负责业务目标和高风险授权；AI 应自行承担技术分析、架构判断、任务拆解、施工组织和验证，不应要求普通用户承担技术项目经理职责。该规则可能导致每次开发都人为增加一轮等待和用户协调成本。

**处理原则：**不得在本审查中直接修改根 AGENTS 或平台 AGENTS；先审查加载协议、交付流程和安全授权边界，再提出一次性统一修订，保留真实需要用户批准的付费、生产、外部影响和不可逆操作门槛，但取消纯技术性“等待用户开工”阻塞。

---

## 5. 前序阶段状态（第一轮）

| 范围 | 第一轮状态 | 说明 |
|---|---|---|
| 总体目标架构 470 行 | 方向基本合理；待补充关键边界 | 尚未最终批准；需与 ADR-0069、AI-Native 规则、Control Center 目标逐项交叉核对 |
| ADR-0069 | 待完整审查 | 状态仍为 proposed；PR #4 另有 AUD-215–217 卸载安全/验证问题 |
| 阶段 0 事实审计 | 证据结构较好；待抽样复核 | 需对照 cockpit 真实代码、资产目录与当前仓库状态验证关键结论 |
| 阶段 1 原始实现 | 已被 1.1 取代 | 历史回执中的自报可信字段方案不作为有效设计 |
| 阶段 1.1 | 设计边界合理；实现待复核 | 需检查 builder、Schema、输入唯一性、原子产物和许可语义 |
| 阶段 1.1.1 | **需修正** | AUD-204 多文件整体原子性不足；AUD-210 将平台 AGPL 错用为所有项目准入许可证 |
| 阶段 1.1.2 | 修正目标合理；实现待复核 | 需验证仓库所有权变化完整经过构建入口 |
| 阶段 2.0 | 不验收 | 已由 2.0.1 发现的缺陷证明原测试集不充分 |
| 阶段 2.0.1 | **不验收** | AUD-201–203、AUD-205–209、AUD-211–214 均需处理并复验 |

---

## 6. 下一轮审查范围与顺序

本轮后续按以下顺序继续，不要求用户代为分配：

1. 完成阶段 2.0.1 的全部代码审查：fake ports、store、transition policy、engine、全部旧测试与 F01–F26；补查是否存在其他可复现绕过。
2. 对阶段 1.1–1.1.2 的公共目录 builder、纯策略、Schema 和测试逐项做实现级核验。
3. 对照 PR #4 的 ADR-0069、阶段 A–G 证据与根/平台 AGENTS，审查其是否真正符合 Kaiwu 的最新长期目标。
4. 对 470 行开发者平台架构做完整差距审查，补足身份、租户、登记权威性、数据生命周期、Provider 契约和 AI-native 操作闭环。
5. 汇总为最终架构裁决：保留、修订、废弃、待授权；只有必要的修正设计才写入后续施工线。

**验收纪律：**施工方回执、测试通过数、Actions 绿色均是证据的一部分，不是最终结论。必须由首席架构师独立验证设计要求是否被正确实现。不得把模拟器测试描述为生产服务已验证。
