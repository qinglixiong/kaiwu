# standard-theme

> 消费侧桶 `frontend` · 种类 `themes` · 版本 `0.1.0` · 来源 `platform/frontend/themes/standard-theme`

## 职责

标准 SaaS 语义令牌填值主题（light/dark 双模式）：控件 24/32/40、标签 14、亮蓝 #175fd3、面板圆角 8。
只提供语义令牌填值文件与纯合并求值，不改布局与组件契约；换主题=纯外观切换。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `selectModeFiles(theme, mode): string[]`
- `mergeModeTokens(theme, mode, load): TokenFile`
- `data/theme.json + data/{palette,light,dark}/*.json`
- `appearance/theme.schema.json`

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- archive/legacy-platform/design-system/A10_design_system/themes/standard/theme.json
- archive/legacy-platform/design-system/A10_design_system/themes/standard/palette.json
- archive/legacy-platform/design-system/A10_design_system/themes/standard/light/*
- archive/legacy-platform/design-system/A10_design_system/themes/standard/dark/color.json
- archive/legacy-platform/design-system/A10_design_system/themes/theme.schema.json
