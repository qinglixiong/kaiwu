# design-tokens

> 消费侧桶 `frontend` · 种类 `tokens` · 版本 `0.1.0` · 来源 `platform/frontend/tokens/design-tokens`

## 职责

DTCG 三层设计令牌（L1 基础刻度 primitives → L2 语义角色 semantic → L3 组件令牌写包内），只暴露声明与纯解析函数。
颜色三层、间距排版两层；页面与组件只可用语义角色，基础刻度只被引用。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `flattenDTCG(node): TokenMap`
- `resolveReferences(flat): { resolved, unresolved }`
- `toCssVariables(tokens): string`
- `data/primitives.json + data/semantic/*.json + appearance/tokens.css`

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- archive/legacy-platform/design-system/A10_design_system/tokens/primitives.json
- archive/legacy-platform/design-system/A10_design_system/tokens/semantic/*.json
- archive/legacy-platform/design-system/A10_design_system/tokens/contrast.json
- archive/legacy-platform/design-system/A10_design_system/tokens/generated/tokens.css
