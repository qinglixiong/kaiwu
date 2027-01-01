# 实现规则（Implementation rules）

> 状态：accepted · 唯一 owner。规则来自真实开发与事故；每条规则都具体到可判定，并附验证方式。
> 规则不再成立时直接删除，不保留标记；改变规则先改本文或新增 ADR，不在别处复制一份。

## A. 结构与依赖

1. **产品只通过公开契约消费平台能力，不依赖平台私有路径或运行时。**
   理由：平台升级不得未经产品明确升级改变产品行为。验证：`npm run arch:check`（ARCH-013 只拦跨包相对深链 `src/` 下非 `index.ts`/`contract.d.ts` 的私有实现并给出对应 `#kaiwu` 别名；DEP-014 要求 `#kaiwu/*` 必须在根 `package.json` `imports` 登记映射）、`node platform/tools/check-projects.ts`、`copy-asset` 准入与各能力包卸载测试（按需手动）。
2. **契约包不得引用具体适配器或消费侧。** `platform/public/contracts/**` 只依赖同桶契约与标准库；一致性测试套件放在契约包，由适配器在自己的测试里调用。
   验证：`npm run arch:check`（ARCH-002）与各包 `tests/uninstall.test.ts`（按需手动）。
3. **适配器实现端口契约，不互相引用；能力包齐备且可退出。** 每个能力包保留 `README.md`、`manifest.json`、`version.json`、契约面（`contract.d.ts` 或 `contract.json`）与 `tests/`；`.capability.json` 声明 `source`、`version`、`contractSurface: true`、`removable: true`，且版本与 `version.json` 一致。
   验证：`node platform/tools/check-capabilities.ts`、`node platform/tools/check-gate.ts`、`platform/tools/tests/uninstall-asset.test.ts`（按需手动）。
4. **领域/应用核心保持 headless、runtime-agnostic。** Node、浏览器、云厂商特有能力只出现在 adapter/host 边界；不得让核心 import `node:*` 或供应商 SDK。
   验证：`npm run typecheck` 与 `npm run arch:check`（ARCH-004 扫纯核心目录，默认 `project-model/src/core`，`--core-dir` 可指定其它已声明纯核心目录）。
5. **薄壳：应用、模板与 head 只做装配和配置，不放业务。** 功能应落在库/能力包，由壳传选项启用；第二个消费者应能只靠同一选项获得该功能，不复制代码。
   验证：`platform/app/README.md` 的模块契约与模板测试。
6. **第一方手写源码统一 TypeScript + ESM，不新增手写 JS/MJS。** 生成物、构建产物与第三方工具要求的配置格式例外。
   验证：源码语言由 `check-source-policy.ts` 校验与代码审查确认。
7. **目录按职责与真实消费者决定，不机械建目录、拆包或为整齐搬迁代码。** 目录分类不授予隐式依赖许可。
   验证：代码审查；跨模块变更先按方法层入口定名数据形态与边界。

## B. 变更与兼容

8. **变更前先核实事实**：仓库、分支、HEAD、工作区、真实消费者、契约与测试。先契约后实现；共享文件指定唯一写入者。
9. **只承诺需要跨版本共存的兼容**：独立产品对平台契约、持久化数据、对外协议。内部包可同步改名。兼容代码标 `Compatibility (YYYY-MM): <谁还在用>; drop <when>`；迁移代码标 `Migration (YYYY-MM): <随什么删除>`；到期搜索删除，不用 `todo:` 代替。
   验证：`npm run arch:check`（DATA-009 对显式写了 `drop YYYY-MM` 且已过期的标记报错；手动全量 grep 核对无 drop 标记）。
10. **公开契约/Schema 变更必须同时更新生成类型、示例、契约测试、README 与 CHANGELOG。** 需要核对一致性时手动运行 `npm run contracts:check`（有漂移即失败）；不得只改 JSON Schema 不改生成类型。
11. **能力包必须可退出。** 删除能力包后平台桶内其它包零引用；后端适配器保留 `tests/uninstall.test.ts`；`copy-asset` 准入时以临时拷贝-卸载-门禁复验兜底；卸载测试不得放宽或删除。
   验证：各包 `tests/`、`copy-asset.ts` 的 `verifyRemovable` 与 `uninstall-asset.test.ts`。
12. **测试从规格与契约推导，不从实现反向推导。** 只断言「当前实现输出什么」的测试会把 bug 一起固化；先有需求、契约或 conformance 用例，再让实现去对。测试覆盖失败路径；**不得删断言、跳过检查或改期望来制造绿色**。测试被重命名后必须确认仍被执行（防止匹配不到而假绿）。
   验证：按影响面选测（`npm run test:scope`）或指定用例（`npm run test:one <文件>`）的失败项；`npm run arch:check`（TEST-ENTRY-001 对 `test:scope` / `test:one` 之外的测试入口、脚本里的通配或目录跑法、选测工具的全量开关报违规）；`platform/public/contracts/capability-contract/examples` 的 conformance 用例是正面样板；审查新增测试是否只是在复述实现。

## C. 文档与上下文

13. **一项当前规则只有一个 owner；其他入口只链接，不复制正文。** 新增文档不经白名单审批；`npm run check:docs` 按需运行，只检查入口文档、相对链接、现行文档内联仓库路径与 ADR 索引覆盖。
    验证：`node platform/tools/check-docs.ts`。
14. **文档只写现状与仍有效的约束；过程默认不落盘。** 计划、施工、验收、设计过程、任务卡、交付报告、台账、审计快照不写入仓库，由提交信息、PR 描述、实际命令输出和 Git 历史承接。需要长期文档时直接写当前 owner，不为流程审批生产文档。
    验证：`npm run check:docs` 的链接、内联路径与 ADR 索引检查按需运行。
15. **历史 ADR 不改正文；仓库不留历史副本。** 改变决策新增 ADR 并声明替代关系；被替代或失效的文档直接删除，移动或删除文档只修正受影响的链接。
16. **ADR 编号自 2026-12-28 起使用 `ADR-YYYYMMDD-<slug>`；旧编号不重命名。** 历史重号已更正：源码政策保留 ADR-0073，运行时政策为 ADR-0079（见 [ADR-20261228](../decisions/adr/ADR-20261228-ADR编号规则变更.md)）。
    验证：代码审查（`check-docs` 只查入口、链接、内联路径与索引覆盖，不再校验 ADR 编号）。

## D. 交付与发布

17. **提交信息写清四件事**：问题/行为变化/为什么/验证命令与结果；subject ≤72 字符；用户原话用引号保留；纯重命名标 `Rename only, no behavior change`；不提交密钥。
    详见 `CONTRIBUTING.md`。
18. **检查是手动诊断，不是默认流程或合并门禁。** `npm run check`（密钥不入库 + 类型检查，约 3 秒）、`npm run test:scope`、`npm run arch:check`、`npm run check:docs`、`npm run contracts:check` 与项目检查都按需手动调用；PR 与 `main` 不自动跑检查，分支保护不设必过状态检查。不在每次改动后复跑测试与文档/契约检查；只改文档时一条命令都不跑；只对推演中不确定的运行时、并发、契约或迁移问题做最小验证。失败立即修复，不以此设流程审批。交付说明改动、实际执行过的命令与结果、未验证项、风险与回滚即可。
19. **版本单一来源、tag 不可变、CHANGELOG 只写用户可感知变化；发布只由 CI 执行，当前无发布流水线时不发布。**
    详见[发布与版本策略](./发布与版本策略.md)。
20. **任务怎么干以方法层入口为准**：开工复述目标、完工定义、验收例子，按 pstack 剧本路由；验证按改动风险面手动选择，不可逆/生产操作走独立授权门（见根 `AGENTS.md`）。普通 bug 与实现选择不新增 ADR、流程、台账或治理报告；只有改变长期架构约束、兼容性、安全或数据模型的决策才写 ADR。方法入口：[`platform/method/kaiwu-mode/SKILL.md`](../../method/kaiwu-mode/SKILL.md)。
