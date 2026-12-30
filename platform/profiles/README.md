# Profile 定义（唯一事实源）

每个子目录是一份 Profile，内容只在 `<id>/profile.json`。生成器
（`platform/tools/create-product.ts`）通过 `platform/tools/profile-registry.ts` 读取，
代码里不保存任何 Profile 内容；新增或修改 Profile 只改 JSON。

## 字段（封闭定义，`kaiwu.profile/2`）

| 字段 | 含义 |
| --- | --- |
| `schema` | 固定 `kaiwu.profile/2`，不认识即拒绝 |
| `id` | Profile 身份，必须与其所在目录名完全一致 |
| `version` | Scaffold Profile 自身语义版本（SemVer `x.y.z`），门禁见下文「版本规则」 |
| `templateId` / `templateVersion` | 模板身份与版本，原样写入生成物的 `templateProvenance` |
| `templateRoot` | 模板目录，仓库内相对路径（`/` 分隔），必须真实存在且含 `kaiwu.project.json.tpl` |
| `kinds` | `--kind` 取值集合；同一 kind 全局只允许一个 Profile 声明 |
| `includeGate` | 是否把 `project-gate` 与 `ai-dev-control-plane` 登记为 `deps/tooling` 依赖 |
| `projectKind` | 写入 `kaiwu.project.json` 的项目 kind，限 `application/service/library/cli/other` |
| `renderMode` | 生成物的渲染时机，限 `static/ssr/csr`；不声明按 Profile id 缺省（`static-site` → `static`、`browser-web-app` → `csr`、其余 `ssr`） |

出现未定义字段、缺字段、类型错误、id 与目录不一致、kind 重复、模板引用失效，都在加载时报错并指出具体文件。

## 版本规则（Scaffold Profile 与模板版本各自独立）

| 变化 | 要做的事 |
| --- | --- |
| Profile 语义：`id` / `templateId` / `templateRoot` / `kinds` / `includeGate` / `projectKind` / `renderMode` | 必须提升 `version`，再 `node platform/tools/profile-lock.ts --update` |
| 纯模板内容（模板文件字节） | 只提升 `templateVersion`，不动 `version`，不需要更新 Lock |
| 版本只允许前进 | 回退（含 `1.2.0` → `1.1.0`）在 Lock 门禁与版本门都失败 |
| Profile 身份删除/改名 | 先 `--prune <old-id>` 显式移除旧条目，再新增；`--update` 不会静默丢弃 |

`profile.lock.json`（`kaiwu.profile-lock/1`）记录每个 Profile 上一次已发布的 `version` 与语义摘要
`semanticDigest`（对上述六个语义字段的确定性摘要，复用 `copy-asset.ts` 的 `computeDigest`）。
`node platform/tools/profile-lock.ts` 默认做快照校验：Lock 与当前 Profile 不一致即失败；
`--update` 只用于把**已经合法升版**的语义写回快照，它是记录动作，不是绕过版本升级的后门。
版本号按严格 SemVer 校验：只接受 `x.y.z`，**不接受前导零**（`01.0.0` / `1.01.0` / `1.0.01` 全部拒绝）；
三段数字按 BigInt 精确比较，不受 JS `Number` 精度（2^53）限制。
调试或测试可用 `--root <dir>` 指向隔离仓库，避免触碰真实 Lock。

## 两点既有事实

- **一个模板目录可以服务多个 Profile**：`cli` 与 `library` 共用 `templates/profiles/cli-library`，靠各自 `profile.json` 里的 `templateId`/`projectKind` 区分。Profile 与 Template 不是一对一关系，不要强行拆开。
- **`custom` 的 `projectKind` 是 `application`**：project-gate 的声明校验不接受 `other`，而 custom 是可运行应用骨架。

## 数量口径：8 个 Profile / 6 个 Profile 模板目录

- **Profile 条目 8 个**：`browser-web-app`、`cli`、`cloudflare-worker`、`custom`、`full-stack-web-app`、`library`、`node-service`、`static-site`，全部在 `platform/tools/tests/fixtures/profile-baseline.json` 生成基线内。
- **Profile 模板目录 6 个**（`templates/profiles/` 下）：`static-site`、`browser-web-app`、`cloudflare-worker`、`full-stack-web-app`、`cli-library`（服务 `cli` 与 `library` 两个 Profile）、`custom`。
- **`node-service` 是第 8 个条目但不是 `templates/profiles/` 目录**：它使用 `templates/standalone`，且 `includeGate=false`。
- 因此「六个 Profile」指的是模板目录数（2026-12-26 架构验收报告口径），不是 Profile 条目数；两者不可混用。
