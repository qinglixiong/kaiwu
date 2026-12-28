# asset-preview

## 职责

`kaiwu.asset-preview/1` 资产预览契约：定义资产包提供的 stories/fixtures 描述与通用预览路由拼装；统一应用据此自动渲染资产体验中心，不按资产维护静态 HTML。

## 公开面

- `contract.d.ts`：`AssetPreviewCatalog` / `AssetPreviewStory` / `AssetPreviewKind` / `AssetPreviewTheme` / 校验结果与 URL 函数声明。
- `src/index.ts`：`validateAssetPreviewCatalog(value)`、`assetPreviewUrl(asset, storyId?, { theme? })`；runtime-neutral，无 Node/DOM 依赖。
- `schemas/asset-preview.schema.json`：与类型一致的 JSON Schema。

## 固定模式

1. 资产包在 `stories/*.json` 提供 `kaiwu.asset-preview/1` 描述（资产、类型、版本、故事列表、视口、主题、可选 props）。
2. 统一应用扫描资产 manifest 的 `preview.stories` 声明，校验后汇总进资产体验中心画廊。
3. 通用预览宿主 `/assets/preview/:assetId?story=&theme=` 通过平台侧渲染适配器调用资产公开渲染器，在隔离 iframe/整页中提供真实交互。
4. 静态 HTML 只在测试或离线按需生成，不作为资产入口或事实源。