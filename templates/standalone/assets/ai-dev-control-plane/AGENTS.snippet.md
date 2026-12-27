## 控制面（任何任务的第一入口）

- 主题权威登记表：`authority-registry.json`（唯一机读源）；同一主题只有一份现行 accepted 文档，规则见 `assets/ai-dev-control-plane/README.md`。
- 开始任何任务前先运行：`node assets/ai-dev-control-plane/tools/control-plane.ts --task "<任务描述>"`，只读命中的权威文档；校验登记表：`node assets/ai-dev-control-plane/tools/control-plane.ts --check`。
- 新增长期设计文档或改变方向：改主题 owner 文档并在 `authority-registry.json` 更新登记，不新开并列的「总体架构」。
- 多文件/跨模块/契约级任务先按 `assets/ai-dev-control-plane/templates/任务卡.md` 写卡再实施；交付按 `assets/ai-dev-control-plane/templates/交付报告.md` 回报。