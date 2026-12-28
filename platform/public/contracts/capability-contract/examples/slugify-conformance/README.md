# kaiwu.text.slugify — 跨语言 Conformance 样例

同一份 Capability Contract + 同一份 Conformance Suite，两种语言实现（TypeScript / Python）必须给出完全相同的输出。

| 文件 | 作用 |
| --- | --- |
| `kaiwu.text.slugify.contract.json` | 能力契约（`kaiwu.capability-contract/1`），引用下方 suite 及其 sha256 |
| `kaiwu.text.slugify.conformance.json` | 唯一事实源的 Conformance Suite（`kaiwu.conformance-suite/1`），6 个向量 |
| `ts/slugify.ts` | TypeScript 实现 |
| `py/slugify.py` | Python 实现，可从 stdin 读取 `{"text": ...}` |

算法（两侧必须一致）：NFKD 归一化 → 去掉组合附加符（Unicode 类别 M*）→ 小写 → 非 `[a-z0-9]` 连续段折叠为单个 `-` → 去掉首尾 `-`。

校验入口：`platform/public/contracts/capability-contract/tests/cross-language-conformance.test.ts`

## 为什么平台仓库里会有一份 Python 实现（保留理由）

这不是第二套第一方源码体系，而是 Phase 1 冻结任务书明确的验收物：

- `Phase1-Step2E-to-Step4-Execution-Plan.md` 的 Step 5 要求「1 个跨语言（TS + Python）Conformance 一致性样例」；
- `Phase1-Step5-Step6-Execution-Plan.md` Track B2 进一步指定 `py/slugify.py`（仅 Python 3 标准库）与
  `capability-contract/tests/` 下的跨语言断言，并要求在 Linux 上实跑通过（历史 Phase 1 验收要求；当前没有自动 CI，需要时按需设 `KAIWU_REQUIRE_PYTHON=1` 实跑）。

它只服务于「同一份 suite 能被两个独立实现逐条判定」这一条验收证据：零第三方依赖、不进构建、不进产品运行时、
不被任何核心模块导入。Phase 1 验收完成后，可按需降级为「外部实现者按契约自行验证」的可选机制（见下节），
届时删除本目录的 `py/` 与相关验证步骤即可，不影响契约、向量与 TypeScript 实现。

## 依赖边界（重要）

Python 只是这个可选样例的验证工具，不是 Kaiwu 的产品运行时依赖：

- 没有任何核心模块导入 Python，TypeScript 构建、typecheck、发布都不以 Python 为前置条件；
- 最终用户使用 Kaiwu 不需要安装 Python，也不绑定任何 IDE；
- 本地没有 `python3` 时仅跳过 Python 侧断言并给出 diagnostic；
- 平台仓库的手动诊断 workflow（`.github/workflows/manual-checks.yml`）只跑 Node 工具链（`npm run check`），不安装 Python；
  需要强制实跑 Python 侧向量时，在本地按需用固定次版本 Python 3 并设置 `KAIWU_REQUIRE_PYTHON=1` 运行对应测试，
  校验日志中出现「跨语言向量 6/6」：解释器缺失、测试未执行、向量数量不对或结果不一致，都会让该次运行失败。

## 未来其他语言（Go / Rust / Java …）如何接入

语言无关性由「契约 + 向量」承载，不需要平台仓库同时维护多种语言实现。未来的实现者应在**各自仓库**：

1. 读取同一份 suite，逐条用 `when.input` 调用对应 operation；
2. 用 `then.output` / `then.errorCode` 断言，比较规则遵循 case 的 `comparisonProfile`，不得放宽；
3. 校验契约里 `contentDigest`（suite 文件的 sha256）未漂移；
4. 在自己的 CI 里运行，把结论作为证据回传，而不是把源码搬进平台仓库。
