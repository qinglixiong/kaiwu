# 构建与生成物分区（generated/）

`generated/` 是项目构建与生成物分区（准入定义 D9）：编译产物与视觉基线归此，一律由生成器重建、不手改。本项目当前构建入口为 `node build.mjs`（产出 `frontend/dist/`、`backend/dist/`），视觉基线随 `assets/design-tokens/` 令牌源重生成；迁移期既有产物路径保持兼容，不改动现有启动与测试。

`.gitignore` 忽略 `generated/*` 内容，仅保留本说明文件入库；干净检出后执行构建即可重建全部生成物。
