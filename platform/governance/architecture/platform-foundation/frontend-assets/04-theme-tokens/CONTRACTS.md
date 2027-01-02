# 契约入口与字段

> 实现现状与漂移记录归 [IMPLEMENTATION.md](IMPLEMENTATION.md)；本文件只列契约面、关键字段与消费方。

## cockpit-tokens

- 资产目录：[`platform/frontend/tokens/cockpit-tokens/`](../../../../../frontend/tokens/cockpit-tokens/)；对外类型面 `contract.d.ts`，实现面 `src/index.ts`。
- 导出：`TOKEN_PREFIX`（`--kw`）、`TOKEN_LAYERS`（`primitives / semantic / components`）、`COCKPIT_TOKEN_FILES`（按装配顺序的令牌 CSS 清单）、`tokenCssFiles()`、`isTokenVariable(name)`。
- 装配面：`manifest.json` 的 `appearance.stylesheets` 登记四个 CSS 文件与 order；`COCKPIT_TOKEN_FILES` 是测试取定义源清单的唯一入口。
- 几何契约：`geometry/app-shell/contract.json`，schema `kaiwu.shell-geometry/1`；生成器 `platform/tools/build-shell-tokens.ts`；产物 `appearance/shell-geometry.generated.css`。

### 消费方

- 外壳 `shell.css`、组件 `look.css` 与 profile / density CSS 消费语义令牌与几何令牌。
- `platform/tools/tests/frontend-token-coverage.test.ts` 从 `COCKPIT_TOKEN_FILES` 取定义源做引用完整性比对。
- `platform/tools/tests/token-architecture.test.ts` 校验几何只由契约生成、装配顺序固定、公共面无数值副本。

## cockpit-theme

- 资产目录：[`platform/frontend/themes/cockpit-theme/`](../../../../../frontend/themes/cockpit-theme/)；类型面 `contract.d.ts`，实现面 `src/index.ts`。
- 导出：`COCKPIT_THEME_MODES`（`cockpit / cockpit-dark`）、`THEME_ATTRIBUTE`（`data-theme`）、`themeAttributeFor(mode)`、`isCockpitThemeMode(value)`。
- 覆写范围契约面：`manifest.json` 的 `tokenOverrides.light` / `tokenOverrides.dark`，列明允许覆写的语义令牌；清单与 `appearance/theme.css` 实际声明逐项一致，由 `token-architecture.test.ts` 比对。
- 消费方：showcase 投影 `loadThemes()` 扫描 `platform/frontend/themes/` 目录；预览客户端 `themeAttributeOf()` 派生根节点 `data-theme`。

## 缺口（契约层如实登记）

- `platform/public/contracts/` 内没有 theme 契约包：合法皮肤 id、明暗模式集合、可覆写令牌白名单均无契约定义；主题目前是令牌资产之上的目录资产。
- `template-instance` 契约的 `theme` 字段是自由 `string`，未枚举合法皮肤 id；`themeMode` 只封闭明暗两值。
- `indigo-theme`、`paper-theme` 无 `contract.d.ts` / `src/` / `tests/` / `version.json`，未进[资产版本清单](../../../../standards/资产版本清单.json)；其 `tokenOverrides` 清单与 CSS 一致性无机器检查覆盖。
- 无 Theme Matrix 契约字段：主题 × 外壳/profile 的可用性与兼容性没有声明式表达，预检诊断码也不含主题相关项。
