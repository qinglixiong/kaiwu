# host-capability

> Consumer: public · Kind: contracts · Version: 0.1.0

A2a 的公开契约包：定义宿主能力登记表（四份登记）、Host Capability Profile 结构、RFC 8785 摘要，以及把运行时资源需求与宿主能力做兼容判定的算法。设计依据是已合并的 A1 专项文档 §4.3、§5.1–§5.7 与 ADR-0078。

本包只做契约、登记数据、校验与判定，不探测任何真实宿主、不实现部署适配器、不修改 Generator / Template / CLI / cockpit。

## 登记文件

- `capability-keys.json`（`kaiwu.capability-keys/1`）：10 个首版资源能力键。
- `registries/feature-keys.json`（`kaiwu.feature-keys/1`）：`websocket`、`cron-trigger`。
- `registries/protocol-registry.json`（`kaiwu.protocol-registry/1`）：`http`（`major-minor` 版本方案）。
- `registries/security-constraint-registry.json`（`kaiwu.security-constraint-registry/1`）：`tls-min`、`hsts`。

首版能力键里不存在 `compute.replicas` / `instances.maxReplicas`；副本数只有两个来源：宿主上限 `compute.maxReplicas`（`providedOnly: true`，不接受需求方声明）与需求方 `sizing.replicas`。`compute.maxConcurrency` 与 `network.outboundConcurrency` 进入汇总时会给报告加入 `exclusive-host-quota` 假设：同一时刻只能有一个执行主体独占使用宿主配额。

## Schema

- `schemas/common.schema.json`：公共定义（`sha256Digest`、`profileId`、`semver`、`adapterRef`、`basis` 等）。
- `schemas/host-capability.schema.json`（`kaiwu.host-capability/1`）：Host Capability Profile，`profileDigest` 必填，`measuredAt` 允许为 `null`（表示宿主未测量）。
- `schemas/capability-keys.schema.json`：能力键目录。
- `schemas/feature-keys.schema.json`、`schemas/protocol-registry.schema.json`、`schemas/security-constraint-registry.schema.json`：另外三份登记。
- `schemas/versions.json`：登记五份业务 Schema 的 `current / deprecated / removed` 状态。

宿主能力条目使用 `state` 与 `basis` 两个字段：

| `state` | 含义 | 判定行为 |
| --- | --- | --- |
| `supported` | 宿主声明支持 | 比对 `value`；证据依据不可信时返回 `unknown` |
| `unsupported` | 宿主明确不支持 | `violated` |
| `not-applicable` | 该宿主上不适用 | `violated`（`CAPABILITY_NOT_APPLICABLE`） |
| `undeclared` | 宿主显式声明未提供 | `unknown`（`CAPABILITY_UNDECLARED`） |
| `unmeasured` / `unmeasurable` | 宿主未测量 / 无法测量 | 不视为满足，返回 `unknown` |

`basis` 允许 `measured`、`attested`、`documented`、`estimated`、`unmeasured`。`state` 与 `basis` 互不替代：`state` 是宿主能力的状态，`basis` 是该声明所依据的证据来源。两者只有两条机械禁令，由 `schemas/host-capability.schema.json` 的 `unmeasuredBasisRule`（`basis: unmeasured` 只能配 `state: unmeasured`）与 `measuredBasisRule`（`state: unmeasured` 不能配 `basis: measured`）强制，违反任一条都是结构非法（`INVALID_HOST_CAPABILITY_SCHEMA`），不会进入兼容判定：

| `state` | `basis` | 结构 | 兼容结论 |
| --- | --- | --- | --- |
| `supported` | `measured` | 允许 | 按实际测量值比较 |
| `supported` | `attested` | 允许 | 按可信凭据比较 |
| `supported` | `unmeasured` | 拒绝 | 不进入判定 |
| `unmeasured` | `measured` | 拒绝 | 不进入判定 |
| `unmeasured` | `attested` | 允许 | `unknown`（第三方证明不等于开物已实测） |
| `unmeasured` | `unmeasured` | 允许 | `unknown` |

`documented` 与 `estimated` 仍按原有规则处理，`state: unmeasured` 与它们的组合不在本表增补范围内。只有 `measured` 与 `attested` 默认被算法接受，且能力条目必须带 `value`；`documented` 与 `estimated` 默认返回 `BASIS_UNACCEPTED`，除非能力键目录把该键的 `acceptUnverifiedBasis` 显式设为 `true`，此时按 `satisfied` 处理并记录 `UNVERIFIED_BASIS_ACCEPTED` 警告（首版全部键为 `false`）。

## 摘要规则

- `computeProfileDigest(value)` 先剥离对象顶层的 `profileDigest` 字段，再对剩余对象做 RFC 8785（子集）规范化 JSON 与 SHA-256，返回 `sha256:<64 hex>`。
- `verifyHostCapabilityProfileDigest(value)` 重算并比对；`computeCompatibility` 默认不强制验证摘要，传 `{ verifyProfileDigest: true }` 时不一致返回 `PROFILE_DIGEST_MISMATCH`。
- 业务对象摘要（剥离自身摘要字段）、事件摘要（覆盖完整事件对象）与 `stepPlanDigest`（只对 `steps` 计算）是三条规则；本包只实现第一条。

规范化实现（`src/canonical.ts`）覆盖 RFC 8785 对对象键按 UTF-16 排序、无多余空白、`-0` 归一为 `0`、拒绝 `NaN` / `Infinity` / `undefined`、字符串转义与数字格式化的约定；不支持 `BigInt` 与自定义对象。

## API（`src/index.ts`）

- 校验：`validateHostCapabilityProfile`、`validateCapabilityKeysCatalog`、`validateFeatureKeysRegistry`、`validateProtocolRegistry`、`validateSecurityConstraintRegistry`，返回 `Result<T>` 或带诊断的失败；重复键/标识符等语义错误在此层拒绝。
- 解析：`parseHostCapabilityProfile` 等 5 个 `parse*` 函数，JSON 语法错误返回 `INVALID_*_JSON`。
- 登记表：`createHostCapabilityRegistry({ capabilityKeys, featureKeys, protocols, securityConstraints })`；`bundledHostCapabilityRegistry()` 返回随包内置且已校验的登记表，含 `keyByKey`、`featureById`、`protocolByName`、`constraintByName` 索引。
- 兼容判定：`computeCompatibility(request, profile, registry, options?)`。`request` 包含 `runtimeDefinition`（`components`、`entryPoints`、`calls`、`sharedPools`）、可选 `hostRequirements`、`sizing`、`artifacts`。返回 `Result<CompatibilityReport>`；`ok: false` 表示输入不合法或请求引用了未登记的能力，不是“不兼容”结论。

### 汇总规则

- 每个 `entryPoint` 单独形成 `invocation:<entryId>` 域；同步调用边展开调用树（并行组按并行规则），异步边不进父调用树，被调组件作为自己的入口评估。
- 计量按能力键的 `metrics`：`additive-time` / `scalar` 累加（含并行 `maxCalls` 乘数）；`elapsed-time` 串行求和、并行组取最大值；`space` 串行取最大值、并行组求和。同一并行组同时出现 `space` 与 `elapsed-time` 时分别按上述规则处理。
- `instance` 域按 `subject` 分组合并；`per-instance` 需求乘 `sizing.replicas`；`deployment` 域同理；`pool` 域按 `sharedPools` 中声明的池聚合，`hostBounded: false` 的池不加宿主约束并记 `POOL_NOT_HOST_BOUNDED` 警告。
- `sizing.replicas` 与宿主 `compute.maxReplicas` 比较，超限为 `REPLICAS_EXCEEDED`；产物大小与 `artifact.maxBytes` 比较，结果域为 `artifact:<artifactId>`。
- `securityRequirements` 是硬约束：不满足为 `violated / SECURITY_CONSTRAINT_UNMET`，证据不足为 `unknown`；`securityAdvisories` 只产生 `advisories[]`，不进入 `results`、不影响 `outcome`。
- 同一 `constraint` 重复出现时合并为最严格条件，结论与输入顺序无关：`atLeast` 取更强值（semver 更高、`enum` 强度排名更高、`boolean` 取 `true`、`string` 字典序更大）；`equals` / `inSet` 要求精确单值，两个不同值无法同时成立，连同无法排序的值一律按 `RES_CONFLICTING_SECURITY_REQUIREMENT` 作为无效输入拒绝，不会保留先出现的那个值。
- 调用边的 `maxCalls` 必须是大于等于 1 的整数（有限、非小数），否则按 `RES_INVALID_MAX_CALLS` 拒绝；省略时按 1 次调用计。
- `feature` / `protocol` 按登记表解析：未登记在请求校验阶段拒绝，版本不足为 `PROTOCOL_VERSION_TOO_LOW`，缺失为 `FEATURE_MISSING`。
- 需求级 `optional` 不改变 `outcome`，未满足时记录 `OPTIONAL_REQUIREMENT_UNMET` 警告。
- 汇总：必需项出现 `violated` 即 `incompatible`；否则出现 `unknown` 即 `unknown`；否则 `compatible`。

### 诊断码

输入与请求校验：`INVALID_*_SCHEMA`、`INVALID_*_JSON`、`DUPLICATE_PROVIDE_KEY`、`DUPLICATE_CAPABILITY_KEY`、`DUPLICATE_FEATURE_ID`、`DUPLICATE_PROTOCOL_ID`、`DUPLICATE_SECURITY_CONSTRAINT`、`RES_UNKNOWN_KEY`、`RES_UNKNOWN_FEATURE`、`RES_UNKNOWN_PROTOCOL`、`RES_UNKNOWN_SECURITY_CONSTRAINT`、`RES_UNIT_MISMATCH`、`RES_MODE_NOT_ALLOWED`、`RES_SUBJECT_NOT_ALLOWED`、`RES_DUPLICATE_DEMAND`、`RES_NEGATIVE_AMOUNT`、`RES_INVALID_MAX_CALLS`、`RES_CONFLICTING_SECURITY_REQUIREMENT`、`RES_POOL_UNDECLARED`、`RES_POOL_KEY_MISMATCH`、`RES_POOL_EMPTY`、`RES_CALL_GRAPH_CYCLE`、`RES_ORPHAN_COMPONENT`、`RES_NON_AGGREGATABLE_PARALLEL`。

结果 `reasonCode`：`CAPABILITY_UNDECLARED`、`CAPABILITY_UNMEASURED`、`CAPABILITY_UNSUPPORTED`、`BASIS_UNACCEPTED`、`DEMAND_EXCEEDS_PROVIDED`、`REPLICAS_EXCEEDED`、`FEATURE_MISSING`、`PROTOCOL_VERSION_TOO_LOW`、`SECURITY_CONSTRAINT_UNMET`、`PROFILE_DIGEST_MISMATCH`。警告：`UNVERIFIED_BASIS_ACCEPTED`、`OPTIONAL_REQUIREMENT_UNMET`、`POOL_NOT_HOST_BOUNDED`。

## 测试与样例

- 测试：`node --test platform/public/contracts/host-capability/tests/*.test.ts`，覆盖 A1 §12 的 TC-R16 至 TC-R35 以及 Schema、摘要、登记表、可选需求、Feature/Protocol/Security、`acceptUnverifiedBasis` 等边界。`tests/compat-guards.test.ts` 专门覆盖判定边界：`maxCalls` 非法值拒绝（负值、零、小数、非有限）、重复硬性安全要求按最严格值合并且顺序无关、`equals` 冲突拒绝、`state` × `basis` 两条禁令在四类条目上的拒绝与放行，以及 `unmeasured + attested` 仍判 `unknown`。
- 有效样例：`fixtures/valid/host-capability-cloudflare.json`、`fixtures/valid/host-capability-measured.json`。
- 无效样例：`fixtures/invalid/host-capability-documented-without-flag.json`、`fixtures/invalid/host-capability-bad-state.json`、`fixtures/invalid/capability-keys-provided-only-with-subjects.json`。

## 范围边界

本包不包含 A2b 的 Release / Manifest / Record / Authorization，不包含部署适配器实现，也不新增首版能力键或登记项。扩展能力键、Feature、Protocol 或 Security 约束属于后续批次，需要独立验收。