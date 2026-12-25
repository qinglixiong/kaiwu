# standalone 旧生成目录兼容占位

本项目当前构建输出实际位于 `frontend/dist/` 与 `backend/dist/`，由 `node build.mjs` 重建。`generated/` 仅因旧 `project-gate` 0.1.2 固定目录规则而保留的兼容占位；它不是当前目标架构要求，也不是构建输出的唯一位置。

待 ADR-0075 对应的准入检查器、复制资产和模板迁移完成后，应移除此占位及相关忽略规则。不要把它复制为新产品的必需目录。
