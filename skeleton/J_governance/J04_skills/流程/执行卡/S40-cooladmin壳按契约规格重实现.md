---
card: S40
title: cooladmin 壳按槽位契约规格重实现并通过同一套契约测试
level: card
status: pending
date: 2026-12-21
deciders: 用户（换壳页面不改；不留口子）＋治理 AI
depends: [S38, S39]
---

# S40 · cooladmin 壳按契约规格重实现

## 开工必读（加载协议）
先读根 `AGENTS.md` → `J_governance/J09_control_plane/加载协议.md` → S37–S39 卡与 ADR-0017 → cooladmin 壳 README → 本卡。第一回合输出归口回执四行。

## 归口回执
- 归口：A10 `shells/cooladmin`（壳实现与能力声明）、C05（壳适配器注册）、projects/cooladmin（standalone 壳接入）、I03（契约测试）。
- 边界：不重画 cooladmin 外观；不改其页面业务；只把壳渲染改成槽位适配器，验证同一页面模型换壳不改。

## 交付物
1. cooladmin 壳适配器按 A10 槽位契约渲染（brand/primary-nav/topbar/tabs/main/user-menu 等），未提供槽位保持显式 `unsupported` 或声明降级，不静默处理。
2. 同一套壳契约测试对 console 与 cooladmin 双跑通过；项目切换入口保留且符合槽位/降级声明。
3. 页面模型跨壳验证：驾驶舱页面模型在 cooladmin 适配器下可渲染（或给出明确的 unsupported 槽位降级/报错路径），无页面代码分叉。
4. 更新 cooladmin capabilities/README/ADR 相关记录；重跑全量门禁与端到端。

## 验收口径
- 全量门禁绿；cooladmin 契约测试与项目测试通过；外观回归无未确认差异。
- 提交带 `[card:S40]`；合 main 后 CI 绿。

## 教学栏
人话三件套：①第二套壳证明“换壳不改页面”不是口号；②看同一份契约测试是否同时约束两套壳；③概念钉格＝Adapter 与 Conformance Suite（一致性测试套件）。

## 过渡与退出
若 cooladmin 某些槽位暂不支持，必须显式 `unsupported` 并由页面 `requiredSlots` 决定是否可用；不得加壳专属旁路。
