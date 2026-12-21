# foundation/kernel/design/ — 地基设计资产

> 这里只放地基资产：令牌、主题、原语、组件、外壳与护照。业务模块声明在 `projects/cockpit/`、页面视图在 `foundation/frontends/<框架>/modules/`，永远不进 kernel/design/。

## 8 类货架

| 类型 | 目录 | 选中方式 |
|---|---|---|
| 令牌 | `tokens/<name>/`（tokens/base/texture） | `shell.config.ts` 的 `design.tokens` |
| 主题 | `themes/<name>/theme.css` | `design.theme` |
| 原语 | `primitives/<name>/`（spec + row/button/surface css；浮层动效投影归各框架绑定层） | `design.uiSpecs.primitives` |
| 组件 | `components/<组件>/<方案>/`（contract/look/spec） | `design.uiSpecs.<组件>` |
| 外壳 | `shell/<name>/`（spec + shell.css） | `design.uiSpecs.shell` |
| 护照 | `passports/<type>-<id>.passport.json` | — |
| 目录投影 | `catalog.json`（生成，勿手改） | 资产库只读 |

配方（`foundation/frontends/web/react/ui/recipes`）、页面模板（`foundation/frontends/web/react/ui/page-templates`）、布局（`foundation/frontends/web/react/shell/layouts`）是另外三类地基资产，源不在 kernel/design/，但同样进 catalog。

## 规则

- 方案名是长相身份（classic/pill/console），禁止 v1/v2 序号；版本只写进 contract.json。
- 图纸（contract）只放尺寸/结构，值引用 `--hs-*`；长相写 `look.css`；spec.ts 由 `foundation/tools/build-specs.mjs` 生成。
- 增加 = 新增目录 + 护照 + 重新生成；淘汰直接删，历史由 Git 跟踪。
- 令牌宪法见 [TOKENS.md](./TOKENS.md)；设计 taste 见 [taste.md](./taste.md)。
- `theme.ts` 在 `foundation/frontends/web/react/ui/theme.ts`（摸 DOM/存储，是运行时）；kernel/design/ 保持零框架、零 IO、零 DOM。

## 验收

```bash
node foundation/tools/build-assets.mjs
node foundation/tools/accept.mjs
```

`modules` 检查守护照结构，`generated` 检查守 catalog 等生成投影新鲜，`architecture` 检查守选中项存在；新增流程见 `foundation/文档/操作指南/新增地基资产.md`。