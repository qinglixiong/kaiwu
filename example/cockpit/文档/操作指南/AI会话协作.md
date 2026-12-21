# 操作指南 · AI 会话协作（API 接口当总线）

多会话、多工具协作的执行协议：**状态由仓库承接，消息由 API 接口流水承接，凭据由登记库承接，Git 是唯一历史。** 本页只写驾驶舱项目的具体做法；通用原则见 `AGENTS/文档/指南/项目开发流程.md`「贯穿全程的纪律」。

## 通道约定

- AI 一律走 **Bearer HUB_AI_TOKEN**（存 `foundation/deploys/full-server/.local/env.local`），调与页面同一个入口的 `http://localhost:5173/api.node.js?action=<动作>`（一体化开发服务同进程同源；只有前后端分离/独立后端形态才走 `dev.backend.port`，默认 18090）。
- 后台网页是用户本人的（admin），AI 不登录、不重置（账号双轨铁律）；会话态操作用专属 agent 账号（`credentials.json`）。
- 服务启停与承载细节见《本地服务端.md》，本页不重复。

## 会话接入握手（开工第一动作）

1. 访问入口 `/health` 确认服务活着、backend=turso。
2. `action=list` 读服务清单，`action=controlplanes` 读控制面登记。
3. 在驾驶舱项目表找到本项目，按方面取登记：项目状态、任务、流水、交付物（`status` / `tasks` / `ledger.search?projectId=` / `artifact.list`）。
4. 流水与状态都已挂项目，按项目读即可，避免重复问用户、重复做。

## 凭据规则（规则唯一源：`规则.md` §19 R17「凭据只给一次」）

本页只记操作细节，规则本体不重复：

1. 查：`credentials.list&limit=50`（**必带 limit，默认截断 9 条**；只回 scope=global 条目）。
2. 查无 → 向用户要一次 → `credentials.register`：name / kind / level / **scope=global** / value / fingerprint / note（必写原件路径）。L3 只存指纹，值留在原件。
3. **本地零副本**（§19 的强化口径，2026-12-16 起）：`.local/` 只留 `env.local`（启动引导）、`credentials.json`（agent 账号，账号双轨铁律）、`hub.log`/`hub.pid`（运行态）。出现新的密钥文件即违规，逐字比对云库一致后删除。
4. 轮换时：云端 UPDATE + 原件更新 + 登记库同步，一条流水记录。

## 流水先行（动作前后都留痕）

- 写流水：`ledger.append`，字段 title / summary / **detail**（写清对象、动作、验证结果、涉及仓库）；summary 不能空。
- 新类别先 `ledger.category.add`（name + **description** 必填，写明存什么、detail 怎么写）。
- 移交包留痕：十个角色各自的移交包（判断 / 证据 / 专业产物 / 移交）与会诊结论卡，按段写进 `ledger.append` 的 detail；接手会话据此看出卡在哪一道视角，不凭对话记忆重问。角色顺序、移交包契约与判据在通用控制面的专家团注册表与各角色技能里，本页不重复。
- 踩坑沉淀：新坑修完当场写进本页「已知坑」，不留口头记忆。

## 收工（写入面上限，收口必做）

1. **流水**：本次做了什么、验证结果，`ledger.append` 一条。
2. **登记**：期间新增/轮换的凭据已入库；note 带路径（无则跳过）。
3. **反哺**：方针原地改（取舍与依据写进对应文档，无则零）；项目状态经 API 面更新（挂本项目）；Git 提交（体系改动必须留提交）。

写入面超出以上范围，先按控制面《信息归位》两分查是不是把登记写进了文档。

## 多会话并发

- 施工范围由仓库任务卡/租约承接（控面门禁把关），API 面流水是会话间的消息总线——**读文件与流水了解别会话进度，不读别人终端，不打断在施工的进程**（CodeBuddy 类：ps 交叉验证，不凭单一 pgrep）。
- 任何会话随时可退出：状态在文档、消息在流水、凭据在登记库，退出即反哺，不依赖对话记忆。

## 已知坑（按真实踩过记录）

| 坑 | 正解 |
|---|---|
| `credentials.list` 不带 limit 只回 9 条 | 必带 `limit=50` |
| 登记时 scope 填了项目名，列表看不见 | 一律 `scope=global` |
| env 解析正则 `[A-Z_]+` 漏数字键 | 用 `[A-Z0-9_]+` |
| 后台网页口令与库内哈希不一致（#22） | 走 Bearer 通道，不依赖网页会话 |
| 细粒度 GitHub 令牌不能建仓 | 建仓用 classic 全权令牌（缺 Administration write 时 403） |
| betterauth 库直查要 pipeline POST | `POST https://<host>/v2/pipeline`，Bearer TURSO_AUTH_TOKEN |

## 挂账时间表

| 事项 | 触发/期限 |
|---|---|
| hs_kv 退役 DROP（含 cs_* 遗留键） | 2026-12-22 确认无误后执行 |
| 007 二期：14 个空 collection 迁真表 | 该 collection 有首条数据时按同模式迁 |
| 热铁盒弱口令（MySQL 6 位 / ADMIN 8 位）强化 | 用户排期，动线上需走部署流程 |
| 中枢后台登录口令对齐（#22） | 与线上 AI 口令生成一并处理 |
