# switch

> 消费侧桶 `frontend` · 种类 `components` · 版本 `0.2.0` · 来源 `platform/frontend/components/switch`

## 职责

开关：原生 `input[type=checkbox][role=switch]` 承担开关状态、Space 切换与表单提交，轨道与滑块由组件结构与皮肤绘制；`checkedLabel` / `uncheckedLabel` 提供随状态切换的文案；零运行时。

## 契约面

- 公开入口 `index.ts`：跨包只从这里 import 本包能力与类型，不直接引用 `src/` 内部文件。

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源码为 `src/*.ts`（零第三方依赖、零平台引用）。

- `Switch(props, content?): VNode`
- `createReactSwitchBinding(ReactApi)` / `toReactSwitchNode(React, node)`：React 19 官方薄绑定（宿主注入 API，资产内零 React 静态 import）
- `renderToHtml(node, options): string`
- `h / cls / fragment / text / escapeHtml / assertProps`

## 退出方式

项目侧删除 `assets/switch/` 即完成退出；升级走显式同步（`copy-asset --diff` 审查后 `--upgrade --apply`），不静默覆盖本地修改。

## 外观皮肤

`appearance/look.css` + `appearance/appearance.json`：默认皮肤只消费驾驶舱语义令牌与组件绑定变量；宿主须先加载 `cockpit-tokens` 与 `base.css`。
