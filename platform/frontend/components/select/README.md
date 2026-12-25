# select

> 消费侧桶 `frontend` · 种类 `components` · 版本 `0.1.0` · 来源 `platform/frontend/components/select`

## 职责

Select 标准声明式下拉能力：WAI-ARIA APG Combobox 结构（role=combobox/listbox/option）、展开/方向键/Escape/选择、禁用选项跳过与无障碍属性。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源码为 `src/*.ts`（零第三方依赖、零平台引用）。

- `Select(props, content?): VNode`
- `renderToHtml(node, options): string`
- `createSelectBehavior(props): Behavior（可选轻量适配器）`
- `h / cls / fragment / text / escapeHtml / assertProps`

## 退出方式

项目侧删除 `assets/select/` 即完成退出；升级走显式同步（`copy-asset --diff` 审查后 `--upgrade --apply`），不静默覆盖本地修改。

## 来源竖切

- archive/legacy-platform/app-shell/A01_view/src/select.mjs
- archive/legacy-platform/app-shell/A01_view/src/standard-props.mjs
- archive/legacy-platform/app-shell/A01_view/src/headless/vnode.mjs
- archive/legacy-platform/app-shell/A01_view/src/headless/serialize.mjs
- archive/legacy-platform/design-system/A02_interaction/src/select.mjs
