# 契约入口与字段

> 实现现状与漂移记录归 [IMPLEMENTATION.md](IMPLEMENTATION.md)；本文件只列 owner 契约、关键字段与消费方。

## shell-layout（本层 owner 契约）

- Schema 标识：`kaiwu.shell-layout/3`；契约包 [`platform/public/contracts/shell-layout/`](../../../../../public/contracts/shell-layout/)。
- 事实源：`src/index.ts`（校验与算法展开纯函数）；对外类型面 `contract.d.ts`。
- 状态：未进[资产版本清单](../../../../standards/资产版本清单.json)（见 [`layer-map.json`](../layer-map.json) 的 `unregistered`）；包内无 `tests/`，准入会拒。

### 关键字段（`ShellLayoutAlgorithm`）

- `schema` / `id` / `title`：Schema 严格相等校验。
- `mainContainer`：主内容区容器 id，必填，必须在本档 `grid.areas` 内，不由运行时按面积猜。
- `grid`：`ShellGrid` = `areas`（栅格区域名行）+ `columns` / `rows`（`layout-tracks` 轨道类型）。
- `tablet` / `mobile`：窄端栅格，必填，不接受「沿用桌面」缺省。
- `containers`：容器 id → `ShellLayoutSlotEntry[]`；条目 `{ slot, section?, anchor?, presentation? }`，数组下标即区内顺序；`section` 仅 `leading / body / trailing`。
- `degraded`：槽位 → `{ target, mode? }`（`inline / replace`）；只顶替本档未落位的槽位，不与并列承载并存。
- `appearance`：`profile`（令牌语汇名）+ `density?`；`motion` 声明目标部件、动效种类与引用 token。
- 算法展开：`resolveShellAlgorithm` 处理 `extends` 参数档，链最多 4 层、不许成环。

### 关联契约

- `shell-slots`（01 层）：16 槽位封闭字典、段归属缺省表与壳能力位；外壳声明引用槽位 id，不自造。
- `layout-tracks`：列/行轨道的类型与刻度口径；shell-layout 只引用其轨道类型。

### 消费方

- `platform/frontend/shells/implementations/partition/src/declaration.ts`：解析族声明与算法档，做枚举、池与落区校验。
- `platform/app/shell.ts` 与 `renderers/*`：装载声明后交 partition 求值装配；应用层不直接消费本契约的几何字段。

## 缺口（如实登记）

- 跨表核对（容器 ∈ 族池、槽位 ∈ 16 枚举、槽位已 provided、一档一槽一位）目前落在前端实现 `declaration.ts`；公共契约只做 slug、段枚举与栅格 token 校验，不做跨枚举/跨池比对。
- 无旧 schema 接受/迁移规则；Schema 大版本号严格相等，旧版声明当场报错。
