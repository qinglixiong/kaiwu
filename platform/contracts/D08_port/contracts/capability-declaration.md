# Capability Declaration 契约（D08 端口）

状态：新增（S65-CONTRACT；两轴口径：宿主能力 provides × 适配器 requires，兼容性由规则计算）
一句话：外圈适配器对所实现 D08 端口的自描述——接哪个端口、需要哪些宿主能力、限制条款、契约测试落点与成熟度状态；不声明函数实现。

## 接口面
- `CapabilityDeclaration = { schema: 'd08/capability-declaration@1'; adapter: string; port: string; requires: RequirementMap; limits: string[]; contractTest: ContractTestRef; status: DeclarationStatus }`
- `RequirementMap = Partial<Record<'persistentFs' | 'outboundHttp' | 'outboundTcp' | 'websocket' | 'cronTrigger' | 'npmDeps' | 'browser' | 'platformApi' | 'nodeSqlite', boolean>>`（值=是否必需；未列入视为不要求；能力键须在 GV-1 登记的 provides 键集内）
- `ContractTestRef = { path: string; suite?: string }`
- `DeclarationStatus = 'verified' | 'planned' | 'unknown'`
  - `verified`：契约测试通过，且所需宿主能力已核实；
  - `planned`：已规划/在途，尚未通过契约测试；
  - `unknown`：宿主能力未核实；兼容性结论只能为 `unknown`，不得据此判 `compatible`。

## 字段条款
- `adapter`：适配器键，能力内唯一，kebab-case（`^[a-z][a-z0-9-]*$`）。
- `port`：实现的 D08 端口名，与 `contracts/` 下端口契约文件名一致（如 `data-source` / `clock` / `auth` / `mail`）。
- `requires`：适配器对宿主能力的依赖声明；能力键与宿主 provides 维度同名同义，取值须在 GV-1 矩阵登记的 provides 键集内（`persistentFs` / `outboundHttp` / `outboundTcp` / `websocket` / `cronTrigger` / `npmDeps` / `browser` / `platformApi` / `nodeSqlite`）；布尔值，未列入=不要求。
- `limits`：限制条款自由文本，陈述适配器的边界与约束。
- `contractTest.path`：契约测试文件相对仓库根路径；`suite` 为套件标识（可选）。
- `status`：成熟度状态；`unknown` 仅用于宿主能力未核实，不用作"测试未跑"的兜底（测试未过记 `planned`）。

## 兼容性（规则计算，不在声明内手写）
- 判定规则见 `deployment.md` 第二段：`provides ⊇ requires` → `compatible | incompatible | unknown`。
- 声明内不写兼容性结论、不写"适配某形态"的绑定；形态配对由装配根按检查结果接线。

## 限制
- 声明不含函数/类实例；只供目录生成与契约核验读取。
- `requires` 能力键须与宿主 provides 维度同名同义；新增能力维度先过契约准入。

## 不支持
- 不在声明内做运行时健康探测；不登记多实例配置（实例归项目驾驶舱）。

## 实现
- Schema：`contracts/capability-declaration.schema.json`（JSON Schema 2020-12）。
- 校验器：门禁共享 schema-lite（`governance/J03_rules/门禁/lib/schema-lite.mjs`），I03 契约测试复用；本层单测见 `tests/`。
- 落点：外圈适配器（E/F/G/H 侧）在自身目录导出声明；目录汇总由生成器完成，不做仅数据库登记的假上架。
