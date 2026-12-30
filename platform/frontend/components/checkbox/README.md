# checkbox

> 消费侧桶 `frontend` · 种类 `components` · 版本 `0.2.0` · 来源 `platform/frontend/components/checkbox`

## 职责

勾选框：用原生 `input[type=checkbox]` 承担勾选状态、Space 切换与表单提交，可见勾选框与标签由组件结构与皮肤绘制；零运行时。

## 契约面

- 公开入口 `index.ts`：跨包只从这里 import 本包能力与类型，不直接引用 `src/` 内部文件。

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源码为 `src/*.ts`（零第三方依赖、零平台引用）。

- `Checkbox(props, content?): VNode`（`content` 支持徽标等富文本标签）
- `createReactCheckboxBinding(ReactApi)` / `toReactCheckboxNode(React, node)`：React 19 官方薄绑定（宿主注入 API，资产内零 React 静态 import）
- `renderToHtml(node, options): string`
- `h / cls / fragment / text / escapeHtml / assertProps`

## 退出方式

项目侧删除 `assets/checkbox/` 即完成退出；升级走显式同步（`copy-asset --diff` 审查后 `--upgrade --apply`），不静默覆盖本地修改。

## 外观皮肤

`appearance/look.css` + `appearance/appearance.json`：默认皮肤只消费驾驶舱语义令牌与组件绑定变量；宿主须先加载 `cockpit-tokens` 与 `base.css`。`indeterminate` 半选态由宿主脚本置位原生属性，组件不提供 props 入口。
