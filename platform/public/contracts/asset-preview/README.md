# asset-preview

## 职责

`kaiwu.asset-preview/1` 资产预览契约：定义资产包提供的 stories/fixtures 描述（含多端维度）与通用预览路由拼装；统一应用据此自动渲染资产体验中心与应用内工作台，不按资产维护静态 HTML。

## 公开面

- `contract.d.ts`：`AssetPreviewCatalog` / `AssetPreviewStory` / `AssetPreviewEnd` / `AssetPreviewKind` / `AssetPreviewTheme` / 校验结果与 URL 函数声明。
- `src/index.ts`：`validateAssetPreviewCatalog(value)`、`assetPreviewUrl(asset, storyId?, { theme?, end? })`；runtime-neutral，无 Node/DOM 依赖。
- `schemas/asset-preview.schema.json`：与类型一致的 JSON Schema。

## 固定模式

1. 资产包在 `stories/*.json` 提供 `kaiwu.asset-preview/1` 描述（资产、类型、六层分类 `category`、版本、端与视口、故事列表、主题、可选 props）。
2. 多端是预览维度：资产在 `catalog.ends` 声明支持的端与视口（`desktop` / `tablet` / `mobile`），故事默认覆盖全部端，可用 `story.ends` 收窄，用 `defaultEnd` 指定单端默认；端专属差异用同一资产下的端专属故事声明，不复制整套资产。旧式 `story.viewport` 仅用于单端资产，与 `catalog.ends` 二选一。
3. 统一应用扫描资产 manifest 的 `preview.stories` 声明，校验后汇总进资产体验中心应用内工作台（左侧分类/故事树、中间多端画布、顶部端/主题/状态工具条）。
4. 通用预览宿主 `/assets/preview/:assetId?story=&theme=&end=` 通过平台侧渲染适配器调用资产公开渲染器，在隔离 iframe 中提供真实交互；独立整页只作内部调试入口，不作为用户主路径。
5. 静态 HTML 只在测试或离线按需生成，不作为资产入口或事实源。
