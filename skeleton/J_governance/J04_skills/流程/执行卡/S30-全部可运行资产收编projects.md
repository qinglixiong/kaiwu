---
card: S30
title: 全部可运行资产收编 projects/ 标准项目（standalone 运行时 + 三演示迁移 + 验收台项目化 + example 只留证据）
level: card
status: done
date: 2026-12-21
deciders: 用户（「验收台项目里还欠着的其他东西都应该按标准结构来」「全部迁成 projects/ 标准项目」）＋治理 AI
---

# S30 · 全部可运行资产收编 projects/

## 开工必读（加载协议）
先读根 `AGENTS.md` → `J_governance/J09_control_plane/加载协议.md` → ADR-0012/0013 → `shell.config.mjs` → 本卡。第一回合输出归口回执四行（归口层/触达技能/边界/验收），再按 A 宿主扩展 → B/C 迁移项目 → D 门禁文档与验收推进。

## 用户拍板
- 验收台、三个示例演示（admin-demo、admin-scaffold、CoolAdmin 内化版）以及欠着的遗留物全部迁成 `projects/` 标准项目，不再留在 `example/` 各自裸跑。
- 项目按同一套标准目录与声明；现有界面、账号、功能保持可用。
- 完成后给出验证结果与结构说明。

## 交付清单
1. **C05 standalone 运行时**：`discover.mjs` 识别 `runtime`(host/standalone)/`entry`/`extraLayers`；`server.mjs` 在登录前把 `/<id>/…` 转发给 standalone 项目 `handler`（ctx.pathname 去前缀），新增 `/framework/a10/*` 公开静态路由；`shell.mjs` 项目切换使用 entry；`build.mjs` 支持 `extraLayers`。
2. **三演示迁入**：
   - `projects/admin-demo/`（runtime standalone，assets/ 客户端，server.mjs handler，shared/core 走 `#d09`，modules/pages 声明 5 页，tests 5 项）。
   - `projects/admin-scaffold/`（同上，shared/{core,config,log-view,seed,zip}，核心走 `#d09/#d01`，声明 11 页，tests 2 件）。
   - `projects/cooladmin/`（同上，shared/data 走 `#d09`，A10 外观套改由宿主 `/framework/a10/*` 提供，声明 13 页，tests 1 件）。
   - 客户端 API/资源全部改相对路径适配 `/<id>/`；去掉各自 `createServer/listen` 与端口，删除 example 下可运行副本。
3. **验收台项目化**：新增 `projects/console/`（project.json runtime standalone entry `/console/` extraLayers `J_governance/J10_console`、modules/pages 声明、server.mjs 读取 J10 `out/index.html`、tests 2 项、README）；J10 仍是唯一生成源与产物；`shell.config.mjs` 新增 `demo`、`console` 剖面；`启动.mjs` 支持剖面启动与 `KAIWU_OPEN=1` 自动打开；`打开验收台.command` 改走 `node 启动.mjs console`。
4. **example 只留证据**：删除重复旧存档 `example/cockpit`；`example/` 仅剩 `absorb-headless`、`absorb-cooladmin/{映射方案,表现契约,evidence}`、`admin-scaffold/映射方案.md`。
5. **门禁/标准/文档**：`检查项目.mjs` 允许顶层 `assets/` 与 `node:` 内建；校验 runtime/entry/extraLayers、standalone 无自建服务、`example/` 无 `server.mjs`；`检查全部.mjs` 项目端到端步骤纳入全部 6 个项目；`分层标准.md` §五·二 更新两形态与三类边界；`规则清单.md` R-PROJ-01 更新；ADR-0013；`内化登记.json` headless-shell 补 S30；`J10_console/README.md` 七视图与 app-map 视图补运行形态/入口；重建验收台 `out/index.html`；根 `README.md` 重写；驾驶舱 seed/help 清掉「待迁入 projects/」与旧入口说明。

## 验收
- `cd skeleton && node J_governance/J06_scripts/脚本/检查全部.mjs` 全绿（含 6 项目端到端测试）。
- `node 启动.mjs list` 列出 6 个合规项目及统一入口；`node 启动.mjs` 下：`/admin-demo/`、`/admin-scaffold/`、`/cooladmin/`、`/console/` 均可直接访问，演示各自登录/API 可用；`/cockpit`、`/storefront` 走宿主登录。
- `node 启动.mjs build all` 产出 cockpit/lab/demo/console 交付目录。
- 提交信息带 `[card:S30]` 并推送。
