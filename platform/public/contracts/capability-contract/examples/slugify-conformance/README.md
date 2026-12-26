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
（`python3` 缺失时跳过 Python 侧断言；CI 的 Linux 环境必须实跑）。
