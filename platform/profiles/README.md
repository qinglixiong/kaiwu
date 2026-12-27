# Profile 定义（唯一事实源）

每个子目录是一份 Profile，内容只在 `<id>/profile.json`。生成器
（`platform/tools/create-product.ts`）通过 `platform/tools/profile-registry.ts` 读取，
代码里不保存任何 Profile 内容；新增或修改 Profile 只改 JSON。

## 字段（封闭定义，`kaiwu.profile/1`）

| 字段 | 含义 |
| --- | --- |
| `schema` | 固定 `kaiwu.profile/1`，不认识即拒绝 |
| `id` | Profile 身份，必须与其所在目录名完全一致 |
| `templateId` / `templateVersion` | 模板身份与版本，原样写入生成物的 `templateProvenance` |
| `templateRoot` | 模板目录，仓库内相对路径（`/` 分隔），必须真实存在且含 `kaiwu.project.json.tpl` |
| `kinds` | `--kind` 取值集合；同一 kind 全局只允许一个 Profile 声明 |
| `includeGate` | 是否注入 `assets/project-gate` 能力副本 |
| `projectKind` | 写入 `kaiwu.project.json` 的项目 kind，限 `application/service/library/cli/other` |

出现未定义字段、缺字段、类型错误、id 与目录不一致、kind 重复、模板引用失效，都在加载时报错并指出具体文件。

## 两点既有事实

- **一个模板目录可以服务多个 Profile**：`cli` 与 `library` 共用 `templates/profiles/cli-library`，靠各自 `profile.json` 里的 `templateId`/`projectKind` 区分。Profile 与 Template 不是一对一关系，不要强行拆开。
- **`custom` 的 `projectKind` 是 `application`**：project-gate 的声明校验不接受 `other`，而 custom 是可运行应用骨架。
