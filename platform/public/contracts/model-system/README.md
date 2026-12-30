# model-system 公开契约

为 Kaiwu 模型体系与独立产品提供 runtime-neutral 的纯契约与纯函数解析（不依赖 `node:*`、React/Vue 或任何具体适配器）。

## 四个 Schema 身份

- `kaiwu.realizations/1`：放在**能力包自己目录**下的 `realizations.json` 侧车清单（如组件包、存储适配器、部署适配器）。能力包代码和它的多套实现声明住一起，删除该包目录即整体退出，模型核心不保存第二份实现副本。
  - `status` 只有 `available`（已实现可用）与 `reserved`（结构位已预留、实现未到）。
  - `implements` 用 `group/kind/name` 字符串指向 `platform/model` 的 PIM 规范节点（如 `runtime/DeploymentTargetSpec/node-http`），方向恒为实现 → 规范。
- `kaiwu.target-config/1`：产品级多套切换配置（`framework`、`renderMode`、`storage`、`deployTarget`、`host`、`client`、`shellAdapter`、`buildPreset`）。
- `kaiwu.product-model/1`：渐进式产品模型——每个产品都有基础交付结构、目标配置与验收目标；业务复杂时才增加 `domain.entities`（实体行 JSON Schema + 业务不变量）。`delivery.protectedPaths` 声明 AI/业务手写代码保护范围，配置切换生成器不得覆盖。
- `kaiwu.model-controlled/1`：受控骨架清单（`model-controlled-manifest.schema.json`），记录当前 `targetConfig` 与受控文件路径（必须位于 `.kaiwu/generated/` 下且无 `.`/`..`/空段/反斜杠、以 `.ts` 结尾）及 64 位小写 sha256；TS 类型 `ModelControlledManifestDocument` 由生成器派生，纯校验器 `validateModelControlledManifest` 与 Ajv 差分对齐（跨文件重复路径属语义查重，由纯校验器与 `parseControlledManifest` 拒绝）。

### 空白字符串约束

`realizations` / `target-config` / `product-model` 中非空字符串统一声明 `pattern: "\\S"`（禁止纯空格/纯换行冒充有效名称、summary 或标识），与纯校验器 `trim().length > 0` 语义一致。

## 解析纪律（单一事实源）

- JSON Schema 是唯一手写结构事实源；`types/schema-literals.generated.ts` 由 `platform/tools/generate-contract-types.ts` 派生，类型经 `types/index.ts` 薄导出，`contract.d.ts` 不重复手写字段。
- `buildRealizationCatalog` 只做确定性排序与同 `(slot, id)` 查重，重复即报错，不静默覆盖。
- `resolveTargetConfig` 选中 `reserved` 时返回 `REALIZATION_RESERVED` 失败结果，**绝不降级到 available**；未注册返回 `REALIZATION_UNKNOWN`。
- 跨维度组合约束（如 `app-shapes` 组合表）由调用方通过 `options.checkCombination` 注入，契约包保持 runtime-neutral、不反向 import `platform/app`。

## 验证

```bash
npm run contracts:check
npm run test:one platform/public/contracts/model-system/tests/model-system.test.ts
```
