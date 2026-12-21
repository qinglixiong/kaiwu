---
card: S24
title: 入口封装升级更好线 · imports 字段原生预防
level: card
status: doing
date: 2026-12-21
deciders: 用户（做到更好）＋治理 AI
supersedes_note: S23 的 A 是门禁检测版（行业线）；本卡升级到原生预防（更好线）
---

# S24 · 入口封装升级更好线（imports 字段原生预防）

## 开工必读（先于第 0 步）
先读根 `AGENTS.md` → `J_governance/J09_control_plane/加载协议.md` §七 → 本卡 → `J_governance/J04_skills/流程/并行施工流程.md` → 目标层 README；第一回合只输出归口回执四行并停下。本卡为治理自施工（用户「做到更好」＋S23 连续自主授权延续），回执后即按 生成器→改写→门禁→登记 顺序施工，不再逐条停等。

## 用户拍板
「做到更好」＝把封装从行业线（门禁事后检测）升级到更好线（违规根本发生不了）。
路径确认时用户暂离，按明确意图＋AI 推荐 X（原生封装）连续执行。

## 取证（实验，/tmp 非仓库）
- package.json `exports` 对**相对路径**跨层 import 无效（实验1：相对直达内部照样成功）→ 纠正 S23 末轮说法。
- `exports` 对**包名** import 有效（实验2：bare 直达内部 ERR_PACKAGE_PATH_NOT_EXPORTED），但需 node_modules 链接。
- **`imports` 字段（#别名）最优**（实验3）：嵌套子目录 `#pkg` 走正门正常；`#pkg/internal.mjs` 原生拒绝
  ERR_PACKAGE_IMPORT_NOT_DEFINED；**无需 node_modules**，克隆即跑保住，零 npm 零构建。

## 方案
1. 根 `skeleton/package.json`：type module＋imports 把每层别名 `#<层码小写>` 只映射到该层 src/index.mjs。
2. 跨层 src 引用从相对路径改 `#<层码>`；同层引用保持相对。
3. 检查依赖方向.mjs：解析 #别名→层（读 imports 映射）；跨层相对 src 引用判红（堵相对路径绕过 imports 的 loophole）；
   保留 tests/ 共享夹具＋J06 lib 豁免；依赖方向 u/p/x 照查。
4. 原生预防（imports 拒绝内部子路径）＋门禁（堵相对跨层＋查方向）＝完整强制。
5. 分层标准§四·9/§五升级表述＋规则清单 R-ARCH-05 升级＋ADR-0008＋教学。

## 边界
- 不动业务逻辑/层职责/依赖方向；只换跨层引用机制＋门禁解析。
- 平台提供层无目录无别名；未建层不建别名。
- 不做 C（agent loop，暂缓）；不动 S22 遗留复核#5。

## 验收
- 负例：`#d06/某内部.mjs` 原生解析拒绝（实证）；跨层相对 src 引用门禁判红。
- 统一门禁全绿；demo node:test＋HTTP 冒烟全过；克隆即跑（无 node_modules）。
- commit [card:S24] push CI 绿。