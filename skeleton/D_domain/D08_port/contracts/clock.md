# Clock 契约（D08 端口）

状态：冻结（Wave 0 自旧地基 foundation/kernel/ports/clock.contract.md 迁移）
一句话：时间只从这一个插座取，业务禁止直接调 `Date.now()` / `new Date()`。

## 接口面
- `Clock.now(): number` — UTC 毫秒整数

## 行为条款
- 一切"当前时间"判断必须经端口注入（装配上下文 clock），不得在业务/领域代码内直接取系统时间。
- 时间口径统一为 UTC 毫秒整数，不做时区换算。

## 限制
- `now()` 只读、无副作用、不保证单调。

## 不支持
- 不提供定时器 / 延迟调度能力；需要调度走各运行时自身机制（C04）。

## 实现
- 迁移源：foundation/kernel/defaults/clock.ts（系统时钟默认件，已验证）。
- 新实现落点：F_infrastructure/F07_kernel_capability（Wave 1）；测试可注入假时钟实现同接口。