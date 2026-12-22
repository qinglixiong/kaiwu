/**
 * CRUD 动作协议（B07）：NormalizedRequest → 模块动作 → ApiResult。
 * 路由键仍是 action（server.md 契约）：api/<resource>/<list|page|info|add|update|remove>。
 * 成功响应体为动作原始结果；失败统一 { error, code?, fields? }。
 */
import { actionOf, allVerbsOf, allActionsOf, CRUD_VERBS as CONTRACT_CRUD_VERBS } from './resource-contract.mjs';

export const CRUD_VERBS = CONTRACT_CRUD_VERBS;

export class ProtocolError extends Error {
  constructor(message, code = 'PROTOCOL_INVALID', status = 400) {
    super(message);
    this.name = 'ProtocolError';
    this.code = code;
    this.status = status;
  }
}

function parseBody(raw) {
  if (raw === undefined || raw === null || raw === '') return {};
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!text) return {};
    let parsed;
    try { parsed = JSON.parse(text); } catch { throw new ProtocolError('请求体不是合法 JSON', 'BODY_INVALID_JSON', 400); }
    if (parsed === null || parsed === undefined) return {};
    if (typeof parsed !== 'object' || Array.isArray(parsed)) throw new ProtocolError('请求体必须是 JSON 对象', 'BODY_NOT_OBJECT', 400);
    return parsed;
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  throw new ProtocolError('请求体必须是 JSON 对象', 'BODY_NOT_OBJECT', 400);
}

function verbFromAction(action, basePath, contract) {
  if (typeof action !== 'string' || !action.trim()) throw new ProtocolError('缺少 action', 'ACTION_MISSING', 400);
  const clean = action.trim().replace(/^\/+/, '');
  const prefix = `${basePath.replace(/^\/+|\/+$/g, '')}/`;
  if (!clean.startsWith(prefix)) throw new ProtocolError(`action 不属于资源 ${basePath}`, 'ACTION_UNKNOWN', 404);
  const verb = clean.slice(prefix.length);
  const allowed = allVerbsOf(contract);
  if (!allowed.includes(verb)) throw new ProtocolError(`未知的资源动作：${verb}`, 'ACTION_UNKNOWN', 404);
  return verb;
}

const CODE_STATUS = Object.freeze({
  UNAUTHORIZED: 401,
  TENANT_FORBIDDEN: 403,
  TENANT_REQUIRED: 403,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  ROUTE_NOT_FOUND: 404,
  ACTION_UNKNOWN: 404,
  CONFLICT: 409,
  TENANT_KEY_NOT_QUERYABLE: 400,
  COLLECTION_INVALID: 400,
});

function errorResult(err) {
  const numeric = Number.isInteger(err?.status) && err.status >= 400 && err.status <= 599;
  const code = typeof err?.code === 'string' && err.code ? err.code : 'REQUEST_FAILED';
  const status = numeric ? err.status : (CODE_STATUS[code] ?? 500);
  const finalCode = numeric || CODE_STATUS[code] ? code : status >= 500 ? 'INTERNAL_ERROR' : code;
  const message = status >= 500 ? '服务器内部错误' : (err?.message || '请求失败');
  const body = { error: message, code: finalCode };
  if (err?.fields && typeof err.fields === 'object') body.fields = err.fields;
  return { status, body };
}

/**
 * @param {object} deps
 * @param {object} deps.contract 资源契约
 * @param {object} deps.module   C01 defineCrudModule 产物（或同形状动作对象）
 * @param {(req: object) => (object|null|Promise<object|null>)} deps.resolveActor 从请求解析当前主体
 * @param {string} [deps.basePath] 默认 `api/${contract.name}`
 */
export function createCrudProtocol({ contract, module, resolveActor, basePath } = {}) {
  if (!contract || !module || typeof module.dispatch !== 'function') throw new ProtocolError('createCrudProtocol 需要 contract 与 module', 'PROTOCOL_CONFIG_INVALID', 500);
  if (typeof resolveActor !== 'function') throw new ProtocolError('createCrudProtocol 需要 resolveActor', 'PROTOCOL_CONFIG_INVALID', 500);
  const base = (basePath ?? `api/${contract.name}`).replace(/^\/+|\/+$/g, '');
  if (!base) throw new ProtocolError('basePath 不能为空', 'PROTOCOL_CONFIG_INVALID', 500);

  async function handle(request = {}, extraContext = {}) {
    try {
      const verb = verbFromAction(request.action, base, contract);
      const payload = parseBody(request.body);
      let actor;
      try { actor = await resolveActor(request); } catch { actor = null; }
      if (actor === null || actor === undefined) {
        return { status: 401, body: { error: '未登录或会话已失效', code: 'UNAUTHORIZED' } };
      }
      const result = await module.dispatch({ user: actor, request, ...(extraContext && typeof extraContext === 'object' ? extraContext : {}) }, verb, payload);
      return { status: 200, body: result };
    } catch (err) {
      return errorResult(err);
    }
  }

  return Object.freeze({
    contract: contract.name,
    basePath: base,
    actions: Object.freeze(CRUD_VERBS.map((verb) => actionOf(contract, verb))),
    allActions: allActionsOf(contract),
    handle,
  });
}

export function describeCrudActions(contract) {
  return Object.freeze(Object.fromEntries(allVerbsOf(contract).map((verb) => [verb, actionOf(contract, verb)])));
}
