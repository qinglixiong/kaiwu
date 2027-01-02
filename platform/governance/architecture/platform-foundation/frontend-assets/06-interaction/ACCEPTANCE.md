# 验收项

> 每条「动作 → 可观察结果」；能指向检查的直接指命令。现状缺口项标注为待接线，不作为已通过证据。

## 行为归属

- [ ] 在 [`platform/frontend/components/`](../../../../../frontend/components/) 与 [`platform/frontend/primitives/`](../../../../../frontend/primitives/) 检索抽屉无障碍、Esc 关闭、全局焦点循环实现 → 不出现与 `attachDrawerA11y` 并行的第二套外壳级控制器；组件自身的对话框/输入/页签交互除外。
- [ ] 读 [`platform/app/clients/shell-controller.ts`](../../../../../app/clients/shell-controller.ts) 的状态快照与动作清单 → 状态面只有 `spec / page / title / tabs / nav / overlay / dark / viewport`，无 `layoutId / algorithm / profile / density` 字段与换壳动作。
- [ ] 跑 `grep -n "localStorage" platform/app/clients/` → 持久化键只有 `kaiwu.theme`；页签、浮层、导航状态不写存储。

## 契约与求值

- [ ] 跑 `node platform/tools/check-shell-assets.ts --json` → 退出码 0，`no-viable-presentation / unhostable / entry-shortfall / geometry-mismatch` 等 error/warn 为 0；`capability-uncovered` 与 `surface-unverified` 仅 info 且归属可辨。
- [ ] 读 [`platform/app/shell.ts`](../../../../../app/shell.ts) 的 `buildShellProfile`（230-240 行）→ 未构造 `slotCapabilities / capabilities` 时，文档与诊断不得把能力覆盖报成已兑现；该缺口接线前保持 info 跟踪。
- [ ] 读 [`platform/public/contracts/shell-slots/src/index.ts`](../../../../../public/contracts/shell-slots/src/index.ts) 的 300-330 行 → 承载位枚举为 `drawer / popover / sheet / dialog`；预算模型只覆盖 `drawer`，其余形态不被按够大放行。

## 宿主一致性

- [ ] 读 [`platform/frontend/bindings/view-bindings/contract.d.ts`](../../../../../frontend/bindings/view-bindings/contract.d.ts) → 宿主节点翻译与标准绑定工厂只经该包暴露；绑定层与协议层源码检索不到 React/Vue/hook/jsx 框架词。
- [ ] 对照 [`platform/app/clients/react/app.ts`](../../../../../app/clients/react/app.ts) 与 [`platform/app/clients/vue/app.ts`](../../../../../app/clients/vue/app.ts) → 两者经同一控制器装配，模型消费形状一致；分叉点（如抽屉无障碍挂载缺失）在 [IMPLEMENTATION.md](IMPLEMENTATION.md) 记为差异，不留未记录分叉。
- [ ] 扫 [`platform/frontend/shells/implementations/partition/tests/`](../../../../../frontend/shells/implementations/partition/tests/) 与 [`platform/app/clients/tests/`](../../../../../app/clients/tests/) → 焦点归还、Esc 关闭、滚动锁的测试覆盖范围可枚举；当前无抽屉无障碍专测这一现状在 [IMPLEMENTATION.md](IMPLEMENTATION.md) 标注，接线前不宣称已守住。
