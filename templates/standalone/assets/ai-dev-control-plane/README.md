# ai-dev-control-plane 0.1.0

> 消费侧：public · 种类：ai-engineering · 版本：0.1.0 · 来源：`platform/public/ai-engineering/ai-dev-control-plane`

## 职责

独立产品自带的 AI 开发控制面最小件：主题权威登记表模板、入口段（AGENTS 片段）、上下文查询与登记校验 CLI、任务卡与交付报告模板。零平台路径、零第三方依赖，产品运行与 AI 会话都不需要 Kaiwu 平台仓库在线。

## 文件

| 路径 | 用途 |
|---|---|
| `registry.template.json` | 产品根 `authority-registry.json` 的模板（`kaiwu.ai-control-plane.registry/1`）；生成产品时由生成器放到项目根 |
| `AGENTS.snippet.md` | 写入产品 `AGENTS.md` 的「控制面（任何任务的第一入口）」段落（各产品模板已内含） |
| `tools/control-plane.ts` | 上下文入口与登记表校验 CLI（`--task` 命中主题 / `--check` 校验 / `--json`） |
| `templates/任务卡.md` | T2/T3 大任务施工规格模板，与平台 `platform/governance/workflows/模板/AI项目上下文/任务卡.md` 同文 |
| `templates/交付报告.md` | 交付回执模板，与平台同名流程模板同文 |
| `tests/` | 登记表正反例、主题命中、CLI 退出码与模板快照漂移守护 |

## 用法

产品根目录执行（资产安装位置 `assets/ai-dev-control-plane/`）：

```bash
# 开始任务前：按任务命中唯一权威文档
node assets/ai-dev-control-plane/tools/control-plane.ts --task "实现用户登录"

# 校验登记表与 owner 文件
node assets/ai-dev-control-plane/tools/control-plane.ts --check

# 机器可读输出 / 指定项目根
node assets/ai-dev-control-plane/tools/control-plane.ts --task "..." --json
node assets/ai-dev-control-plane/tools/control-plane.ts --root <项目目录>
```

## 登记表规则

- `schema` 固定 `kaiwu.ai-control-plane.registry/1`；`updatedAt` 为 `YYYY-MM-DD`。
- `topics` 非空；`id` 为 kebab-case 且唯一；`status` ∈ `accepted` / `proposed` / `contested`；`owner` 为相对项目根的安全路径且文件必须真实存在。
- `contested` 必须写 `conflict` 说明；`nonAuthoritative[].kind` ∈ `evidence` / `planning-snapshot` / `reference` / `navigation` / `superseded` 且路径必须存在；`pending[]` 必须带 `id` 与 `summary`。
- 产品侧不校验文档头「状态」行（那是平台侧约定）；方向变化只改 `owner` 文档 + 更新登记表，不新开并列的「总体架构」。

## 契约面

对外暴露 `contract.d.ts`、`manifest.json`、`version.json`、`registry.template.json`、`AGENTS.snippet.md`、`tools/control-plane.ts`、`templates/` 与 `tests/`。

## 兼容与升级

- 生成产品时默认随包（与 `project-gate` 一起注入，在 `kaiwu.project.json` 的 `assetRefs`/`capabilityRefs` 声明）；旧产品可按需显式安装：`node platform/tools/copy-asset.ts platform/public/ai-engineering/ai-dev-control-plane --project <项目目录>`。
- 升级走 `node platform/tools/copy-asset.ts --upgrade <项目目录> ai-dev-control-plane`，不手工改资产副本。
- 根 `authority-registry.json` 归产品所有，升级资产不会覆盖它。

## 退出方式

删除 `assets/ai-dev-control-plane/`，并移除 `AGENTS.md` 的控制面段落与 `kaiwu.project.json` 中对应 `assetRefs`/`capabilityRefs` 即可退出；不注册、不上报、不依赖其他能力包。`tests/` 覆盖拷贝-删除后零残留。