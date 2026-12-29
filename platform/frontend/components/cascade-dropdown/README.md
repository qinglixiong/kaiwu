# cascade-dropdown · 横竖结合的下拉级联（平台呈现绑定）

横向标准行容器常驻（只占三行行高），完整候选树收在触发式浮层里：hover 或 click 行末触发器，从该级为根展开竖列，再逐级向右展开下一级。状态语义由 `cascade-nav` 的 `browse / open` 承担，浮层开关严格消费平台公共原语 `trigger-contract` 的 `TRIGGER_STATE_MACHINE`（浏览器内联与单元测试共用同一份源码），本包不私藏第二份状态机。

React 绑定：`createReactCascadeDropdownBinding(ReactApi)`（注入宿主 API，零框架静态 import；直接渲染触发器与候选列，复用 `trigger-contract` 三态纯函数）。

公开入口：`index.ts`（跨包只从这里 import 本包能力与类型，不直接引用 `src/`）。

## 何时用

- 多级依赖选择，但横向空间宝贵、常驻竖列会挤占画布。
- 选项长度不一、单项数量较多（十几到几十项），平铺页签横向溢出或弹出快选层遮挡下一行。
- 需要在桌面与窄屏共用同一份声明投影。

不适合：扁平选项直接用 Select/Tabs；任意深度任意节点可选用 TreeSelect。

## 三态契约（稳定性核心）

浮层只有 `closed / hover / pinned` 三态，关闭只允许五个显式入口：

1. `Esc`；
2. `pinned` 态再点同一触发器（或点已选中页签）；
3. 点击浮层外部（画布 iframe 区域由透明遮罩接管，吞掉首次点击）；
4. 点击候选项确认并派发 `kw:cascade-change`；
5. 切换到另一浮层。

关键不变式：**hover 已开时 click 只升级为 `pinned`、绝不关闭**；`pinned` 不受指针离开影响；`hover` 离开才自动收起；窗口 resize / 滚动只重定位不关闭；宿主重绘后凭 `window.__kwCdropIntent` 恢复 `pinned`，不因 URL 更新而莫名收起。

## 标准消费

```ts
import { renderCascadeDropdownTrigger, renderCascadeDropdown, CASCADE_DROPDOWN_RUNTIME } from '.../cascade-dropdown/contract.d.ts';
```

宿主把 `cascade-nav` 的 `resolveCascade()` 结果连同各级 `transitions`（按父路径复合键索引的本级候选）传给 `renderCascadeDropdown()`，在每个横向标准行末尾附加 `renderCascadeDropdownTrigger()`，并内嵌 `CASCADE_DROPDOWN_RUNTIME`。运行时派发 `kw:cascade-change` 事件 `{ key, level, value }`，宿主据此更新 URL 并重投影当前组合；宿主 `applySelection()` 需在异步重绘落地后按 `window.__kwCdropIntent.pinned` 调 `window.KwCascadeDropdown.openPinned(level)` 恢复钉住态。

## 设计纪律

- **横竖分工**：横向行只呈现当前打开路径与触发入口，占空间恒定；竖列候选按需出现，用完收起。
- **列宽列高固定**：浮层列宽与列高由语义令牌固定，选项超长单行省略并把全称放 `title`，列内滚动，最多向右展开 3 列。
- **DOM 复用**：hover 预览只更新按钮状态与子列，列与同序选项节点原地复用，避免鼠标下方节点被销毁触发伪 `pointerout`。
- **hover 预览 / click 确认**：hover 只改 `browse` 并本地展开下一列，不改 URL、不动画布；点击任一级按 `changeOnSelect` 确认并派发 `kw:cascade-change`。
- **小屏下钻**：窄屏下浮层收为单列下钻 + 面包屑 + 返回；`drill=0` 时返回按钮隐藏，非末级点击先下钻、末级点击才确认。
- **披露语义与键盘**：普通 `<ul>` + `<button>`、`aria-expanded` / `aria-current`，不用 ARIA `menu` 角色；Enter/Space 打开后焦点接管到首列首项，方向键移动、`Esc` 关闭并归位到触发器。
- **皮肤归属**：`appearance/look.css` 由平台样式栈以 `/assets/cascade-dropdown.css` 统一登记，宿主只消费，不在应用内联样式里覆盖 `.kw-cdrop__*` 选择器。
- **可退出**：删除本包、样式路由 `/assets/cascade-dropdown.css` 与平台桶引用后即可退出；`cascade-nav` 与 `trigger-contract` 仍可独立服务其他呈现绑定。
