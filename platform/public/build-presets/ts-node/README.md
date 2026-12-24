# ts-node

> 消费侧桶 `public` · 种类 `build-presets` · 版本 `0.1.0` · 来源 `platform/public/build-presets/ts-node`

## 职责

Node 24 原生 stripTypeScriptTypes 零依赖构建预设：把 .ts 源码剥离类型为 .mjs，并重写相对 .ts 导入说明符。
纯函数编译入口，不做文件 IO、不读平台装配配置；项目自带构建脚本调用即可脱离平台独立运行。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `compileSources(sources, options): CompiledFile[]`
- `rewriteSpecifiers(code, baseDir): string`

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- examples/migrated-storefront/build.mjs
