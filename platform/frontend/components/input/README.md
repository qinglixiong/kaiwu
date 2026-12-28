# input

> 消费侧桶 `frontend` · 种类 `components` · 版本 `0.1.0` · 来源 `platform/frontend/components/input`

## 职责

Input 标准声明式输入能力：受控/非受控值、必填与格式校验、Enter/blur 提交、hint/error/aria-describedby 无障碍语义。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源码为 `src/*.ts`（零第三方依赖、零平台引用）。

- `Input(props, content?): VNode`
- `renderToHtml(node, options): string`
- `createInputBehavior(props, options): Behavior（可选轻量适配器）`
- `h / cls / fragment / text / escapeHtml / assertProps`

## 退出方式

项目侧删除 `assets/input/` 即完成退出；升级走显式同步（`copy-asset --diff` 审查后 `--upgrade --apply`），不静默覆盖本地修改。

## 来源竖切

- archive/legacy-platform/app-shell/A01_view/src/input.mjs
- archive/legacy-platform/app-shell/A01_view/src/standard-props.mjs
- archive/legacy-platform/app-shell/A01_view/src/headless/vnode.mjs
- archive/legacy-platform/app-shell/A01_view/src/headless/serialize.mjs
- archive/legacy-platform/design-system/A02_interaction/src/input.mjs

## 外观皮肤

`appearance/look.css` + `appearance/appearance.json`：默认皮肤只消费驾驶舱语义令牌与组件绑定变量；宿主须先加载 `cockpit-tokens` 与 `base.css`。
