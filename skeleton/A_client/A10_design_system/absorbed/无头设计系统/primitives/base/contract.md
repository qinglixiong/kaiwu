# Primitives 契约 · base 原语

状态：冻结
一句话：行几何 / 按钮 / 面板三份原语 CSS——组件层与外壳的地基样式底座。

## 接口面
- 类名清单（唯一事实 `contract.json` spec.files）：
  - `row.css` → `hs-row`
  - `button.css` → `hs-btn`
  - `surface.css` → `hs-panel` / `hs-card` / `hs-hint` / `hs-alert`
- 状态类前缀：`is-`。

## 行为条款
- 只依赖 `--hs-*` 设计令牌，不写死颜色与像素值（R5：样式走设计令牌）。
- 纯 CSS、零 JS 行为——交互语义由组件层（Ark/Zag 状态机）承担。
- 生成物 `spec.ts` 由 contract.json 生成（build-specs.mjs），勿手改。

## 限制
- 类名即契约：改名 = 破坏所有使用方，必须走迁移工具并同步引用。

## 不支持
- 不提供布局系统（布局走 layouts 与 stack 组件）；不内嵌主题色值（主题在 themes 层换令牌）。

## 门禁
- `design`（令牌、CSS 值域、静态内联）+ `generated`（spec 投影同步）。
