/**
 * 资源契约（B07）：一份声明驱动整条 CRUD 链路的公开形状。
 * 纯校验/归一化，不碰 IO、不藏业务规则；业务守卫由 D01 提供、由 C01 编排。
 */
export const RESOURCE_CONTRACT_SCHEMA = 'resource-contract/1';

export const FIELD_TYPES = Object.freeze([
  'string', 'text', 'number', 'integer', 'boolean', 'enum', 'datetime', 'date', 'json',
]);

const RESERVED_FIELDS = new Set(['id', 'version']);
const NAME_RE = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/;
const FIELD_RE = /^[a-zA-Z][a-zA-Z0-9_]*$/;
const CRUD_ACTIONS = Object.freeze(['list', 'page', 'info', 'add', 'update', 'remove']);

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

function normalizeField(raw, contractName) {
  if (!isPlainObject(raw)) fail(`${contractName}: 字段声明必须是对象`);
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!FIELD_RE.test(name)) fail(`${contractName}: 非法字段名「${String(raw.name)}」`);
  if (RESERVED_FIELDS.has(name)) fail(`${contractName}: 字段名「${name}」是系统保留字段`, 'FIELD_RESERVED');
  const type = raw.type ?? 'string';
  if (!FIELD_TYPES.includes(type)) fail(`${contractName}.${name}: 不支持的字段类型「${String(type)}」`, 'FIELD_TYPE_UNSUPPORTED');
  if (raw.required !== undefined && typeof raw.required !== 'boolean') fail(`${contractName}.${name}: required 必须是布尔值`);
  if (raw.readonly !== undefined && typeof raw.readonly !== 'boolean') fail(`${contractName}.${name}: readonly 必须是布尔值`);
  if (raw.unique !== undefined && typeof raw.unique !== 'boolean') fail(`${contractName}.${name}: unique 必须是布尔值`);
  if (raw.list !== undefined && typeof raw.list !== 'boolean') fail(`${contractName}.${name}: list 必须是布尔值`);
  if (raw.form !== undefined && typeof raw.form !== 'boolean') fail(`${contractName}.${name}: form 必须是布尔值`);
  if (raw.query !== undefined && typeof raw.query !== 'boolean' && typeof raw.query !== 'string') fail(`${contractName}.${name}: query 必须是布尔值或查询模式`);
  if (raw.sortable !== undefined && typeof raw.sortable !== 'boolean') fail(`${contractName}.${name}: sortable 必须是布尔值`);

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
    ...(enumValues ? { enum: enumValues } : {}),
    ...(raw.default !== undefined ? { default: raw.default } : {}),
    ...(typeof raw.pattern === 'string' ? { pattern: raw.pattern } : {}),
    ...(typeof raw.minLength === 'number' ? { minLength: raw.minLength } : {}),
    ...(typeof raw.maxLength === 'number' ? { maxLength: raw.maxLength } : {}),
    ...(typeof raw.min === 'number' ? { min: raw.min } : {}),
    ...(typeof raw.max === 'number' ? { max: raw.max } : {}),
    ...(typeof raw.placeholder === 'string' ? { placeholder: raw.placeholder } : {}),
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
  if (input.dataScope !== undefined && !isPlainObject(input.dataScope)) fail(`${name}: dataScope 必须是对象`);

  const timestamps = normalizeTimestamps(input.timestamps, name);
  const systemFields = new Set(['id', 'version', ...(timestamps ? [timestamps.createdAt, timestamps.updatedAt] : [])]);
  for (const f of fields) {
    if (timestamps && systemFields.has(f.name)) fail(`${name}: 字段「${f.name}」与系统时间戳字段冲突`);
  }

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
    pageSize,
    maxPageSize,
    defaultSort: normalizeSort(input.defaultSort, fields, name),
    dataScope: input.dataScope === undefined
      ? Object.freeze({ ownerField: 'id', deptField: 'deptId' })
      : Object.freeze({ ownerField: input.dataScope.ownerField ?? input.dataScope.idField ?? 'id', deptField: input.dataScope.deptField ?? 'deptId' }),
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

export function actionOf(contract, verb) {
  if (!CRUD_ACTIONS.includes(verb)) fail(`不支持的 CRUD 动作：${String(verb)}`, 'ACTION_UNSUPPORTED');
  return `api/${contract.name}/${verb}`;
}

export function actionsOf(contract) {
  return Object.freeze(CRUD_ACTIONS.map((verb) => actionOf(contract, verb)));
}

export function writableFieldsOf(contract) {
  return Object.freeze(contract.fields.filter((f) => !f.readonly));
}

export function publicFieldsOf(contract) {
  return Object.freeze(contract.fields.filter((f) => f.list));
}