# 归档 · layered-console 派生静态站（2026-12）

派生验收台（把整仓渲染成一个静态站）在 ADR-0066 里被裁决退役。这里保存退役那一刻的整站产物，内容未做任何修改：

- `site/` — 原 `projects/console/out`，24 个文件（入口 `index.html` + `chunks/*.js`）
- `MANIFEST.json` — 文件清单与 sha256、来源 commit、线上站点说明

查看：直接双击 `site/index.html`（纯静态，无需构建、无需服务）。
恢复与重新上线的步骤见 `platform/governance/J04_skills/流程/派生站点退役与恢复说明.md`。
