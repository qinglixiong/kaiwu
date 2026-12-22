/**
 * I02 代码生成层 · 资源契约生成器（S26）。
 * 一份 B07 资源契约 → E02 表声明 / 菜单权限种子 / OpenAPI 投影 / 资源骨架文件清单。
 * 纯函数，不写磁盘；生成物由调用方落盘，不手改。
 */
import { actionsOf, permissionsOf, describeCrudActions, allVerbsOf, allActionsOf, aiToolsFromContract } from '#b07';

const sqlTableName = (name) => {
  const clean = String(name).replace(/[^A-Za-z0-9_]/g, '_');
  return /^[A-Za-z_]/.test(clean) ? clean : `r_${clean}`;
};

const SQL_TYPE = Object.freeze({
  string: 'TEXT',
  text: 'TEXT',
  number: 'REAL',
  integer: 'INTEGER',
  boolean: 'INTEGER',
  enum: 'TEXT',
  datetime: 'TEXT',
  date: 'TEXT',
  json: 'TEXT',
  file: 'TEXT',
});

/** 契约 → E02 defineTable 兼容的普通声明对象（含 version 列与可选时间戳）。 */
export function tableFromContract(contract, options = {}) {
  if (!contract || typeof contract !== 'object' || !Array.isArray(contract.fields)) throw new TypeError('tableFromContract 需要资源契约');
  const table = sqlTableName(options.tableName ?? contract.collection ?? contract.name);
  const columns = [];
  const boolFields = [];
  const jsonFields = [];
  for (const field of contract.fields) {
    if (field.persist === false) continue; // 仅写不落库的虚拟字段不建列
    const type = SQL_TYPE[field.type];
    if (!type) throw new Error(`字段 ${field.name} 类型不支持生成表声明：${field.type}`);
    const col = { field: field.name, col: field.name, type };
    if (field.required) col.notNull = true;
    columns.push(col);
    if (field.type === 'boolean') boolFields.push(field.name);
    if (field.type === 'json') jsonFields.push(field.name);
  }
  if (contract.softDelete) {
    const sd = contract.softDelete;
    if (sd && typeof sd === 'object') {
      columns.push({ field: sd.deletedField, col: sd.deletedField, type: 'INTEGER', notNull: true, default: '0' });
      columns.push({ field: sd.deletedAtField, col: sd.deletedAtField, type: 'INTEGER' });
      boolFields.push(sd.deletedField);
    }
  }
  if (contract.timestamps) {
    columns.push({ field: contract.timestamps.createdAt, col: contract.timestamps.createdAt, type: 'INTEGER', notNull: true });
    columns.push({ field: contract.timestamps.updatedAt, col: contract.timestamps.updatedAt, type: 'INTEGER', notNull: true });
  }
  columns.push({ field: 'version', col: 'version', type: 'INTEGER', notNull: true, default: '1' });
  return {
    collection: contract.collection ?? contract.name,
    schema: { table, columns },
    boolFields,
    jsonFields,
    intFields: [],
  };
}

/** 契约 → 菜单/按钮权限种子（形状对齐 scaffold 菜单模型，可被装配层适配成任意菜单表）。 */
export function menuSeedFromContract(contract, options = {}) {
  const perms = permissionsOf(contract);
  const parentCode = options.parentCode ?? `${contract.permissionPrefix}:list`;
  const label = options.label ?? contract.title ?? contract.name;
  const menuId = options.menuId ?? `${contract.permissionPrefix}-menu`;
  const typeMenu = options.typeMenu ?? 'menu';
  const typeButton = options.typeButton ?? 'button';
  const seed = [
    { id: menuId, parent: options.parentId ?? null, code: parentCode, label, type: typeMenu, path: options.path ?? `/${contract.name}`, permission: perms.list },
  ];
  if (contract.readOnly === true) return seed;
  seed.push(
    { id: `${menuId}-add`, parent: menuId, code: perms.add, label: `新增${label}`, type: typeButton, permission: perms.add },
    { id: `${menuId}-update`, parent: menuId, code: perms.update, label: `修改${label}`, type: typeButton, permission: perms.update },
    { id: `${menuId}-remove`, parent: menuId, code: perms.remove, label: `删除${label}`, type: typeButton, permission: perms.remove },
  );
  if (contract.softDelete) {
    const restorePerm = `${contract.permissionPrefix}:restore`;
    seed.push({ id: `${menuId}-restore`, parent: menuId, code: restorePerm, label: `恢复${label}`, type: typeButton, permission: restorePerm });
  }
  if (contract.workflow) {
    for (const action of Object.values(contract.workflow.actions)) {
      seed.push({ id: `${menuId}-action-${action.name}`, parent: menuId, code: action.permission, label: action.title, type: typeButton, permission: action.permission });
    }
  }
  return seed;
}

const JSON_SCHEMA_TYPE = Object.freeze({
  string: { type: 'string' },
  text: { type: 'string' },
  number: { type: 'number' },
  integer: { type: 'integer' },
  boolean: { type: 'boolean' },
  enum: { type: 'string' },
  datetime: { type: 'string', format: 'date-time' },
  date: { type: 'string', format: 'date' },
  json: { type: 'object' },
  file: { oneOf: [{ type: 'string' }, { type: 'object', properties: { key: { type: 'string' }, url: { type: 'string' }, name: { type: 'string' } }, required: ['key'] }] },
});

function entitySchema(contract) {
  const properties = {
    id: { type: 'string' },
    version: { type: 'integer', minimum: 1 },
  };
  const required = ['id'];
  for (const field of contract.fields) {
    if (field.persist === false) continue;
    const schema = { ...(JSON_SCHEMA_TYPE[field.type] ?? { type: 'string' }) };
    if (field.enum) schema.enum = [...field.enum];
    if (typeof field.maxLength === 'number') schema.maxLength = field.maxLength;
    if (typeof field.minLength === 'number') schema.minLength = field.minLength;
    if (typeof field.min === 'number') schema.minimum = field.min;
    if (typeof field.max === 'number') schema.maximum = field.max;
    schema.title = field.label ?? field.name;
    if (typeof field.default !== 'undefined') schema.default = field.default;
    properties[field.name] = schema;
    if (field.required) required.push(field.name);
  }
  if (contract.softDelete && typeof contract.softDelete === 'object') {
    properties[contract.softDelete.deletedField] = { type: 'boolean' };
    properties[contract.softDelete.deletedAtField] = { type: ['integer', 'null'] };
  }
  if (contract.timestamps) {
    properties[contract.timestamps.createdAt] = { type: 'integer' };
    properties[contract.timestamps.updatedAt] = { type: 'integer' };
  }
  return { type: 'object', properties, required };
}

/** 是否显式启用了 S27 能力（决定 OpenAPI/菜单/骨架是否展开 v2 动作）。 */
export function isV2Contract(contract) {
  if (!contract || typeof contract !== 'object') return false;
  return Boolean(
    contract.softDelete
    || contract.workflow
    || (Array.isArray(contract.relations) && contract.relations.length > 0)
    || (Array.isArray(contract.useCases) && contract.useCases.length > 0)
    || (Array.isArray(contract.automations) && contract.automations.length > 0)
    || (Array.isArray(contract.approvals) && contract.approvals.length > 0)
    || contract.fields?.some((f) => f.type === 'file' || f.sensitive || f.readPermission || f.writePermission),
  );
}

/** 契约 → OpenAPI 3.1 投影（动作路由 /api/<name>/<verb>）。 */
export function openApiFromContract(contract, options = {}) {
  const base = String(options.basePath ?? '/api').replace(/\/+$/, '');
  const actions = actionsOf(contract);
  const entity = entitySchema(contract);
  const writableProperties = Object.fromEntries(contract.fields.filter((f) => !f.readonly && f.persist !== false).map((f) => [f.name, entity.properties[f.name]]));
  const writableSchema = {
    type: 'object',
    properties: writableProperties,
    required: contract.fields.filter((f) => f.required && !f.readonly && f.persist !== false).map((f) => f.name),
  };
  const errorSchema = {
    type: 'object',
    properties: { error: { type: 'string' }, code: { type: 'string' }, fields: { type: 'object', additionalProperties: { type: 'string' } } },
    required: ['error'],
  };
  const body = (schema) => ({ required: true, content: { 'application/json': { schema } } });
  const ok = (schema) => ({ '200': { description: '成功', content: { 'application/json': { schema } } }, '400': { description: '参数或校验失败', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } }, '401': { description: '未登录' }, '403': { description: '无权限或超出数据范围' }, '404': { description: '不存在' }, '409': { description: '版本冲突' }, '422': { description: '业务规则违规' } });
  const paths = {};
  const url = (verb) => `${base}/${contract.name}/${verb}`;
  paths[url('page')] = { post: { operationId: `${contract.name}_page`, summary: `分页查询${contract.title}`, requestBody: body({ type: 'object', properties: { page: { type: 'integer' }, pageSize: { type: 'integer' }, filters: { type: 'object' }, keyword: { type: 'string' }, sort: { type: 'object' } } }), responses: ok({ type: 'object', properties: { rows: { type: 'array', items: { $ref: '#/components/schemas/Entity' } }, total: { type: 'integer' }, page: { type: 'integer' }, pageSize: { type: 'integer' }, nextCursor: { type: 'string' } } }) } };
  paths[url('list')] = { post: { operationId: `${contract.name}_list`, summary: `列表查询${contract.title}`, requestBody: body({ type: 'object' }), responses: ok({ type: 'object', properties: { rows: { type: 'array', items: { $ref: '#/components/schemas/Entity' } }, nextCursor: { type: 'string' } } }) } };
  paths[url('info')] = { post: { operationId: `${contract.name}_info`, summary: `查看${contract.title}`, requestBody: body({ type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }), responses: ok({ $ref: '#/components/schemas/Entity' }) } };
  if (contract.readOnly !== true) {
    paths[url('add')] = { post: { operationId: `${contract.name}_add`, summary: `新增${contract.title}`, requestBody: body({ $ref: '#/components/schemas/Writable' }), responses: ok({ $ref: '#/components/schemas/Entity' }) } };
    paths[url('update')] = { post: { operationId: `${contract.name}_update`, summary: `修改${contract.title}`, requestBody: body({ type: 'object', properties: { id: { type: 'string' }, values: { $ref: '#/components/schemas/Writable' }, version: { type: 'integer' } }, required: ['id', 'values'] }), responses: ok({ $ref: '#/components/schemas/Entity' }) } };
    paths[url('remove')] = { post: { operationId: `${contract.name}_remove`, summary: `删除${contract.title}`, requestBody: body({ type: 'object', properties: { id: { type: 'string' }, version: { type: 'integer' } }, required: ['id'] }), responses: ok({ type: 'object', properties: { ok: { type: 'boolean' }, id: { type: 'string' } } }) } };
  }
  if (contract.readOnly !== true && (options.includeExtended === true || isV2Contract(contract))) {
    const baseVerbs = new Set(['list', 'page', 'info', 'add', 'update', 'remove']);
    for (const verb of allVerbsOf(contract)) {
      if (baseVerbs.has(verb)) continue;
      const isWorkflow = Boolean(contract.workflow?.actions?.[verb]);
      paths[url(verb)] = {
        post: {
          operationId: `${contract.name}_${verb}`,
          summary: isWorkflow ? `业务动作${contract.workflow.actions[verb].title}` : verb,
          requestBody: body({ type: 'object', additionalProperties: true }),
          responses: ok({ type: 'object', additionalProperties: true }),
        },
      };
    }
  }
  return {
    openapi: '3.1.0',
    info: { title: `${contract.title} CRUD API`, version: contract.schema?.replace(/[^0-9.]/g, '') || '1.0.0' },
    ...(options.serverUrl ? { servers: [{ url: options.serverUrl }] } : {}),
    paths,
    components: { schemas: { Entity: entity, Writable: writableSchema, Error: errorSchema } },
  };
}

const stable = (value) => JSON.stringify(value, null, 2);

/** 契约 → 资源骨架文件清单（路径相对业务项目根；生成物不手改）。 */
export function resourceScaffold(contract, options = {}) {
  const dir = `${String(options.baseDir ?? 'src/modules').replace(/\/+$/, '')}/${contract.name}`;
  const perms = permissionsOf(contract);
  const endpoints = allActionsOf(contract);
  const endpointMap = describeCrudActions(contract);
  const contractData = JSON.stringify(contract, null, 2);
  const tableDef = tableFromContract(contract, options);
  return [
    {
      path: `${dir}/resource.json`,
      content: stable({ contract, permissions: perms, actions: endpointMap, table: tableDef }) + '\n',
    },
    {
      path: `${dir}/contract.mjs`,
      content: `// 生成物（I02 resourceScaffold）：勿手改；改契约源后重新生成。\nimport { defineResourceContract } from '#b07';\n\nexport const contract = defineResourceContract(${contractData});\n`,
    },
    {
      path: `${dir}/table.mjs`,
      content: `// 生成物（I02 resourceScaffold）：勿手改。\nimport { defineTable } from '#e02';\n\nexport const table = defineTable(${stable(tableDef)});\n`,
    },
    {
      path: `${dir}/README.md`,
      content: `# ${contract.title}（${contract.name}）\n\n> 生成物（I02 resourceScaffold）：勿手改。\n\n- 动作：${Object.values(endpoints).map((a) => `\`${a}\``).join('、')}\n- 权限点：${Object.values(perms).map((p) => `\`${p}\``).join('、')}\n- 表：\`${tableDef.schema.table}\`（version 列启用乐观锁）\n`,
    },
  ];
}

/** 契约 → 完整资源骨架（v2 六件套：基础四件 + AI 工具定义 + E08 迁移计划文件）。 */
export function resourceScaffoldFull(contract, options = {}) {
  const base = resourceScaffold(contract, options);
  const dir = `${String(options.baseDir ?? 'src/modules').replace(/\/+$/, '')}/${contract.name}`;
  const tableDef = tableFromContract(contract, options);
  const tools = aiToolsFromContract(contract, { namePrefix: options.toolPrefix ?? '' });
  return [
    ...base,
    {
      path: `${dir}/ai-tools.json`,
      content: stable({ resource: contract.name, tools }) + '\n',
    },
    {
      path: `${dir}/migration.mjs`,
      content: `// 生成物（I02 resourceScaffoldFull）：勿手改；由 E08 runSchemaMigrations 执行。\nimport { defineTable, tableCreateSql } from '#e02';\nimport { runSchemaMigrations } from '#e08';\n\nexport const table = defineTable(${stable(tableDef)});\n\nexport const migrations = [{ id: 'create_${tableDef.schema.table}', checksum: 'create_${tableDef.schema.table}', async up(tx) { await tx.exec(tableCreateSql(table), []); } }];\n\nexport function migrate(sql, options = {}) { return runSchemaMigrations(sql, { migrations, ...options }); }\n`,
    },
  ];
}


/** 契约套件 → OpenAPI 合并文档（系统管理域九类资源一键投影；组件名按资源前缀隔离）。 */
export function openApiForContracts(contracts, options = {}) {
  if (!Array.isArray(contracts) || contracts.length === 0) throw new TypeError('openApiForContracts 需要非空契约数组');
  const paths = {};
  const schemas = { Error: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' }, fields: { type: 'object', additionalProperties: { type: 'string' } } }, required: ['error'] } };
  for (const contract of contracts) {
    const doc = openApiFromContract(contract, options);
    const prefix = `${contract.name}_`;
    const raw = JSON.stringify(doc.paths);
    const rewritten = raw
      .replaceAll('#/components/schemas/Entity', `#/components/schemas/${prefix}Entity`)
      .replaceAll('#/components/schemas/Writable', `#/components/schemas/${prefix}Writable`)
      .replaceAll('#/components/schemas/Error', '#/components/schemas/Error');
    Object.assign(paths, JSON.parse(rewritten));
    for (const [name, schema] of Object.entries(doc.components?.schemas ?? {})) {
      if (name === 'Error') continue;
      schemas[`${prefix}${name}`] = schema;
    }
  }
  return {
    openapi: '3.1.0',
    info: { title: options.title ?? '业务装配套 OpenAPI', version: '1.0.0' },
    ...(options.serverUrl ? { servers: [{ url: options.serverUrl }] } : {}),
    paths,
    components: { schemas },
  };
}

/** 契约套件 → 系统域交付计划（权限点/菜单种子/AI 工具/表/迁移与骨架清单一次派生）。 */
export function contractSuitePlan(contracts, options = {}) {
  if (!Array.isArray(contracts) || contracts.length === 0) throw new TypeError('contractSuitePlan 需要非空契约数组');
  return Object.freeze(contracts.map((contract) => Object.freeze({
    resource: contract.name,
    title: contract.title,
    readOnly: contract.readOnly === true,
    permissions: permissionsOf(contract),
    actions: allActionsOf(contract),
    menuSeed: menuSeedFromContract(contract, options),
    aiTools: aiToolsFromContract(contract, options),
    useCases: Object.freeze((contract.useCases ?? []).map((u) => Object.freeze({ name: u.name, title: u.title ?? u.name, permission: u.permission, idempotent: u.idempotent }))),
    automations: Object.freeze((contract.automations ?? []).map((a) => Object.freeze({ name: a.name, event: a.event, enabled: a.enabled, actions: a.actions.length, maxAttempts: a.maxAttempts, backoffMs: a.backoffMs }))),
    approvals: Object.freeze((contract.approvals ?? []).map((a) => Object.freeze({ name: a.name, title: a.title ?? a.name, permission: a.permission, levels: a.levels.length }))),
    dataOps: Object.freeze({
      encryptedFields: Object.freeze((contract.fields ?? []).filter((f) => f.encrypted === true).map((f) => f.name)),
      rowPolicy: contract.rowPolicy ? Object.freeze({ bypassPermission: contract.rowPolicy.bypassPermission, condition: contract.rowPolicy.condition }) : null,
      sharing: contract.sharing === true,
    }),
    table: tableFromContract(contract, { tableName: options.tablePrefix ? `${options.tablePrefix}_${contract.name}` : contract.name }),
    scaffold: resourceScaffoldFull(contract, { baseDir: options.baseDir ?? 'src/modules', ...options }),
  })));
}

export { aiToolsFromContract };
