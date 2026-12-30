## 产品权威入口（按需使用）

- 主题权威登记表：`authority-registry.json`（唯一机读源）；同一主题只有一份现行 accepted 文档，规则见 `deps/tooling/ai-dev-control-plane/{{aiDevControlPlaneVersion}}/README.md`。
- 需要定位架构 owner 时运行（只读）：`node deps/tooling/ai-dev-control-plane/{{aiDevControlPlaneVersion}}/tools/control-plane.ts --task "<任务描述>"`；校验登记表：`node deps/tooling/ai-dev-control-plane/{{aiDevControlPlaneVersion}}/tools/control-plane.ts --check`。
- 方向变化：改主题 owner 文档并在 `authority-registry.json` 更新登记，不新开并列的「总体架构」；不新建任务卡或交付报告文件，过程由提交信息与 PR 描述承接。
