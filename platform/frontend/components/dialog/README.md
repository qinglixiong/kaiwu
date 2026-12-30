# dialog

> 消费侧桶 `frontend` · 种类 `components` · 版本 `0.5.0` · 来源 `platform/frontend/components/dialog`

## 职责

Dialog 标准声明式模态对话框能力：role=dialog + aria-modal + aria-labelledby、打开/关闭生命周期、Escape 与遮罩点击、焦点进入/归还指令（零 DOM）。

## 契约面

- 公开入口 `index.ts`：跨包只从这里 import 本包能力与类型，不直接引用 `src/` 内部文件。

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源码为 `src/*.ts`（零第三方依赖、零平台引用）。

- `Dialog(props, content?): VNode`
- `renderToHtml(node, options): string`
- `createDialogBehavior(props, options): Behavior（可选轻量适配器）`
- `h / cls / fragment / text / escapeHtml / assertProps`

## 退出方式

项目侧删除 `assets/dialog/` 即完成退出；升级走显式同步（`copy-asset --diff` 审查后 `--upgrade --apply`），不静默覆盖本地修改。

## 来源竖切

- archive/legacy-platform/app-shell/A01_view/src/dialog.mjs
- archive/legacy-platform/app-shell/A01_view/src/standard-props.mjs
- archive/legacy-platform/app-shell/A01_view/src/headless/vnode.mjs
- archive/legacy-platform/app-shell/A01_view/src/headless/serialize.mjs
- archive/legacy-platform/design-system/A02_interaction/src/dialog.mjs

## 外观皮肤

`appearance/look.css` + `appearance/appearance.json`：默认皮肤只消费驾驶舱语义令牌与组件绑定变量；宿主须先加载 `cockpit-tokens` 与 `base.css`。
