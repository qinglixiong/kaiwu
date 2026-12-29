# trigger-contract · 平台统一触发契约

平台底座原语，定义所有浮层与触发式交互共用的状态模型与关闭纪律。它不是某个组件的私有实现：任何提供 Trigger / Surface 的资产（下拉级联、页签快选、选择器、弹出层、对话框等）都必须消费这一份状态机，不得自造第二套开关规则。

## 三态契约

| 状态 | 含义 | 进入方式 |
|---|---|---|
| `closed` | 浮层不可见 | 初始态或任一显式关闭入口之后 |
| `hover` | 本地预览，不改 URL、不改 `open` | `decideTriggerHover` |
| `pinned` | 用户已确认钉住，不受指针离开与宿主异步重绘影响 | `decideTriggerClick` 从 `hover` 升级并钉住、从 `closed` 打开，或 `decideTriggerOpen` 幂等打开 |

关键不变式：**hover 已开时点击同一触发器只升级为 `pinned`、绝不关闭**；`pinned` 再点同一触发器才显式收起；`resize` / 滚动只重定位，不进入关闭路径。

## 显式关闭白名单

只允许五个入口关闭，任何隐式路径（指针离开 `pinned`、宿主重绘、URL 更新、窗口尺寸变化、焦点转移）都不得关闭：

1. `Esc` → `decideDismiss`；
2. `pinned` 态再点同一触发器 → `decideTriggerClick` 的 `close` 分支；
3. 点击浮层外部（iframe 区域由宿主透明遮罩接管）→ `decideDismiss`；
4. 点击候选项确认 → `decideDismiss`；
5. 切换到另一浮层 → `decideTriggerClick` 的 `switch` 分支。

## 标准消费

```ts
// 类型契约看 contract.d.ts；包间实现只走公开入口 index.ts，不 import 内部 src/。
// 一、TS 侧直接消费函数（状态迁移唯一实现，可为纯核心注入）：
import { decideTriggerClick, decideTriggerOpen, decideDismiss, initialTriggerState } from '.../primitives/trigger-contract/index.ts';

// 二、浏览器运行时内联同一份源码（TRIGGER_STATE_MACHINE 由上面同一批函数 toString 投影，不手写第二次）：
// ${TRIGGER_STATE_MACHINE}
// var state = initialTriggerState();
// 所有开关判定走 decideTrigger* / decideDismiss，不写本地 toggle 分支。
```

当前平台样板消费者：`cascade-dropdown`（横竖结合下拉级联）、`tabs`（网格快选浮层）、`select`（选择器，只用 `closed / pinned` 两态，从不调用 hover）。

## 退出条件

删除本包前须确认平台桶零引用；所有消费方迁移到替代公共原语后可移除。本包无第三方依赖、无 DOM 依赖、无业务状态。
