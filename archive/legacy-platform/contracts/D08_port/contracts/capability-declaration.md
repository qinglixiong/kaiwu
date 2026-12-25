# Capability Declaration 契约（D08 端口 · 实例级能力声明）

状态：改写（S66-CONTRACT；实例级口径，schema 版本 `d08/capability-declaration@2`，对齐 GV-1 矩阵 `kaiwu.deploy-matrix/2`）
一句话：外圈适配器实例对所实现 D08 端口的自描述——接哪个端口、什么角色/引擎、需要哪些宿主能力、能力标签、限制条款、契约测试落点与成熟度状态；不声明函数实现，不手写兼容性结论。

## 接口面
- `CapabilityDeclaration = { schema: 'd08/capability-declaration@2'; instances: AdapterInstance[] }`
- `AdapterInstance = { adapter: string; port: PortName; kind: InstanceKind; engine?: string; requires: RequirementMap; tags: string[]; limits?: Limits; contractTest?: ContractTestRef; status: DeclarationStatus }`
- 单实例声明：`instances` 数组只放一项；多实例组合口径见 `multi-source.md`（stores[] 带 name/kind/engine/routes）。
- `PortName = 'store' | 'auth' | 'mail' | 'objectStorage' | 'event'`（可按端口演进追加，新增先过契约准入）。
- `InstanceKind = 'primary' | 'cache' | 'search' | 'event' | 'object' | 'archive' | 'replica' | 'identity-provider' | 'notifier'`。
- `RequirementMap = Partial<Record<'persistentFs' | 'outboundHttp' | 'outboundTcp' | 'websocket' | 'cronTrigger' | 'npmDeps' | 'browser' | 'platformApi' | 'nodeSqlite', boolean>>`（值=是否必需；未列入视为不要求；能力键与载体 provides 维度同名同义）。
- `Limits`：限制条款，对象或字符串数组均可。
- `ContractTestRef = { path: string; suite?: string }`。
- `DeclarationStatus = 'verified' | 'planned' | 'unknown'`
  - `verified`：契约测试通过，且所需宿主能力已核实；
  - `planned`：已规划/在途，尚未通过契约测试；
  - `unknown`：宿主能力未核实；兼容性结论只能为 `unknown`，不得据此判 `compatible`。

## 字段条款
- `adapter`：实例键，能力内唯一，kebab-case（`^[a-z][a-z0-9-]*$`）；同一声明内 `adapter` 不得重复。
- `port`：实现的 D08 端口名。
- `kind`：实例角色（主库 / 缓存 / 搜索索引 / 事件流 / 对象存储 / 归档 / 复制 / 身份提供方 / 通知通道）。
- `engine`：引擎标识；缺省由 `adapter` 与 `port` 可推定。
- `requires`：实例对宿主能力的依赖声明；能力键与载体 provides 维度同名同义；布尔值，未列入=不要求。
- `tags`：能力/角色标签（`writable`、`transaction`、`versionedWrites`、`browser-local`、`local-password`、`session`、`outbox` 等）；组合规则按标签求值，见 `deployment.md` 第三段。
- `limits`：限制条款自由文本，陈述实例的边界与约束。
- `contractTest.path`：契约测试文件相对仓库根路径；`suite` 为套件标识（可选）。
- `status`：成熟度状态；`unknown` 仅用于宿主能力未核实，不用作"测试未跑"的兜底（测试未过记 `planned`）。

## 兼容性（规则计算，不在声明内手写）
- 判定规则见 `deployment.md` 第二段：`provides ⊇ requires` → `compatible | incompatible | unknown`。
- 跨端口组合规则见 `deployment.md` 第三段（COMBO-01 ~ COMBO-05），按选择集合 + 拓扑求值。
- 声明内不写兼容性结论、不写"适配某载体/拓扑"的绑定；配对由装配根按检查结果接线。

## 限制
- 声明不含函数/类实例；只供目录生成与契约核验读取。
- `requires` 能力键须与载体 provides 维度同名同义；新增能力维度先过契约准入。

## 不支持
- 不在声明内做运行时健康探测；不在声明内登记部署拓扑与载体选择（归项目驾驶舱 / 部署清单）。

## 实现
- Schema：`contracts/capability-declaration.schema.json`（JSON Schema 2020-12）。
- 校验器：门禁共享 schema-lite（`governance/J03_rules/门禁/lib/schema-lite.mjs`），I03 契约测试复用；本层单测见 `tests/`（层内自包含最小校验子集，不反向依赖 J03）。
- 落点：外圈适配器（E/F/G/H 侧）在自身目录导出声明；目录汇总由生成器完成，不做仅数据库登记的假上架。
