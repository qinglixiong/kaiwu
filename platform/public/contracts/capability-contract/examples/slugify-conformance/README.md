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

## 依赖边界（重要）

Python 只是这个可选样例的验证工具，不是 Kaiwu 的产品运行时依赖：

- 没有任何核心模块导入 Python，TypeScript 构建、typecheck、发布都不以 Python 为前置条件；
- 最终用户使用 Kaiwu 不需要安装 Python，也不绑定任何 IDE；
- 本地没有 `python3` 时仅跳过 Python 侧断言并给出 diagnostic；
- CI（`.github/workflows/pr-checks.yml`、`deploy.yml`）安装 Python 3 并设置 `KAIWU_REQUIRE_PYTHON=1` 强制实跑，
  且校验日志中出现「跨语言向量 6/6」；缺失 Python 或结果不一致都会失败。
