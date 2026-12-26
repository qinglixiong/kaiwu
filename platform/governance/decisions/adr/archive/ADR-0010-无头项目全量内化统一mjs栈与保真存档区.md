**语言政策补充（2026-12-26）：** ADR-0073 进一步收窄 MJS 例外：不得新增第一方手写 JS/MJS 业务、工具、测试或维护脚本。现存 MJS 仅作为迁移输入，Node 工具链与产品生产运行时必须分开声明。

> **状态更新（2026-12-26）：superseded in part by ADR-0070.** 本 ADR 中关于内化资产来源、保真存档和去框架/多宿主边界的历史背景仍可参考；“统一 MJS 栈”不再是有效语言约束。新代码按 ADR-0070 TypeScript-first / ESM-first 执行。现有 MJS 不要求机械改名，按职责、风险和消费者分批迁移。

---

# ADR-0010 · 无头项目全量内化：统一 .mjs 栈 + absorbed 保真存档区

- 状态：superseded in part（由 ADR-0070 部分替代）
- 日期：2026-12-21
- deciders：用户（「把无头项目完整内化过来，它的一切都是我们的资产」「我们这个重构其实就是对它的重构，只是分层没做到行业最优」「我们语言是 MJS，它是 TS，该转的转，去框架，保留统一 mjs 栈优点」）＋治理 AI
- next_review_due：2027-06-21
- 关联：内化技能、`example/absorb-headless/迁移账本.json`、内化登记 `headless-shell`、S27 执行卡

## 背景

无头项目（`/Users/mac/Desktop/headless-shell`，MIT，用户自有原创资产）是本次分层重构的原型资产：kernel（domain/ports/compose/defaults/design）、frontends（React/Vue/RN/Electron）、backends（11 适配器）、deploys（4 目标）、tools（82 件）、tests、文档、技能与 projects/cockpit。用户拍板：分层仓为唯一主仓；地基 + 驾驶舱全量迁入（不含独立仓 storefront）；重叠设计资产并入 A10 多套并存；一次全量迁完统一验收；**统一 `.mjs` 零依赖栈，不带 TS/React/Vite/pnpm 进地基**。

## 决策

1. **两档归位**：
   - **已归位（运行态）**：kernel `domain`（tsc→ESM `.mjs`，按纯性门禁移出 format/perf/http-trace/relational 到 H07/H01/E08）→ `D07/src`；`compose` → `C05/src/compose`；`defaults` 与 F07 既有 clock/id/password/random 去重合并并补 `logger.mjs`；端口契约 12 份与类型 12 份原样存 `D08_port/absorbed/无头接口契约/`（同主题 `.md` 本层已有）。
   - **保真存档（`absorbed/`）**：frontends → `A01/absorbed/无头前端`；backends → `E04/absorbed/无头后端`（归属表见 README）；deploys+deploy-server（排除 `.local` 运行态凭据/部署包）→ `I05/absorbed/无头部署*`；tools → `J06/absorbed/无头工具`；文档 → `J02/absorbed/无头文档`；技能 → `J04/absorbed/无头技能`；tests → `J07/absorbed/无头测试`；cockpit → `example/cockpit`；控制面 → `example/absorb-headless/源码控制面`。
2. **设计多套并存**：`foundation/kernel/design` 176 件并入 `A10/absorbed/无头设计系统`，与 admin-blue/cooladmin 并列；A10 门禁新增 R12 独立清点（431 个 `--hs-*` 令牌定义、引用均可解析），`absorbed/` 不进 ds 令牌分档/命名规则。
3. **门禁识别 absorbed 保真区**：依赖方向/文档/验收台树覆盖/目录词典统一豁免 `absorbed/`（原样保留、不改不译、不进单页），由迁移账本逐件清点（16 组 901 件）；改写为 `.mjs` 并接线后才移出。
4. **单页体积**：验收台对迁入运行态源码与 >16KB 测试源码用说明卡替代内嵌（源码在仓库），并修正 rel 路径 Unicode NFC 归一，保 R-CN-18 ≤4MiB。

## 后果

- 零丢失：排除项仅 `.local` 运行态凭据/部署包、`.DS_Store`、嵌套 `.git`、可重建产物；均有账本记录。
- 待偿还：frontends/backends/deploys/tools/cockpit 的**去框架改写**仍未开工（当前为保真存档，不参与运行与门禁）；作为下一批施工源。
- 回退：`git revert` 本 ADR 对应提交；原无头仓只读归档保留。

## 考虑过的选项

- **A. TS/React/Vite 与原栈并存（未选）**：迁移快，但把框架依赖带进地基，违背用户「去框架、统一 .mjs 栈、门禁/运行更快」的拍板。
- **B. 一次性全部重写为 .mjs（未选）**：170 个 React 组件 + 驾驶舱 + 部署配方一次性手写改写，周期长且无法在单批内验证。
- **C. 运行态能转的先转 + 其余 absorbed 保真存档并登记账本（已选）**：保留统一栈优点，同时零丢失落盘全部资产，后续逐件改写、改写完移出 absorbed。
