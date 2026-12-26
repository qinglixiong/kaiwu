# Phase 1 / Step 5 → Step 6 — 收官批施工任务书（生成器收尾 + 真实消费者与跨语言 Conformance + 入口切换）

> 状态：DESIGN FROZEN — ready for execution
> 架构角色：AI 技术主控（Technical Orchestrator）
> 基线：`main` @ `ed826c5`（已合入 PR #46/#47/#48/#49；0 个 open PR；Phase 1 Step 1 → Step 4 全部完成）
> 交付模式：**推荐拆成最多 2 个直达 `main` 的正式 PR**（避免破坏性迁移和纯新增混在一个巨大 PR 里）：
> - **PR-A（非破坏性，立刻开工）**：Track A（类型生成器修复）+ Track B（Step 5 根 `kaiwu.project.json` + 异构消费者验证 + TS/Python 跨语言 Conformance）+ `platform/tools/project-inspect.ts` 新 CLI 入口。
> - **PR-B（破坏性/切换类，PR-A 合并后再开）**：Track C（Step 6：模板/`create-product.ts`/`project-gate`/`project-context.ts` 切换到新模型，保证 `pr-checks.yml` clean-checkout smoke 全绿）。
> 禁止创建 stacked PR 或临时 CI PR。

---

## 0. 停止并升级主控的条件

仅在以下情况暂停并回报主控，其余常规实现细节由执行 AI 自主裁决：
1. 修复 `platform/tools/generate-contract-types.ts` 时需要改变现有 Draft 2020-12 Schema 字段/约束，或影响其他包生成类型产生非预期破坏。
2. Step 5 的根 `kaiwu.project.json` 暴露出 `project.schema.json` 无法表达当前平台真实结构（不得修改 Schema 绕过，也不得伪造空字段）。
3. Step 6 切换 `project-gate` / `templates/standalone/` 会直接破坏未检出的外部 9 个独立产品仓库的现有兼容契约。

---

## 1. PR-A：非破坏性收官（Track A + Track B + 只读 CLI）

### 并行 DAG
```text
Track A: platform/tools/generate-contract-types.ts
         + capability-contract/src/schema-types.ts + contracts:generate  ──┐
Track B1: 根 kaiwu.project.json + 平台自检测试                            ├──▶ 集成验证 ──▶ PR-A → main
Track B2: TS + Python 跨语言 Conformance 样例（kaiwu.text.slugify）       │
Track B3: platform/tools/project-inspect.ts（S03 只读 CLI）               ──┘
```
共享文件注意：
- `npm run contracts:generate` 产物仅由 **Track A** 写入。
- 根 `kaiwu.project.json` 仅由 **Track B1** 写入。
- `platform/public/contracts/project-model/tests/` 新增测试文件互不重名即可并行。

### Track A — 清理 PR #49 的 #5 遗留项（生成器 `#/$defs/...` 投影）
- 问题：PR #49 发现 `platform/tools/generate-contract-types.ts` 把 `capability-contract/schemas/common.schema.json#/$defs/{state,transition}`（资源内 `#/$defs/...` 指针）投影成了 `never`，因此 `capability-contract/src/schema-types.ts` 临时手写了 `CapabilityState` 与 `CapabilityTransition`。
- 要求：
  1. 修复 `platform/tools/generate-contract-types.ts`，正确解析资源内 `#/$defs/...` 引用（不破坏已有包的生成结果）。
  2. 运行 `npm run contracts:generate` 并核对 `git diff`（只应出现 `state`/`transition` 等从 `never` 变为真实结构的正向改善，以及必要的相关生成变化）。
  3. 从 `capability-contract/src/schema-types.ts` 移除手写 `CapabilityState`、`CapabilityTransition`，改用生成类型派生（保留 `finiteStateModel` 收窄辅助函数，若类型已可直接收窄则简化）。
  4. 确认 `npm run contracts:check`、`npm run typecheck`、`capability-contract` 全部 34+ 测试通过。

### Track B1 — 平台仓库首个真实 `kaiwu.project/1` 消费者
- 在仓库根目录新增真实 **`kaiwu.project.json`**（`schema: "kaiwu.project/1"`）：
  - 使用合法 UUIDv7 生成 `projectId`（离线生成，不依赖外部服务）。
  - 真实反映 Kaiwu 平台仓库当前结构（至少覆盖核心模块：`contracts`、`frontend`、`backend`、`tools`、`templates`、`tooling`；精确的 `locations`、`sourcePolicy`、`commands`、`capabilityRefs` / `repository`；**不要**填入任何秘密值或虚构模块）。
  - 遵守 `project.schema.json`（Draft 2020-12）：不新增自定义字段。
- 新增自检测试（例如 `platform/tools/tests/platform-project-manifest.test.ts`）：
  - 调用 `loadProjectManifest(repoRoot)` → `analyzeProjectManifest` → `projectEngineeringFacts`（显式传入 `sourceRef` 和固定 `observedAt` 验证确定性）。
  - 额外覆盖 2 份**不同工程布局**的真实消费者样板测试（放在 `tests/fixtures/` 或现有 `project-model/fixtures/`）：
    1. 前端 Web 应用布局（如 `apps/web/` + `shared/`）；
    2. 后端 / CLI / 库布局（如 `cmd/` 或 `src/` + `internal/`）。
  - 三者必须使用明显不同的目录结构，证明 S03 不强制固定目录。

### Track B2 — 跨语言 Conformance 一致性样例（TS + Python）
- 复用 S04 既有确定性纯能力契约夹具（`capability-stateless.json` / `kaiwu.text.slugify`）及对应的 `kaiwu.conformance-suite/1` 测试向量。
- 新增一个极简、零第三方依赖的跨语言示例目录（建议：`platform/public/contracts/capability-contract/examples/slugify-conformance/`）：
  - `ts/slugify.ts`（TypeScript / ESM，无外部依赖）
  - `py/slugify.py`（Python 3 标准库，无第三方依赖；从 stdin 读 JSON、向 stdout 写结果 JSON）
  - `tests/cross-language.test.ts`（或并入现有 `capability-contract/tests/`，确保 `npm test` 会运行；若运行环境无 `python3`，则显式 `t.skip` 并记录原因，Linux CI Ubuntu 自带 Python 3 必须实跑通过！）
- 核心断言：**TypeScript 与 Python 两个独立实现针对同一份 `kaiwu.conformance-suite/1` 测试向量，都通过 `evaluateConformanceCase` 得到 100% 一致的 pass 结果**（含合法输入与错误路径）。
- 明确标注：此为 S04 跨语言语义一致性样例（fixture/example），不是正式发布的平台生产资产。

### Track B3 — 新只读工程事实 CLI：`platform/tools/project-inspect.ts`
- 薄包装层：接收可选 `--root <path>`（默认 `process.cwd()`），调用 `loadProjectManifest` → `analyzeProjectManifest` → `projectEngineeringFacts`（可选 `--with-locations` 显式传预算调 `resolveProjectLocations` 并合并状态），输出规范 JSON 到 stdout。
- 绝对不执行 Manifest 中声明的任何命令、不读取源文件内容、不读环境变量、不回退解析旧 `project.config.json`。
- 补充单元/CLI 测试（测合法根目录、缺 `kaiwu.project.json` 明确失败 exit != 0、平台自身根目录实跑通过）。

### PR-A 验收门禁
- `npm run contracts:check`、`npm run typecheck`、`npm test`、`npm run check:docs`、`npm run check` 全部退出码 `0`。
- `PR Checks` CI `check: completed/success`。
- 只产出一个正式 PR 直达 `main`，不要自行合并，交付给主控验收与合并。

---

## 2. PR-B：Step 6 入口切换（PR-A 合并后再执行）

PR-A 合并后，从最新 `main` 切新分支，完成旧入口向新 S03/S04 模型的收敛切换：
1. **`templates/standalone/` 与 `platform/tools/create-product.ts`**：
   - 更新模板生成 `kaiwu.project.json`（`kaiwu.project/1`），保持 `pr-checks.yml` 中 `create-product` clean-checkout 全流程（`npm install` → `typecheck` → `build` → `test` → `check`）**100% 通过**。
2. **`platform/public/test-suites/project-gate/`**：
   - 切换为调用 `project-model`（`loadProjectManifest` / `analyzeProjectManifest` / `resolveProjectLocations`）的薄门禁消费者；不再维护第二套自制 JSON Schema 子集验证器或固定目录规则。
   - **安全边界**：如果切换后会影响外部 9 个独立产品仓库的旧 `project.config.json` 校验，先在 PR 描述和回报中列出精确受影响点；遇到阻断按第 0 节第 3 条升级主控裁决。
3. **`platform/tools/project-context.ts`**：
   - 明确收口为工程事实查询入口（调用 S03），不在 S03 里伪实现 S12 `Project Context Snapshot`。
4. **文档回写**：
   - 更新 `platform/tools/README.md` 与 `platform/governance/architecture/仓库目录与模块职责.md` 中已变化的入口说明（不另建新台账）。

---

## 3. 本批完成后的里程碑
PR-A + PR-B 均合并后，**Phase 1（S03 + S04）正式全面收官**，下一步进入：
- **Phase 2（S05 + S06）**：选一个真实有状态能力，做出 **Portable Core + Runtime Port + Vue / React / 原生 Web Binding** 最小闭环。
