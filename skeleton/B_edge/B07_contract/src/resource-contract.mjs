/**
 * 资源契约（B07）：一份声明驱动整条 CRUD 链路的公开形状。
 * 纯校验/归一化，不碰 IO、不藏业务规则；业务守卫由 D01 提供、由 C01 编排。
 * v2（S27）：在 S26 基础上追加 file 字段、字段级权限、软删除、关系、流程状态机动作；
 * 所有 v2 能力默认关闭，必须显式声明；S26 六动作导出保持向后兼容。
 */
export const RESOURCE_CONTRACT_SCHEMA = 'resource-contract/1';

export const FIELD_TYPES = Object.freeze([
  'string', 'text', 'number', 'integer', 'boolean', 'enum', 'datetime', 'date', 'json', 'file',
]);

export const RELATION_TYPES = Object.freeze(['belongsTo', 'hasMany', 'manyToMany']);

/** S26 六动作固定不变；v2 通用扩展动作 + 契约派生动作见 allVerbsOf。 */
export const CRUD_VERBS = Object.freeze(['list', 'page', 'info', 'add', 'update', 'remove']);
export const V2_COMMON_VERBS = Object.freeze(['batchUpdate', 'batchRemove', 'import', 'export']);
export const V2_SPECIAL_VERBS = Object.freeze(['restore', 'purge']);

const RESERVED_FIELDS = new Set(['id', 'version']);
const NAME_RE = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/;
const FIELD_RE = /^[a-zA-Z][a-zA-Z0-9_]*$/;
const PERM_RE = /^[A-Za-z0-9_:*.-]+$/;
const CRUD_ACTION_SET = new Set(CRUD_VERBS);

export class ContractError extends Error {
  constructor(message, code = 'CONTRACT_INVALID') {
    super(message);
    this.name = 'ContractError';
    this.code = code;
    this.status = 400;
  }
}

const fail = (msg, code) => { throw new ContractError(msg, code); };
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function normalizePermission(raw, contractName, fieldName, label) {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string' || !raw.trim() || !PERM_RE.test(raw.trim())) {
    fail(`${contractName}.${fieldName}: ${label} 必须是非空权限点字符串`, 'FIELD_PERMISSION_INVALID');
  }
  return raw.trim();
}

function normalizeField(raw, contractName) {
  if (!isPlainObject(raw)) fail(`${contractName}: 字段声明必须是对象`);
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!FIELD_RE.test(name)) fail(`${contractName}: 非法字段名「${String(raw.name)}」`);
  if (RESERVED_FIELDS.has(name)) fail(`${contractName}: 字段名「${name}」是系统保留字段`, 'FIELD_RESERVED');
  const type = raw.type ?? 'string';
  if (!FIELD_TYPES.includes(type)) fail(`${contractName}.${name}: 不支持的字段类型「${String(type)}」`, 'FIELD_TYPE_UNSUPPORTED');
  for (const key of ['required', 'readonly', 'unique', 'list', 'form', 'sortable', 'searchable', 'sensitive', 'persist']) {
    if (raw[key] !== undefined && typeof raw[key] !== 'boolean') fail(`${contractName}.${name}: ${key} 必须是布尔值`);
  }
  if (raw.query !== undefined && typeof raw.query !== 'boolean' && typeof raw.query !== 'string') fail(`${contractName}.${name}: query 必须是布尔值或查询模式`);

  let enumValues;
  if (type === 'enum') {
    if (!Array.isArray(raw.enum) || raw.enum.length === 0) fail(`${contractName}.${name}: enum 类型必须提供非空 enum 值列表`, 'FIELD_ENUM_REQUIRED');
    enumValues = Object.freeze(raw.enum.map((v) => (typeof v === 'string' ? v : String(v))));
  } else if (raw.enum !== undefined) {
    fail(`${contractName}.${name}: 只有 enum 类型可以声明 enum 值列表`);
  }

  const query = raw.query === undefined ? false : raw.query === true ? 'eq' : raw.query === false ? false : raw.query;
  if (query !== false && query !== 'eq' && query !== 'like' && query !== 'range') {
    fail(`${contractName}.${name}: query 只支持 false/true/'eq'/'like'/'range'`);
  }
  if (query === 'like' && !['string', 'text'].includes(type)) fail(`${contractName}.${name}: 只有 string/text 支持 like 查询`);

  const sensitive = raw.sensitive === true;
  const readPermission = normalizePermission(raw.readPermission, contractName, name, 'readPermission');
  const writePermission = normalizePermission(raw.writePermission, contractName, name, 'writePermission');

  return Object.freeze({
    name,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : name,
    type,
    required: raw.required === true,
    readonly: raw.readonly === true,
    unique: raw.unique === true,
    list: raw.list === undefined ? !['text', 'json'].includes(type) : raw.list,
    form: raw.form === undefined ? raw.readonly !== true : raw.form,
    query,
    sortable: raw.sortable === undefined ? true : raw.sortable,
    searchable: raw.searchable === true,
    sensitive,
    ...(readPermission ? { readPermission } : {}),
    ...(writePermission ? { writePermission } : {}),
    ...(enumValues ? { enum: enumValues } : {}),
    ...(raw.default !== undefined ? { default: raw.default } : {}),
    ...(typeof raw.pattern === 'string' ? { pattern: raw.pattern } : {}),
    ...(typeof raw.minLength === 'number' ? { minLength: raw.minLength } : {}),
    ...(typeof raw.maxLength === 'number' ? { maxLength: raw.maxLength } : {}),
    ...(typeof raw.min === 'number' ? { min: raw.min } : {}),
    ...(typeof raw.max === 'number' ? { max: raw.max } : {}),
    ...(typeof raw.placeholder === 'string' ? { placeholder: raw.placeholder } : {}),
    ...(raw.persist === false ? { persist: false } : {}),
  });
}

function normalizeTimestamps(raw, contractName) {
  if (raw === undefined || raw === false || raw === null) return null;
  if (raw === true) return Object.freeze({ createdAt: 'createdAt', updatedAt: 'updatedAt' });
  if (!isPlainObject(raw)) fail(`${contractName}: timestamps 只支持 true/false 或 {createdAt,updatedAt}`);
  const createdAt = raw.createdAt ?? 'createdAt';
  const updatedAt = raw.updatedAt ?? 'updatedAt';
  if (typeof createdAt !== 'string' || !FIELD_RE.test(createdAt)) fail(`${contractName}: timestamps.createdAt 非法`);
  if (typeof updatedAt !== 'string' || !FIELD_RE.test(updatedAt)) fail(`${contractName}: timestamps.updatedAt 非法`);
  if (createdAt === updatedAt) fail(`${contractName}: timestamps.createdAt 与 updatedAt 不能同名`);
  return Object.freeze({ createdAt, updatedAt });
}

function normalizeSort(raw, fields, contractName) {
  if (raw === undefined || raw === null) return Object.freeze({ field: 'id', direction: 'asc' });
  const field = raw.field ?? 'id';
  const direction = raw.direction ?? 'asc';
  if (field !== 'id' && !fields.some((f) => f.name === field)) fail(`${contractName}: 默认排序字段不存在「${field}」`);
  if (direction !== 'asc' && direction !== 'desc') fail(`${contractName}: 默认排序方向只支持 asc/desc`);
  return Object.freeze({ field, direction });
}

function normalizeSoftDelete(raw, fields, timestamps, contractName) {
  if (raw === undefined || raw === false || raw === null) return null;
  let spec;
  if (raw === true) spec = {};
  else if (isPlainObject(raw)) spec = raw;
  else fail(`${contractName}: softDelete 只支持 true/false 或 {deletedField,deletedAtField}`);
  const deletedField = spec.deletedField ?? 'deleted';
  const deletedAtField = spec.deletedAtField ?? 'deletedAt';
  if (typeof deletedField !== 'string' || !FIELD_RE.test(deletedField)) fail(`${contractName}: softDelete.deletedField 非法`);
  if (typeof deletedAtField !== 'string' || !FIELD_RE.test(deletedAtField)) fail(`${contractName}: softDelete.deletedAtField 非法`);
  if (deletedField === deletedAtField) fail(`${contractName}: softDelete 两个字段不能同名`);
  if (RESERVED_FIELDS.has(deletedField) || RESERVED_FIELDS.has(deletedAtField)) fail(`${contractName}: softDelete 字段与系统保留字段冲突`);
  if (timestamps && [timestamps.createdAt, timestamps.updatedAt].some((n) => n === deletedField || n === deletedAtField)) {
    fail(`${contractName}: softDelete 字段与时间戳字段冲突`);
  }
  if (fields.some((f) => f.name === deletedField || f.name === deletedAtField)) {
    fail(`${contractName}: softDelete 字段不能同时在 fields 中声明（由契约自动管理）`);
  }
  return Object.freeze({ deletedField, deletedAtField });
}

function normalizeRelations(raw, fields, contractName) {
  if (raw === undefined || raw === null) return Object.freeze([]);
  if (!Array.isArray(raw)) fail(`${contractName}: relations 必须是数组`);
  const seen = new Set();
  const fieldNames = new Set(fields.map((f) => f.name));
  const out = [];
  for (const item of raw) {
    if (!isPlainObject(item)) fail(`${contractName}: relation 必须是对象`);
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!FIELD_RE.test(name)) fail(`${contractName}: relation.name 非法「${String(item.name)}」`);
    if (seen.has(name)) fail(`${contractName}: relation 重复「${name}」`);
    seen.add(name);
    const type = item.type;
    if (!RELATION_TYPES.includes(type)) fail(`${contractName}.${name}: 关系类型只支持 ${RELATION_TYPES.join('/')}`);
    const target = typeof item.target === 'string' ? item.target.trim() : '';
    if (!NAME_RE.test(target)) fail(`${contractName}.${name}: target 必须是合法资源名`);
    const readPermission = normalizePermission(item.readPermission, contractName, name, 'readPermission');
    const permPart = readPermission ? { readPermission } : {};
    if (type === 'belongsTo') {
      const foreignKey = item.foreignKey ?? `${name}Id`;
      if (typeof foreignKey !== 'string' || !FIELD_RE.test(foreignKey)) fail(`${contractName}.${name}: foreignKey 非法`);
      if (!fieldNames.has(foreignKey)) fail(`${contractName}.${name}: belongsTo 外键字段「${foreignKey}」必须在 fields 中声明`, 'RELATION_FK_MISSING');
      const sourceKey = item.sourceKey ?? 'id';
      if (typeof sourceKey !== 'string' || !FIELD_RE.test(sourceKey)) fail(`${contractName}.${name}: sourceKey 非法`);
      out.push(Object.freeze({ name, type, target, foreignKey, sourceKey, label: typeof item.label === 'string' ? item.label : name, ...permPart }));
    } else if (type === 'hasMany') {
      const foreignKey = item.foreignKey;
      if (typeof foreignKey !== 'string' || !FIELD_RE.test(foreignKey)) fail(`${contractName}.${name}: hasMany 必须声明合法 foreignKey（子资源字段名）`);
      const sourceKey = item.sourceKey ?? 'id';
      if (typeof sourceKey !== 'string' || !FIELD_RE.test(sourceKey)) fail(`${contractName}.${name}: sourceKey 非法`);
      out.push(Object.freeze({ name, type, target, foreignKey, sourceKey, label: typeof item.label === 'string' ? item.label : name, ...permPart }));
    } else {
      const through = item.through;
      const foreignKey = item.foreignKey;
      const targetForeignKey = item.targetForeignKey;
      if (typeof through !== 'string' || !NAME_RE.test(through)) fail(`${contractName}.${name}: manyToMany 必须声明合法 through 资源名`);
      if (typeof foreignKey !== 'string' || !FIELD_RE.test(foreignKey)) fail(`${contractName}.${name}: manyToMany 必须声明合法 foreignKey`);
      if (typeof targetForeignKey !== 'string' || !FIELD_RE.test(targetForeignKey)) fail(`${contractName}.${name}: manyToMany 必须声明合法 targetForeignKey`);
      const sourceKey = item.sourceKey ?? 'id';
      if (typeof sourceKey !== 'string' || !FIELD_RE.test(sourceKey)) fail(`${contractName}.${name}: sourceKey 非法`);
      out.push(Object.freeze({ name, type, target, through, foreignKey, targetForeignKey, sourceKey, label: typeof item.label === 'string' ? item.label : name, ...permPart }));
    }
  }
  return Object.freeze(out);
}

function normalizeWorkflow(raw, fields, contractName) {
  if (raw === undefined || raw === null || raw === false) return null;
  if (!isPlainObject(raw)) fail(`${contractName}: workflow 必须是对象`);
  const stateField = raw.stateField ?? 'status';
  if (typeof stateField !== 'string' || !FIELD_RE.test(stateField)) fail(`${contractName}: workflow.stateField 非法`);
  const stateDef = fields.find((f) => f.name === stateField);
  if (!stateDef) fail(`${contractName}: workflow.stateField「${stateField}」必须在 fields 中声明`, 'WORKFLOW_STATE_MISSING');
  if (stateDef.type !== 'string' && stateDef.type !== 'enum') fail(`${contractName}: workflow.stateField 必须是 string 或 enum 类型`);
  if (!isPlainObject(raw.actions) || Object.keys(raw.actions).length === 0) fail(`${contractName}: workflow.actions 必须是非空对象`);
  const actions = {};
  for (const [actionName, def] of Object.entries(raw.actions)) {
    if (!NAME_RE.test(actionName)) fail(`${contractName}: workflow 动作名非法「${actionName}」`);
    if (CRUD_ACTION_SET.has(actionName) || V2_COMMON_VERBS.includes(actionName) || V2_SPECIAL_VERBS.includes(actionName)) {
      fail(`${contractName}: workflow 动作名不能占用内建动作「${actionName}」`, 'WORKFLOW_ACTION_RESERVED');
    }
    if (!isPlainObject(def)) fail(`${contractName}.${actionName}: workflow 动作定义必须是对象`);
    const fromRaw = def.from;
    const fromList = typeof fromRaw === 'string' ? [fromRaw] : fromRaw;
    if (!Array.isArray(fromList) || fromList.length === 0 || fromList.some((v) => typeof v !== 'string' || !v.trim())) {
      fail(`${contractName}.${actionName}: workflow.from 必须是非空字符串或字符串数组`);
    }
    if (typeof def.to !== 'string' || !def.to.trim()) fail(`${contractName}.${actionName}: workflow.to 必填`);
    const from = Object.freeze([...new Set(fromList.map((v) => v.trim()))]);
    const to = def.to.trim();
    if (stateDef.type === 'enum') {
      for (const v of [...from, to]) {
        if (!stateDef.enum.includes(v)) fail(`${contractName}.${actionName}: 状态值「${v}」不在 ${stateField} 的枚举中`, 'WORKFLOW_STATE_UNKNOWN');
      }
    }
    const permission = normalizePermission(def.permission, contractName, actionName, 'workflow.permission');
    const guardsRaw = def.guards === undefined ? [] : def.guards;
    if (!Array.isArray(guardsRaw) || guardsRaw.some((g) => typeof g !== 'string' || !g.trim())) {
      fail(`${contractName}.${actionName}: workflow.guards 必须是名称数组`);
    }
    actions[actionName] = Object.freeze({
      name: actionName,
      title: typeof def.title === 'string' && def.title.trim() ? def.title.trim() : actionName,
      from,
      to,
      permission: permission ?? `${contractName}:${actionName}`,
      guards: Object.freeze([...new Set(guardsRaw)]),
      confirm: def.confirm === true,
    });
  }
  return Object.freeze({ stateField, actions: Object.freeze(actions) });
}

export function defineResourceContract(input) {
  if (!isPlainObject(input)) fail('资源契约必须是对象');
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (!name || !NAME_RE.test(name)) fail('资源 name 必须是 kebab-case/snake_case 标识');
  if (name === 'api') fail('资源 name 不能是保留字 api');
  const collection = input.collection === undefined ? name : input.collection;
  if (typeof collection !== 'string' || !NAME_RE.test(collection)) fail(`${name}: collection 非法`);
  if (typeof input.title !== 'string' || !input.title.trim()) fail(`${name}: title 必填`);
  const permissionPrefix = input.permissionPrefix === undefined ? name : input.permissionPrefix;
  if (typeof permissionPrefix !== 'string' || !NAME_RE.test(permissionPrefix)) fail(`${name}: permissionPrefix 非法`);
  if (!Array.isArray(input.fields) || input.fields.length === 0) fail(`${name}: fields 至少一个字段`);
  const fields = input.fields.map((f) => normalizeField(f, name));
  const names = new Set();
  for (const f of fields) {
    if (names.has(f.name)) fail(`${name}: 字段重复「${f.name}」`);
    names.add(f.name);
  }
  const guards = input.guards === undefined ? [] : input.guards;
  if (!Array.isArray(guards) || guards.some((g) => typeof g !== 'string' || !g.trim())) fail(`${name}: guards 必须是名称数组`);
  const pageSize = input.pageSize === undefined ? 20 : input.pageSize;
  const maxPageSize = input.maxPageSize === undefined ? 200 : input.maxPageSize;
  if (!Number.isInteger(pageSize) || pageSize <= 0) fail(`${name}: pageSize 必须是正整数`);
  if (!Number.isInteger(maxPageSize) || maxPageSize < pageSize) fail(`${name}: maxPageSize 必须是不小于 pageSize 的整数`);
  if (input.audit !== undefined && typeof input.audit !== 'boolean') fail(`${name}: audit 必须是布尔值`);
  if (input.readOnly !== undefined && typeof input.readOnly !== 'boolean') fail(`${name}: readOnly 必须是布尔值`);
  if (input.dataScope !== undefined && !isPlainObject(input.dataScope)) fail(`${name}: dataScope 必须是对象`);

  const timestamps = normalizeTimestamps(input.timestamps, name);
  const softDelete = normalizeSoftDelete(input.softDelete, fields, timestamps, name);
  const systemFields = new Set([
    'id', 'version',
    ...(timestamps ? [timestamps.createdAt, timestamps.updatedAt] : []),
    ...(softDelete ? [softDelete.deletedField, softDelete.deletedAtField] : []),
  ]);
  for (const f of fields) {
    if (systemFields.has(f.name)) fail(`${name}: 字段「${f.name}」与系统字段冲突`);
  }
  const relations = normalizeRelations(input.relations, fields, name);
  const workflow = normalizeWorkflow(input.workflow, fields, name);

  const contract = {
    schema: RESOURCE_CONTRACT_SCHEMA,
    name,
    collection,
    title: input.title.trim(),
    permissionPrefix,
    fields,
    guards: Object.freeze([...new Set(guards)]),
    timestamps,
    audit: input.audit !== false,
    readOnly: input.readOnly === true,
    pageSize,
    maxPageSize,
    defaultSort: normalizeSort(input.defaultSort, fields, name),
    dataScope: input.dataScope === undefined
      ? Object.freeze({ ownerField: 'id', deptField: 'deptId' })
      : Object.freeze({ ownerField: input.dataScope.ownerField ?? input.dataScope.idField ?? 'id', deptField: input.dataScope.deptField ?? 'deptId' }),
    softDelete,
    relations,
    workflow,
  };
  if (!FIELD_RE.test(contract.dataScope.ownerField) || !FIELD_RE.test(contract.dataScope.deptField)) fail(`${name}: dataScope 字段名非法`);
  return Object.freeze(contract);
}

export function isResourceContract(value) {
  return Boolean(value && typeof value === 'object' && value.schema === RESOURCE_CONTRACT_SCHEMA);
}

export function fieldOf(contract, fieldName) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return contract.fields.find((f) => f.name === fieldName) ?? null;
}

export function permissionsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  const p = contract.permissionPrefix;
  return Object.freeze({
    list: `${p}:list`,
    add: `${p}:add`,
    update: `${p}:update`,
    remove: `${p}:remove`,
  });
}

/** 所有可路由动词：S26 六动作 + v2 通用动作 +（软删除时）restore/purge + workflow 动作。 */
export function allVerbsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  const verbs = [...CRUD_VERBS, ...V2_COMMON_VERBS];
  if (contract.softDelete) verbs.push(...V2_SPECIAL_VERBS);
  if (contract.workflow) verbs.push(...Object.keys(contract.workflow.actions));
  return Object.freeze([...new Set(verbs)]);
}

export function actionOf(contract, verb) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  if (!allVerbsOf(contract).includes(verb)) fail(`不支持的资源动作：${String(verb)}`, 'ACTION_UNSUPPORTED');
  return `api/${contract.name}/${verb}`;
}

/** S26 兼容：固定返回六动作。 */
export function actionsOf(contract) {
  return Object.freeze(CRUD_VERBS.map((verb) => actionOf(contract, verb)));
}

/** v2：返回契约声明的全部动作路由。 */
export function allActionsOf(contract) {
  return Object.freeze(allVerbsOf(contract).map((verb) => actionOf(contract, verb)));
}

export function workflowActionsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  if (!contract.workflow) return Object.freeze([]);
  return Object.freeze(Object.values(contract.workflow.actions));
}

export function relationOf(contract, name) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return contract.relations.find((r) => r.name === name) ?? null;
}

export function relationsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return contract.relations ?? Object.freeze([]);
}

export function sensitiveFieldsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return Object.freeze(contract.fields.filter((f) => f.sensitive || f.readPermission || f.writePermission));
}

export function writableFieldsOf(contract) {
  return Object.freeze(contract.fields.filter((f) => !f.readonly));
}

export function publicFieldsOf(contract) {
  return Object.freeze(contract.fields.filter((f) => f.list));
}

/** 仅写不落库的虚拟字段（如密码）：参与校验/写权限，但不进入存储与响应。 */
export function virtualFieldsOf(contract) {
  return Object.freeze(contract.fields.filter((f) => f.persist === false));
}

/** 字段读权限点（显式 readPermission 优先；sensitive 默认 <prefix>:read:<field>）。 */
export function readPermissionOf(contract, field) {
  if (field.readPermission) return field.readPermission;
  if (field.sensitive) return `${contract.permissionPrefix}:read:${field.name}`;
  return null;
}

/** 字段写权限点（显式 writePermission 优先；sensitive 默认 <prefix>:write:<field>）。 */
export function writePermissionOf(contract, field) {
  if (field.writePermission) return field.writePermission;
  if (field.sensitive) return `${contract.permissionPrefix}:write:${field.name}`;
  return null;
}