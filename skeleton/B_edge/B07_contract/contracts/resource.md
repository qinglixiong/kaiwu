# 资源契约与 CRUD 动作协议（B07）

> 状态：S26 新增（追加式契约，不修改冻结的 `server.md` 与 `remote-wire.md`）。
> 用途：业务资源**只声明一次**，由 C01 通用用例、C05 装配根、A06 客户端、A01 页面投影与 I02 生成器共享同一份形状，避免每个资源各写一套手写 CRUD。

## 1. 一份资源契约长什么样

```js
defineResourceContract({
  name: 'products',            // 路由与契约标识（kebab/snake）
  collection: 'products',      // 默认等于 name；对应 DataSource/表名
  title: '商品',
  permissionPrefix: 'products',// 派生权限点前缀（默认等于 name）
  fields: [
    { name: 'name', label: '商品名', type: 'string', required: true, maxLength: 80, query: 'like', searchable: true },
    { name: 'sku', label: '编码', type: 'string', required: true, unique: true, query: 'eq' },
    { name: 'price', label: '售价', type: 'number', required: true, min: 0 },
    { name: 'status', label: '状态', type: 'enum', enum: ['draft', 'on'], default: 'draft', query: 'eq' },
    { name: 'deptId', label: '部门', type: 'string', query: 'eq' },
  ],
  guards: ['productPriceRule'], // 引用 D01 纯函数守卫（名称注册在装配根）
  timestamps: true,             // 自动维护 createdAt/updatedAt（由注入 Clock 提供）
  audit: true,                  // 写动作必须带审计端口（未注入则装配报错，fail-closed）
  pageSize: 20,
  maxPageSize: 200,
  defaultSort: { field: 'id', direction: 'asc' },
  dataScope: { ownerField: 'ownerId', deptField: 'deptId' }, // 与 D09 数据范围判据对齐；默认 ownerField='id'
});
```

### 字段属性

| 属性 | 说明 |
| --- | --- |
| `type` | `string / text / number / integer / boolean / enum / datetime / date / json` |
| `required` | 新增时必填；更新时按「部分更新」处理 |
| `readonly` | 不可由端侧写入（写只读字段返回 400） |
| `unique` | 声明式唯一约束；C01 在新增/更新前经 D04 查询判重 |
| `list` | 是否出现在列表投影（默认 `text/json` 为 false） |
| `form` | 是否出现在表单（默认只读字段为 false） |
| `query` | `false / true('eq') / 'eq' / 'like' / 'range'`；只有声明了查询能力的字段可被筛选 |
| `sortable` | 是否允许排序（默认 true；`id` 始终可排） |
| `enum` | `enum` 类型必填的非空字符串数组 |
| `default` | 新增未提供时使用的默认值 |
| `pattern/minLength/maxLength/min/max` | 声明式字段校验，不写进 C01 |

保留字段：`id`、`version` 由系统管理，不得在 `fields` 中声明。`timestamps` 字段名也不得与业务字段重名。

## 2. 派生权限点

```
<permissionPrefix>:list    // list / page / info
<permissionPrefix>:add     // add
<permissionPrefix>:update  // update
<permissionPrefix>:remove  // remove
```

权限点只是**名称**；是否放行由装配时注入的 `policy.can(user, permission)` 决定（生产走 D09/F04）。

## 3. 动作路由（沿用 server.md 的 action 唯一路由键）

基础路径 `api/<name>`；请求仍是 `NormalizedRequest`（`{ method, action, query, headers, cookies, body }`）。

| 动作 | action | 请求体 | 成功响应体（200） |
| --- | --- | --- | --- |
| 分页列表 | `api/<name>/page` | `{ page?, pageSize?, filters?, keyword?, sort? }` | `{ rows, total, page, pageSize, nextCursor, engine }` |
| 列表 | `api/<name>/list` | `{ where?, limit?, offset?, orderBy? }` | `{ rows, nextCursor, engine }` |
| 详情 | `api/<name>/info` | `{ id }` | 实体对象 |
| 新增 | `api/<name>/add` | 字段对象（只写字段） | 新实体对象（含 id/version/时间戳） |
| 更新 | `api/<name>/update` | `{ id, values, version? }` | 更新后实体对象 |
| 删除 | `api/<name>/remove` | `{ id, version? }` | `{ ok: true, id }` |

- `filters` 是 `{ 字段名: 值 }` 的等值/like 筛选；`keyword` 在声明了 `query: 'like'` 或 `searchable: true` 的字段里做 `match`；`sort` 是 `{ field, direction }`。
- `version` 可选：客户端传了则与当前 `version` 比对，不一致返回 409；未传则用读取时版本做保存时的乐观锁比较。
- `info` 使用 `:list` 权限；`page/list` 同样使用 `:list`。

### 错误响应

统一形状 `{ error: string, code?: string, fields?: Record<string,string> }`，与 `remote-wire.md` 的 `{ error }` 兼容（多出可选字段）。

| HTTP | 触发 | code 示例 |
| --- | --- | --- |
| 400 | 字段校验失败/请求体非法 | `VALIDATION_FAILED` / `BODY_INVALID_JSON` |
| 401 | 请求未解析出操作者 | `UNAUTHORIZED` |
| 403 | 权限不足或记录超出数据范围 | `FORBIDDEN` |
| 404 | 资源不存在或动作不存在 | `NOT_FOUND` / `ACTION_UNKNOWN` |
| 409 | 乐观锁版本冲突 | `ConflictError` |
| 422 | 业务守卫违规 | `RULE_VIOLATION` |
| 500 | 未归类异常（不外泄内部文案） | `INTERNAL_ERROR` |

## 4. 边界

- 契约只描述**形状、权限点名称、字段能力**；业务守卫（价格规则、禁止删管理员、跨表唯一等）放 D01 纯函数，经 `guards` 名单引用，不写进 B07 或 C01。
- 不暴露裸 DataSource 查询接口；数据范围由 C01 用 D09 判据转成 `filters/orFilters` 与行判定执行。
- 与 `remote-wire.md` 的 DataSource 级 REST 契约是两条通道：前者给 A06 `HttpDataSource`，本协议给业务动作客户端 `CrudClient`；共用同一套 `{ error }` 错误外形与领域实体/DTO。
## 5. v2 能力（S27 显式声明启用，S26 行为默认不变）

| 能力 | 契约声明 | 默认与约束 |
| --- | --- | --- |
| 附件引用 | 字段 `type: 'file'` | 值为非空字符串 key 或 `{ key, url?, name?, mime?, etag?, size? }`；C01 经注入的 `files.exists(key)` 校验存在性，装配缺 `files` fail-fast；上传/下载由 F05 负责 |
| 字段级权限 | 字段 `sensitive: true` 或 `readPermission` / `writePermission` | 默认权限点 `<prefix>:read:<field>` / `<prefix>:write:<field>`；无读权限读投影置 `'***'` 且排除搜索字段；无写权限更新返回 403 |
| 软删除 | `softDelete: true`（或 `{ deletedField, deletedAtField }`） | 新增写 `deleted=false/deletedAt=null`；list/page/info/unique 自动过滤已删；`remove` 置已删并返回 `{ ok, id, softDeleted: true }`；新增动作 `restore`（权限 `<prefix>:restore`）与 `purge`（`remove` 权限，仅已删记录）；`fields` 不得声明软删列名 |
| 关联关系 | `relations: [{ name, type, target, foreignKey?, through?, targetForeignKey?, readPermission? }]` | `belongsTo` 外键必须已在 fields 声明且写入校验目标存在；`hasMany` 必须显式 foreignKey；`manyToMany` 必须 through/foreignKey/targetForeignKey；`include`（字符串/数组）展开前校验 `readPermission ?? '<target>:list'` 并按目标字段权限脱敏；装配缺关联源 fail-fast，C05 自动按租户隔离 |
| 流程业务动作 | `workflow: { stateField, actions: { [name]: { title?, from, to, permission?, guards?, confirm? } } }` | stateField 必须是 string/enum 字段；动作名不得占用内建动作；from/to 必须在 enum 值内；权限默认 `<prefix>:<action>`；执行校验迁移合法性（不匹配 422）、动作权限、守卫（可见当前值+变更后状态）、乐观锁、审计、事件；禁止借动作改状态字段 |
| 通用批量 | 无需声明 | `batchUpdate` / `batchRemove`（1..500 条，去重，逐条走权限/数据范围/守卫/版本/审计） |
| CSV 导入导出 | 无需声明 | `import`（最多 1000 行，逐行新增并返回 `{ created, failed, errors, ids }`；401/403 立即中止）；`export`（最多 5000 行，`{ columns, rows, total, truncated, csv }`）；CSV 由 D01 纯函数编解码，防公式注入前缀 `'`，不解析 XLSX |

- 动词全集由 `allVerbsOf(contract)` 派生：六动作 + `batchUpdate/batchRemove/import/export` +（软删时）`restore/purge` + 流程动作；`actionsOf(contract)` 仍只返回 S26 六动作；`actions()` 同样保持六动作，扩展动作由 `allActions()` 暴露。
- 领域事件：`add/update/remove/restore/purge/流程动作` 发出 `{ type: '<resource>.<action>', resource, action, id, actor, tenant, at, before, after }`，emit 异常不打断业务；AI 工具由 `aiToolsFromContract(contract)` 投影为 G06 工具（写动作与流程动作 `requiresApproval: true`），执行仍走 C05 `dispatchAs` 的权限/数据范围/租户校验。
- 迁移边界：I02 `migrationFromContract`/`migrateContracts` 仅生成并执行显式迁移计划（E08），不在生产自动改库；软删/文件/流程/敏感字段均在契约显式声明，未声明不偷偷开启。

## S30 数据运营声明（加法，默认关闭）

- 字段可选：`encrypted: boolean`（敏感字段落库加密，需装配 `fieldCipher`）、`readWhen` / `writeWhen`（结构化条件 AST，按当前用户/行判定字段条件读/写；读拒绝返回 `***`，写拒绝 403）。
- 资源顶层可选：`rowPolicy: { condition, bypassPermission? }`（结构化条件 AST，支持 `$user.id/$user.deptIds/$user.roleIds/$user.perms/$tenant/$record` 占位符，禁止 `eval/Function`；`bypassPermission` 默认 `<资源>:read:all`，命中可看全量）；`sharing: boolean`（允许共享协作者，带 `expiresAt` 过期）。
- 导出：`rowPolicyOf(contract)`、`encryptedFieldsOf(contract)`。
- 标注非布尔、`rowPolicy.condition` 缺失在 `defineResourceContract` 即拒绝；未声明不改变既有 CRUD 行为。
