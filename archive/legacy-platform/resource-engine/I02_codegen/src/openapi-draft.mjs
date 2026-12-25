/**
 * I02 代码生成层 · OpenAPI 反向草案（纯函数，无 IO、不调用模型、不用 eval/Function）。
 *
 * 既有方向：资源契约 → OpenAPI 投影（openApiFromContract）。
 * 本模块补齐相反方向：消费一份 OpenAPI 3.1 文档 + 路径（路由表），
 * 派生资源契约草案与机器可读路由表；字段无法从 schema 确定时不猜业务含义，
 * 类型回退到中立的 string，并在字段上标注 inferred 供人工复核。
 *
 * 注意：这里只产声明草案，不生成服务端/客户端实现，也不绑定具体适配器。
 */
import { FIELD_TYPES } from '#b07';

export class OpenApiDraftError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'OpenApiDraftError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const WRITE_METHODS = Object.freeze(['post', 'put', 'patch', 'delete']);
const PATH_PARAM_RE = /\{[^}]+\}|:[A-Za-z0-9_]+/;
const KNOWN_VERBS = Object.freeze([
  'list', 'page', 'info', 'add', 'update', 'remove',
  'batchUpdate', 'batchRemove', 'import', 'export', 'restore', 'purge',
]);

function validateDoc(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new OpenApiDraftError('DOC_INVALID', 'OpenAPI 文档必须是对象');
  }
  if (doc.paths !== undefined && (typeof doc.paths !== 'object' || Array.isArray(doc.paths))) {
    throw new OpenApiDraftError('DOC_PATHS_INVALID', 'OpenAPI paths 必须是对象');
  }
}

function normalizeSegments(path, basePath) {
  const strip = basePath && path.startsWith(basePath) ? path.slice(basePath.length) : path;
  return strip.split('/').map((s) => s.trim()).filter(Boolean);
}

function mapVerb(method, path, segments) {
  const last = segments[segments.length - 1];
  if (KNOWN_VERBS.includes(last)) return last;
  const verbMap = { post: 'add', put: 'update', patch: 'update', delete: 'remove' };
  const m = method.toLowerCase();
  if (verbMap[m]) return verbMap[m];
  if (m === 'get') return PATH_PARAM_RE.test(path) ? 'info' : 'list';
  return null;
}

function fieldFromSchema(name, schema = {}) {
  const raw = String(schema.type ?? '').toLowerCase();
  const format = String(schema.format ?? '');
  let type = 'string';
  let inferred = raw === '';
  if (raw === 'integer') type = 'integer';
  else if (raw === 'number') type = 'number';
  else if (raw === 'boolean') type = 'boolean';
  else if (raw === 'object' || raw === 'array') type = 'json';
  else if (raw === 'string' && format === 'date') type = 'date';
  else if (raw === 'string' && format === 'date-time') type = 'datetime';
  else if (raw === 'string' && format === 'binary') type = 'file';
  else if (raw !== 'string') inferred = true;
  if (!FIELD_TYPES.includes(type)) { type = 'string'; inferred = true; }
  const field = { name, label: schema.title ?? name, type };
  if (Array.isArray(schema.enum) && schema.enum.length) field.enum = schema.enum.map(String);
  if (schema.nullable === true) field.required = false;
  if (inferred) field.inferred = true;
  return field;
}

/**
 * OpenAPI 文档 → 路由表（方法/路径/操作 ID/资源/动作）。
 * 无法识别的方法动作记 verb=null，不补造。
 * @param {object} doc OpenAPI 3.1 文档对象
 * @param {{ basePath?: string }} [options]
 * @returns {ReadonlyArray<{ method: string, path: string, operationId: string|null, resource: string, verb: string|null }>}
 */
export function routeTableFromOpenApi(doc, options = {}) {
  validateDoc(doc);
  const basePath = typeof options.basePath === 'string' ? options.basePath : '';
  const routes = [];
  for (const [path, ops] of Object.entries(doc.paths ?? {})) {
    if (!ops || typeof ops !== 'object') continue;
    const segments = normalizeSegments(path, basePath);
    const resource = segments[0] ?? 'draft-resource';
    for (const [method, op] of Object.entries(ops)) {
      if (!op || typeof op !== 'object') continue;
      routes.push({
        method: method.toLowerCase(),
        path,
        operationId: typeof op.operationId === 'string' && op.operationId ? op.operationId : null,
        resource,
        verb: mapVerb(method, path, segments),
      });
    }
  }
  return Object.freeze(routes);
}

/**
 * OpenAPI 文档 → 按资源分组的契约草案。
 * 每个草案含 name/title/fields/actions/timestamps，字段来自写操作 requestBody schema；
 * 只读 GET 不产出字段。草案可再经 defineResourceContract 归一化校验。
 * @param {object} doc OpenAPI 3.1 文档对象
 * @param {{ basePath?: string, title?: string, permissionPrefix?: string, timestamps?: boolean }} [options]
 * @returns {ReadonlyArray<object>}
 */
export function contractDraftFromOpenApi(doc, options = {}) {
  validateDoc(doc);
  const routes = routeTableFromOpenApi(doc, options);
  const byResource = new Map();
  for (const route of routes) {
    if (!byResource.has(route.resource)) {
      byResource.set(route.resource, { actions: [], fields: [], seen: new Set() });
    }
    const entry = byResource.get(route.resource);
    if (route.verb && !entry.actions.includes(route.verb)) entry.actions.push(route.verb);
  }
  for (const route of routes) {
    if (!WRITE_METHODS.includes(route.method)) continue;
    const op = doc.paths[route.path][route.method];
    const props = op?.requestBody?.content?.['application/json']?.schema?.properties ?? {};
    const entry = byResource.get(route.resource);
    for (const [name, schema] of Object.entries(props)) {
      if (entry.seen.has(name)) continue;
      entry.seen.add(name);
      entry.fields.push(fieldFromSchema(name, schema));
    }
  }
  const drafts = [...byResource].map(([name, entry]) => ({
    name,
    title: options.title ?? name,
    fields: entry.fields,
    actions: entry.actions,
    timestamps: options.timestamps !== false,
    ...(options.permissionPrefix ? { permissionPrefix: options.permissionPrefix } : {}),
  }));
  return Object.freeze(drafts);
}
