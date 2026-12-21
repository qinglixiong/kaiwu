---
card: S43
title: cooladmin 壳按槽位契约规格重实现并通过同一套契约测试
level: card
status: pending
date: 2026-12-21
deciders: 用户（换壳页面不改；不留口子）＋治理 AI
depends: [S39, S40, S41]
---

# S43 · cooladmin 壳按契约规格重实现

## 开工必读（加载协议）
先读根 `AGENTS.md` → `J_governance/J09_control_plane/加载协议.md` → S37–S42 卡、ADR-0017、ADR-0018 与《设计系统与组件标准.md》→ cooladmin 壳 README → 本卡。第一回合只输出归口回执四行并停下，不调用工具、不改文件。

## 归口回执
- 归口：A10 `shells/cooladmin`（壳实现与能力声明）、C05（壳适配器注册）、projects/cooladmin（standalone 壳接入）、I03（契约测试）。
- 边界：不重画 cooladmin 外观；不改其页面业务；只把壳渲染改成槽位适配器，验证同一页面模型换壳不改；壳内基础 UI 优先消费 S41 标准组件，不自建私有组件。

## 第 0 步（不做不开工）
按治理流程建独立 worktree/分支；只改认领域；生成物由构建/门禁重建，不手改。

## 范围与禁改
- 可写：`A_client/A10_design_system/shells/cooladmin/`、`C_application/C05_composition_root/` 壳适配器注册、`projects/cooladmin/` 壳接入与必要的组件调用、`I_delivery/I03_test/` 壳契约测试及对应测试入口。
- 只读：S37–S39 壳契约/页面模型唯一源、A10 令牌/主题值、其它项目业务代码。
- 禁改：不新增壳专属页面旁路；不改业务规则；不引入外部源码或私有组件副本。

## 交付物
1. cooladmin 壳适配器按 A10 槽位契约渲染（brand/primary-nav/topbar/tabs/main/user-menu 等），未提供槽位保持显式 `unsupported` 或声明降级，不静默处理。
2. 同一套壳契约测试对 console 与 cooladmin 双跑通过；项目切换入口保留且符合槽位/降级声明。
3. 页面模型跨壳验证：驾驶舱页面模型在 cooladmin 适配器下可渲染（或给出明确的 unsupported 槽位降级/报错路径），无页面代码分叉。
4. cooladmin 壳内按钮等基础 UI 优先消费 S41 标准组件；不新增私有组件写法，其余组件迁移由 S44 按账本收口。
5. 更新 cooladmin capabilities/README/ADR 相关记录；重跑全量门禁与端到端。

## 验收口径
- 全量门禁绿；cooladmin 契约测试与项目测试通过；外观回归无未确认差异。
- 提交带 `[card:S43]`；合 main 后 CI 绿。

## 教学栏
每步汇报人话三件套＋每轮末 teach-back 一句；概念钉格＝Adapter 与 Conformance Suite（一致性测试套件）。①第二套壳证明“换壳不改页面”不是口号；②看同一份契约测试是否同时约束两套壳。

## 过渡与退出
若 cooladmin 某些槽位暂不支持，必须显式 `unsupported` 并由页面 `requiredSlots` 决定是否可用；不得加壳专属旁路。