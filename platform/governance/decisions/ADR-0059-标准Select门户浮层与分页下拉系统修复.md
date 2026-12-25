# ADR-0059 标准 Select 门户浮层与分页下拉系统修复

- 状态：accepted
- 日期：2026-12-24
- 相关规则：R-07 / R-DS-26
- 关联：ADR-0057（标准行容器与表格固定格式）、ADR-0058（驾驶舱主题基线还原）
- deciders：用户（要求处理表格分页器每页条数下拉异常，并强调这是多方面、系统级别问题，应从根因修复而非局部补丁）＋治理 AI
- next_review_due：2027-06-24
- 相关文档：`archive/legacy-platform/design-system/A10_design_system/guidelines/行容器.md`、`platform/governance/standards/设计系统与组件标准.md` §十

## 考虑过的选项

- A（采纳）：标准 `Select` 打开时把 `.select__menu` 门户化到 `body`，用 `position: fixed` 按触发器定位、视口内翻转与限制高度，关闭时归位并清理门户；同时把 `.select` 宽度改为受容器约束（`min(320px, 100%)` + `max-inline-size: 100%`），补齐菜单滚动与选项排版。符合 WAI-ARIA APG Combobox、Radix Popper / Floating UI、Ant Design Select 的成熟做法，从组件层一次解决行容器/表格内的裁切与撑破问题。
- B（未采纳）：把 `.row__track` 或 `.table__pagination` 改成 `overflow-y: visible`。CSS 规范中一个轴为 `auto` 时另一轴的 `visible` 会计算为 `auto`，无法既保留横滚又放行纵向溢出；即使强行改，也会破坏行容器横滚边界并被弹窗/卡片祖先继续裁切。
- C（未采纳）：只在驾驶舱分页条把 `.select` 宽度改小。其他行内 Select（筛选器、单元格内角色选择、表格分页）仍会溢出，下拉仍会被裁切，属于局部补丁。
- D（未采纳）：只门户化菜单但不做视口碰撞与高度约束。菜单在窄屏或表格靠近视口底部时会超出屏幕，选项外观也仍不完整。


> **架构范围更新（2026-12-26，ADR-0071）**：Select portal 定位、滚动/焦点和分页下拉修复保留为共享 Select 组件的行为规范；仅在产品消费该共享组件时适用，不把 Select 的实现细节提升为所有产品的全局结构约束。

---

> **架构范围更新（2026-12-26，ADR-0071）**：Select 门户浮层、分页下拉和焦点/键盘行为仅约束共享 Select capability 及其真实消费者；其他产品可使用自身框架的原生控件，不要求全产品接入该组件。新实现遵循 TypeScript 与公开契约，不沿用旧层码物理路径。旧 A10 行容器/Select 文档仅为历史来源；当前实现和公共契约以 `platform/frontend/components/select/` 及相关能力包为准。旧 A10 行容器/Select 文档仅为历史来源；当前实现和公共契约以 `platform/frontend/components/select/` 及相关能力包为准。

## 背景

表格分页器的“每页条数”使用标准 `Select`，放在 `Row({ kind: 'actions', overflow: 'scroll' })` 的横滚轨道里，外层 `.app-table-page-size` 只有 112px。实际页面调查确认三层系统性问题叠加：

1. `A10 components/select/default/look.css` 把 `.select` 固定为 `inline-size: var(--size-panel-sm)`（320px），没有受父容器上限约束，在 112px 分页槽中溢出 208px；
2. `.select__menu` 用 `position: absolute` 渲染在 Select 内部，而 `.row__track` 与 `.table__pagination` 的 `overflow-y: hidden` 会直接裁掉向下展开的菜单；
3. Select 菜单本身缺少 `z-index`、最大高度、滚动与 `ul/li` 重置，选项也没有内边距、最小行高、省略与禁用态样式，即使菜单可见也是半成品外观。

分页业务逻辑（`hydrate.mjs` 的隐藏 input `change` 事件与驾驶舱 `hydrate.mjs` 的 `handleTableChange`）本身已闭环，异常集中在浮层承载、宽度约束与组件外观三层。

## 决策

1. **菜单门户化**：标准 `Select` 打开时把 `.select__menu` 移到 `body` 下的 `.select-portal` 容器，设置 `data-portal="true"` 并用 `position: fixed` 定位；关闭时移回原 Select（隐藏 input 之前）并移除空门户。
2. **视口内定位**：打开时以触发器 `getBoundingClientRect()` 为基准，菜单与触发器对齐且最小宽度等于触发器宽度；下方空间不足且上方更宽裕时向上翻转，并动态设置不超过 280px 的最大高度；页面缩放或外部容器滚动时关闭已打开菜单，菜单内部滚动不关闭。
3. **宽度受容器约束**：`.select` 默认 `inline-size: min(var(--size-panel-sm), 100%)`、`max-inline-size: 100%`、`min-inline-size: 0`；分页槽、筛选器、表单和行内单元格各自决定可用宽度，不再出现 320px 撑破容器；`.select__field` 占满 Select，`.select__value` 单行省略。
4. **补全下拉外观**：`.select__menu` 增加 `z-index: var(--z-dropdown)`、`max-block-size`（280px / 50dvh，带 vh 回退）、纵向滚动、`overscroll-behavior: contain` 与列表重置；`.select__option` 统一最小行高、内边距、悬停/焦点/选中/禁用样式；门户菜单自行声明 `--select-*` 令牌作用域，避免脱离 `.select` 后丢失外观。
5. **规则与门禁**：`guidelines/行容器.md` 增加 R-07（行内容器弹出菜单必须门户化，不得依赖祖先 overflow），`rules.json` 同步登记；Select 组件一致性测试新增样式与门户逻辑断言，防止回退为固定宽度或行内绝对定位。

## 后果

- 表格分页条、表格工具栏、筛选栏及表单中的标准 Select 共用同一套宽度与浮层行为，窄容器不再溢出，菜单不再被行容器/分页条裁切。
- 打开的下拉菜单在选值、关闭、外部点击、Escape 后恢复原 DOM 结构，Select 的表单提交与事件冒泡链保持不变。
- 行容器仍保持单行横滚与 `overflow-y: hidden`，不需要为了浮层放宽布局边界。
- 自绘的非标准浮层（如未走标准组件的历史菜单）仍不在标准 Select 的覆盖范围内，后续应接同一门户原语，不再各自用 absolute 叠放。
- 视觉回归基线、选型套指纹、平台锁与派生产物随本次组件源同步重建。