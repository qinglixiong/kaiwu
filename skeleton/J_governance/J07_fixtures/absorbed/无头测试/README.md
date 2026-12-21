# foundation/tests — 集成测试区（唯一用途）

这里只放**集成测试**：跨轴装配、需要 fs/os/crypto、起真实进程/服务的验证。
它们必须认识项目清单与多个轴，故豁免方向门禁与项目无关性扫描（见 `foundation/tools/verify/policy.mjs`）。

## 测试归位规则（结构保证，不靠自觉）

| 测试种类 | 落点 | 门禁 |
|---|---|---|
| 单测（只测一个模块/纯函数，仅用 node:test/node:assert） | 贴源码同置：`kernel/domain/foo.test.ts` 挨着 `foo.ts` | 自动继承源码所在作用域的方向/包禁单 |
| 工具测试 | `foundation/tools/`（工具区本就豁免） | 工具区规则 |
| 集成测试（跨轴/起进程/需 fs） | 本目录 `foundation/tests/` | 豁免（需认识项目与多轴） |
| 项目测试 | `projects/<项目>/tests/`，数据源用项目替身 `_mem-source.ts` | projects/ 作用域门禁 |

判定口诀：**单测跟源码走，集成留这里，项目归项目。** 删一个模块 = 连同它的同置单测一起删，不存在"测试还挂在旧目录"的漂移。

## 门禁如何守

- 同置单测落在 `kernel/`、`backends/`、`frontends/` 作用域内，方向禁单与项目无关性扫描自动生效（`architecture` 门禁）。
- 单测仅豁免 `node:test`/`node:assert` 两个测试设施包，其余方向禁单与包禁单照常生效；单测 import 项目代码或拿驱动包（如 hono）都会被判红。
- `foundation/tools/verify/selftest.mjs` 注入"同置单测 import 项目 / 拿驱动包"两个探针，确认门禁真的变红。

## 分层运行

- `npm run test:foundation` / `test:cockpit` / `test:storefront`：按层跑。
- `npm test`：全量。