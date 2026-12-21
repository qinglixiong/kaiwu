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