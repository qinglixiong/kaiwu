<!-- 自动生成：recipes 生成器产出，勿手改；源＝governance/J05_assets/recipes/recipes.json；重跑 node platform/delivery/I01_build/generators/recipes/build.mjs -->

# 黄金路径配方（Golden Path Recipes）

> 本文件由 recipes 生成器从 `governance/J05_assets/recipes/recipes.json` 投影，**勿手改**；改配方先改正本，再跑 `node platform/delivery/I01_build/generators/recipes/build.mjs` 与门禁 `node platform/governance/J03_rules/门禁/检查配方.mjs`（ADR-0048 / R-ARCH-13）。

黄金路径配方是“想做哪类项目先按哪套标准起步”的可验证装配：每条配方写明默认装配（runtime / shell / appearance）、必选系统、可选系统、版本范围、适用场景与示例项目。

## 用法

```bash
node platform/quality/J06_scripts/脚本/新建项目.mjs --id <id> --title "<标题>" --recipe <配方id>
```

- 必选系统由配方自动装配；`--systems` 仅可追加配方声明的可选系统，追加其他系统会被拒绝并列出允许项。
- 生成的 `projects/<id>/project.json` 会写入 `"recipe": "<配方id>"` 记录来源；配方门禁校验声明 recipe 的项目与配方一致（runtime、systems 覆盖必选且不超出必选＋可选）。

## 配方总表

| 配方 | 标题 | 适用场景 | 必选系统 | 可选系统 | 版本范围 | 默认装配 | 示例 |
|---|---|---|---|---|---|---|---|
| `admin-crud` | 后台 CRUD 管理端 | 需要账号登录与后台管理界面的内部系统、运营台、台账类应用；列表/表单/状态流转等标准 CRUD 场景，希望从可过门禁的标准骨架起步 | `app-shell`、`host` | `iam`、`contracts`、`resource-engine`、`data`、`cross-cutting` | `app-shell ^1.0.0`、`host ^1.0.0`、`iam ^1.0.0`、`contracts ^1.0.0`、`resource-engine ^1.0.0`、`data ^1.0.0`、`cross-cutting ^1.0.0` | runtime=`host` / shell=`console` / appearance=`standard` | `projects/cockpit` |
| `storefront` | 商城/业务前台 | 商城前台、门户首页、面向客户的查询与下单页面；需要 host 通用宿主的同源 API 与权限上下文，但业务域偏前台展示 | `app-shell`、`host` | `contracts`、`data`、`iam`、`cross-cutting` | `app-shell ^1.0.0`、`host ^1.0.0`、`contracts ^1.0.0`、`data ^1.0.0`、`iam ^1.0.0`、`cross-cutting ^1.0.0` | runtime=`host` / shell=`console` / appearance=`standard` | `projects/storefront` |
| `landing-site` | 展示站/轻门户 | 产品介绍、说明文档、活动页等以静态展示为主的站点；希望用最小系统集合快速起步并保持后续可扩展 | `app-shell`、`host` | `design-system`、`contracts` | `app-shell ^1.0.0`、`host ^1.0.0`、`design-system ^1.0.0`、`contracts ^1.0.0` | runtime=`host` / shell=`console` / appearance=`standard` | `projects/storefront` |

## 配方详情

### `admin-crud` · 后台 CRUD 管理端

按统一宿主起步的标准后台：登录、SSR 页面、同源动作 API 与权限上下文开箱即用，再按需接入权限、契约、资源引擎与数据能力。

**适用场景**
- 需要账号登录与后台管理界面的内部系统、运营台、台账类应用
- 列表/表单/状态流转等标准 CRUD 场景，希望从可过门禁的标准骨架起步

**默认装配**：runtime=`host` / shell=`console` / appearance=`standard`

**必选系统**：`app-shell`、`host`
**可选系统**：`iam`、`contracts`、`resource-engine`、`data`、`cross-cutting`

**版本范围**

| 系统 | 版本范围 |
|---|---|
| `app-shell` | `^1.0.0` |
| `host` | `^1.0.0` |
| `iam` | `^1.0.0` |
| `contracts` | `^1.0.0` |
| `resource-engine` | `^1.0.0` |
| `data` | `^1.0.0` |
| `cross-cutting` | `^1.0.0` |

**示例项目**：`projects/cockpit`


### `storefront` · 商城/业务前台

面向外部访客的业务前台：沿用统一宿主与标准外壳，先做商品、订单这类业务页面，再按需接入契约与数据能力。

**适用场景**
- 商城前台、门户首页、面向客户的查询与下单页面
- 需要 host 通用宿主的同源 API 与权限上下文，但业务域偏前台展示

**默认装配**：runtime=`host` / shell=`console` / appearance=`standard`

**必选系统**：`app-shell`、`host`
**可选系统**：`contracts`、`data`、`iam`、`cross-cutting`

**版本范围**

| 系统 | 版本范围 |
|---|---|
| `app-shell` | `^1.0.0` |
| `host` | `^1.0.0` |
| `contracts` | `^1.0.0` |
| `data` | `^1.0.0` |
| `iam` | `^1.0.0` |
| `cross-cutting` | `^1.0.0` |

**示例项目**：`projects/storefront`


### `landing-site` · 展示站/轻门户

以展示信息为主的轻量站点：只依赖统一宿主与外壳两件必选能力，按需再加设计系统或契约，保持最小能力面。

**适用场景**
- 产品介绍、说明文档、活动页等以静态展示为主的站点
- 希望用最小系统集合快速起步并保持后续可扩展

**默认装配**：runtime=`host` / shell=`console` / appearance=`standard`

**必选系统**：`app-shell`、`host`
**可选系统**：`design-system`、`contracts`

**版本范围**

| 系统 | 版本范围 |
|---|---|
| `app-shell` | `^1.0.0` |
| `host` | `^1.0.0` |
| `design-system` | `^1.0.0` |
| `contracts` | `^1.0.0` |

**示例项目**：`projects/storefront`


---

配方正本：[`recipes.json`](./recipes.json)；门禁：`node platform/governance/J03_rules/门禁/检查配方.mjs`。