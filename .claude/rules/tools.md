---
paths:
  - "platform/tools/**"
  - "tooling/**"
---

# 工具与门禁规则

- 门禁必须可重复、结果确定；默认只读，写操作必须由显式 `--apply`/`--out` 参数触发。
- 新门禁必须来自真实事故或可判定不变量；不为"看起来完整"增加检查。每个门禁要有对应测试（`platform/tools/tests/` 或 `tooling/*/tests/`）。
- 不得为了让检查变绿而放宽断言、跳过步骤或把阻断降级为提示（会话身份校验的降级是经 ADR 记录的有意决策，属例外）。
- 密钥扫描、文档允许清单、契约漂移、能力资产准入与卸载验证是当前核心不变量，不要削弱。
- 工具本身遵守第一方 TypeScript + ESM；不新增手写 JS/MJS。CLI 输出保持可解析（JSON 模式不得混入日志）。
- 工具不把平台路径写死为产品运行时依赖；独立产品只消费随包能力资产。
- 改完运行：`npm run typecheck`、`node --test platform/tools/tests/*.test.ts`、`node platform/tools/check-all.ts --fast`。
