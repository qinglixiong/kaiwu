# 阶段 F · 项目自治与渐进迁移验证

> 状态：**DONE**（E0 机器证据）
> 验证对象：`projects/storefront`（`maturity: reference`、`role` 明写「黄金样板；无生产部署」；**不认定为商业产品**）。
> 依据：`ADR-0069` §2.2 / §六、总施工令 §3.2 / §12 阶段 F / §14。

## 一、独立 checkout 全链验证

将 `projects/storefront` 整目录复制到 `/tmp/kaiwu-autonomy-.../storefront`（路径不含 `platform/` 或 `projects/` 父链），`git init` 作为独立 Git 仓库，在完全脱离本仓主仓库的环境下顺序执行：

| 阶段 | 命令 | 退出码 | 关键输出 |
|---|---|---|---|
| build | `node build.mjs` | 0 | TS → `.mjs` 编译完成，零第三方依赖、零平台引用 |
| check | `node check.mjs` | 0 | `通过 5/5 · 退出码 0`（顶层准入、源码边界 35 文件 0 禁止引用、契约一致性 30 处引用、7 个 assets 凭证、自带单测 4 pass / 0 fail） |
| test | `node --test tests/*.test.mjs` | 0 | 18 pass / 0 fail（含阶段 C 新增 3 项 minStock 子测试；file/sqlite 换装等价测试通过） |
| start | `node server.mjs`（`PORT=<随机>`、`HOST=127.0.0.1`） | 0 | `[storefront] 独立服务已启动：http://127.0.0.1:<port>/`；首页 200；未登录 `GET /api/products.list` 返回 401（会话守卫有效），到期 SIGTERM 正常退出 |

复现命令：`node --test tooling/workspace/tests/autonomy.test.mjs` → **2 pass / 0 fail**。

## 二、独立 CI 方案

`tooling/workspace/templates/independent-product.ci.yml`：零平台依赖，可整文件拷入独立产品仓库 `.github/workflows/ci.yml`，步骤为 `checkout@v4` → `setup-node@24` → `node build.mjs` → `node check.mjs` → `node --test tests/*.test.mjs` → `node server.mjs` 启动冒烟（首页 200 + 未登录接口 401）。测试断言该模板不含 `platform/`、`#platform/`、`../../`、`shell.config`、`启动.mjs`、`platform.lock`。本仓根 CI 维持 ADR-0066「构建 → 质量门、无上传」不变。

## 三、过程中发现并修复的真实自治阻塞

独立 Git 仓库自带 `.git/` 被 `project-gate@0.1.0` 误判为「未登记顶层目录」。已按阶段 E 的显式升级流程修复源门禁并同步 7 个项目副本，使脱离主仓的 `node check.mjs` 真正通过（详见 `能力资产闭环验证-E.md` §三）。

## 四、渐进迁移与回滚策略（不执行不可逆迁移）

- 本轮不移走 `projects/` 下任何项目、不删除历史资产；`storefront` 仅作为自治验证参考样板。
- 商业产品另建独立私有仓库后逐个外迁：每项目附清单（源码、assets、contracts、tests、data 样本）、依赖分析、独立 CI、独立验证证据与回滚方案；回滚即恢复主仓内对应目录与提交。
- `examples/standalone` 与 `examples/migrated-storefront` 本轮已安装本地 `project-gate` 并将 `check.mjs` 改为项目内相对导入（见阶段 G），作为最小自治对照。
