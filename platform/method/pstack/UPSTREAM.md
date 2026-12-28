# 上游来源与升级

本目录是 **第三方原样资产**，不做翻译、不做改写、不做裁剪。目的是让上游更新可以整目录对齐，而不是维护一份会漂移的复刻版。

| 项 | 值 |
|---|---|
| 上游仓库 | `https://github.com/cursor/plugins` |
| 上游路径 | `pstack/` |
| 作者 | Lauren Tan（@poteto） |
| 版本 | `0.15.51` |
| 上游提交 | `5c659ccae591a23dd459999925ac3d5c4fe89ef5` |
| 上游提交时间 | 2026-12-28T20:16:26+05:30 |
| 引入时间 | 2026-12-29 |
| 许可 | MIT（见 `LICENSE`，版权归 Lauren Tan） |

## 构成

- `skills/` — 60 个技能目录：24 条 `principle-*` 工程原则、36 个功能技能（含唯一入口 `poteto-mode`，其 `playbooks/` 下是 22 本操作剧本）
- `agents/` — 2 个子代理定义：`poteto-agent`、`comment-sicko`
- `docs/guide/` — 官方上手指南，共 10 章
- `automations/benny/` — 休眠的自动化包，Cursor 专有
- `assets/` — 入口技能的插图与图标

## 定位

- 属于方法层资产，**不参与任何产品运行时**，不打进发布包，不被 `platform/` 之外的代码 import。
- 是第三方原样资产，不适用本仓库「第一方手写源码统一 TypeScript + ESM」的语言规则。
- 与上游保持字节一致；本仓库的任何适配都写在 `../kaiwu-mode/` 与 `../ADAPTER.md`，**不修改本目录内的任何文件**。

## 升级步骤

```bash
cd /tmp && rm -rf pstack-upgrade
git clone --depth 1 --filter=blob:none --sparse https://github.com/cursor/plugins.git pstack-upgrade
cd pstack-upgrade && git sparse-checkout set pstack
git rev-parse HEAD && cat pstack/plugin.json
# 比对后再覆盖，并同步更新本文件的三行元信息
diff -rq pstack /Users/mac/Desktop/kaiwu/platform/method/pstack | head -40
```

升级后必须同步：本文件的「版本 / 上游提交 / 上游提交时间」，以及 `../ADAPTER.md` 里受影响的映射项。
