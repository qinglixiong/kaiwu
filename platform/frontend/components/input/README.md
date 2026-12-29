# input

> 消费侧桶 `frontend` · 种类 `components` · 版本 `0.5.0` · 来源 `platform/frontend/components/input`

## 职责

Input 标准声明式输入能力：受控/非受控值、必填与格式校验、Enter/blur 提交、hint/error/aria-describedby 无障碍语义。

## 契约面

- 公开入口 `index.ts`：跨包只从这里 import 本包能力与类型，不直接引用 `src/` 内部文件。

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源码为 `src/*.ts`（零第三方依赖、零平台引用）。

- `Input(props, content?): VNode`（`multiline: true` 输出多行文本域 `textarea`，共用标签 / 提示 / 校验 / 必填 / 禁用与只读语义）
- `renderToHtml(node, options): string`
- `createInputBehavior(props, options): Behavior（可选轻量适配器）`
- `createReactInputBinding(ReactApi)` / `toReactInputNode(React, node)`：React 19 官方薄绑定（宿主注入 API，资产内零 React 静态 import）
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
