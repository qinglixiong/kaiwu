# 验收台 · 独立静态布局版

旧 `projects/console/` 是派生站点（导航片由生成器构建到 `out/`）。按新口径迁为纯静态布局项目：自带 `frontend/` 页面与 `server.mjs` 静态服务，不依赖派生站点生成器，保留目录树（仅元数据）与文档树（拥有 Markdown 正文）展示能力。

## 独立运行

```bash
cd projects/console
node build.mjs && node server.mjs   # http://127.0.0.1:5204/
node check.mjs && node --test tests/*.test.mjs
```

## 核心业务保留

| 旧资产 | 本迁移项目 | 保留行为 |
|---|---|---|
| `modules/derived/*/module.json`（6 个导航切片） | `contracts/constants.json` 的 SLICES + `frontend/index.html`/`app.ts` | 六个静态布局切片：验收与交付、契约与依赖、设计系统、组件展台、文档树、目录树 |
| 派生产物 `out/index.html` 的 `directory` 片 | `backend/seed-data.ts` 的 `DIRECTORY` + `frontend/render.ts` | 目录树 `metadataOnly`：仅路径/类型/文件数/行数，不内嵌正文 |
| 派生产物 `out/index.html` 的 `docs` 片 | `backend/seed-data.ts` 的 `DOCUMENTS` + `backend/http.ts` | 8 篇真实治理文档正文（含目标态规划、准入定义等），Markdown 渲染与按篇阅读 |
| `server.mjs`（静态产物服务） | `server.mjs`、`backend/http.ts`、`backend/store.ts` | 自带静态服务、`/api/health`、`/api/tree`、`/api/docs`、`/api/notes` 与本地笔记持久化 |

`assets/design-tokens/` 附 `.provenance.json`；全目录对平台系统门面、根装配配置、根启动入口与平台锁文件零命中。
