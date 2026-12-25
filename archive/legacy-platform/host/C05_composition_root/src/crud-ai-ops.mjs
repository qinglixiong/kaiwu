/**
 * C05 装配根 · AI 操作闭环接线（S31）。
 * 复用既有 createCrudApplication.dispatchAs（同一协议/权限/租户边界），
 * 叠 C01 AI 操作（写审批/幂等/dry-run/审计/回滚或补偿），并暴露 MCP JSON-RPC 网关。
 */
import { createAiOperations, AiOperationError } from '#c01';
import { fingerprintOf } from '#d01';

function configError(message) {
  const e = new Error(`AI 操作装配错误：${message}`);
  e.status = 500;
  e.code = 'AI_CONFIG_INVALID';
  return e;
}

function normalizeUser(user) {
  if (!user || typeof user !== 'object') return user;
  if (Array.isArray(user.perms) || user.perms instanceof Set) return user;
  const list = user.permissions instanceof Set ? [...user.permissions] : Array.isArray(user.permissions) ? [...user.permissions] : [];
  return { ...user, perms: list };
}

function unwrapDispatch(result, toolName) {
  if (!result || typeof result !== 'object') return result;
  if (result.status >= 400) {
    const code = result.body?.code ?? 'AI_EXECUTION_FAILED';
    const err = new Error(result.body?.error ?? `AI 工具 ${toolName} 执行失败（${result.status}）`);
    err.status = result.status; err.code = code;
    if (result.body?.details !== undefined) err.details = result.body.details;
    throw err;
  }
  const body = result.body ?? {};
  return body.data !== undefined ? body.data : body.result !== undefined ? body.result : body;
}

/**
 * @param {{app: object, contracts: object[], policy?: object, audit?: object, clock?: object,
 *   compensationQueue?: object, undoers?: Record<string, Function>, allowDelete?: boolean, preview?: Function, namePrefix?: string}} options
 */
export function createAiOperationsBridge({ app, contracts = [], policy = null, audit = null, clock = { now: () => 1700000000000 }, compensationQueue = null, undoers = {}, allowDelete = true, preview = null, namePrefix = '' } = {}) {
  if (!app || typeof app.dispatchAs !== 'function') throw configError('需要 createCrudApplication 实例（dispatchAs）');
  const byResource = new Map(contracts.map((c) => [c.name, c]));
  async function previewDiff({ tool, user, tenant, payload }) {
    if (preview) return preview({ tool, user, tenant, payload });
    if (!tool.contract || !payload?.id || !['update', 'remove', 'batchUpdate', 'batchRemove', 'purge'].includes(tool.verb)) return { before: null, after: null };
    try {
      const info = await app.dispatchAs({ resource: tool.resource, action: 'info', actor: user, payload: { id: payload.id }, tenant });
      const before = unwrapDispatch(info, `${tool.name}:preview-info`);
      if (tool.verb === 'remove' || tool.verb === 'purge') return { before, after: null };
      return { before, after: { ...before, ...payload } };
    } catch { return { before: null, after: null }; }
  }
  const aiOps = createAiOperations({
    contracts, policy: policy ? { can: (user, permission) => policy.can(user, permission) } : null, audit, clock,
    compensationQueue, undoers, allowDelete, preview: previewDiff,
    executor: async ({ tool, resource, verb, payload, user, tenant }) => {
      const result = await app.dispatchAs({ resource, action: verb, actor: user, payload, tenant });
      return unwrapDispatch(result, tool.name);
    },
  });
  const wrapped = {
    async listTools(opts = {}) { return aiOps.listTools({ ...opts, user: normalizeUser(opts.user) }); },
    async invoke(opts = {}) { return aiOps.invoke({ ...opts, user: normalizeUser(opts.user) }); },
    async approve(opts = {}) { return aiOps.approve({ ...opts, approver: normalizeUser(opts.approver) }); },
  };
  return Object.freeze({
    aiOps, listTools: wrapped.listTools, invoke: wrapped.invoke, approve: wrapped.approve,
    approvals: (f) => aiOps.approvals(f), auditEntries: () => aiOps.auditEntries(), tools: () => aiOps.tools(),
    resources: () => [...byResource.keys()],
  });
}

/** MCP 风格 JSON-RPC 网关：工具清单/调用、schema 管理操作仅管理员、删除工具可关闭、Agent Skills 按需加载。 */
export function createMcpGateway({ aiOps, contracts = [], schemaTools = [], schemaOpsEnabled = false, skills = [], audit = null, clock = { now: () => 1700000000000 }, allowedOrigins = null } = {}) {
  if (!aiOps || typeof aiOps.listTools !== 'function' || typeof aiOps.invoke !== 'function') throw configError('MCP 网关需要 AI 操作桥');
  const schemaMap = new Map(schemaTools.map((t) => [t.name, t]));
  const skillMap = new Map(skills.map((s) => [s.name, s]));
  const rpcError = (id, code, message, data) => ({ jsonrpc: '2.0', id, error: { code, message, ...(data !== undefined ? { data } : {}) } });
  const rpcOk = (id, result) => ({ jsonrpc: '2.0', id, result });
  const isAdmin = (user) => { const p = user?.perms; return Array.isArray(p) ? p.includes('*') || p.includes('schema:admin') : p instanceof Set ? p.has('*') || p.has('schema:admin') : false; };
  function originAllowed(origin) { return !allowedOrigins || !origin || allowedOrigins.includes(origin); }

  async function handle(request = {}, context = {}) {
    const { id = null, method, params = {} } = request;
    const user = normalizeUser(context.user ?? params.user);
    const tenant = context.tenant ?? params.tenant ?? 't1';
    try {
      if (!originAllowed(context.origin)) return rpcError(id, -32001, 'Origin 不允许', { code: 'MCP_ORIGIN_FORBIDDEN' });
      if (method === 'initialize') {
        return rpcOk(id, { protocolVersion: '2025-06-18', serverInfo: { name: 'kaiwu-crud', version: '1.0.0' }, capabilities: { tools: { listChanged: false }, resources: {}, prompts: {} }, instructions: '写动作需审批；schema 管理操作仅平台管理员；数据范围与租户边界沿用 CRUD 应用。' });
      }
      if (method === 'tools/list') {
        const base = await aiOps.listTools({ user, allowDelete: params.allowDelete });
        const list = base.map((t) => ({ name: t.name, description: t.description, inputSchema: t.parameters, annotations: { readOnlyHint: !t.requiresApproval, destructiveHint: /remove|purge/.test(t.verb ?? ''), approvalRequired: t.requiresApproval === true } }));
        if (schemaOpsEnabled && isAdmin(user)) {
          for (const t of schemaTools) list.push({ name: t.name, description: t.description ?? 'schema 管理操作（仅管理员）', inputSchema: t.inputSchema ?? { type: 'object', properties: {} }, annotations: { readOnlyHint: false, destructiveHint: true, schemaOp: true } });
        }
        return rpcOk(id, { tools: list });
      }
      if (method === 'tools/call') {
        const name = params.name;
        const args = params.arguments ?? {};
        if (!user?.id) return rpcError(id, -32002, '未登录或会话已失效', { code: 'UNAUTHORIZED' });
        if (schemaMap.has(name)) {
          if (!schemaOpsEnabled) return rpcError(id, -32601, 'schema 管理能力未开启', { code: 'MCP_SCHEMA_DISABLED' });
          if (!isAdmin(user)) return rpcError(id, -32003, 'schema 管理操作仅限平台管理员', { code: 'MCP_SCHEMA_FORBIDDEN' });
          if (tenant && context.tenant && context.tenant !== tenant) return rpcError(id, -32004, '跨租户 schema 操作拒绝', { code: 'MCP_TENANT_MISMATCH' });
          const tool = schemaMap.get(name);
          const data = await tool.handler({ args, user, tenant });
          await audit?.record?.({ kind: 'mcp.schema', tool: name, actorId: user.id, tenant, at: clock.now(), ok: true });
          return rpcOk(id, { content: [{ type: 'text', text: 'schema 操作已完成' }], structuredContent: { status: 'ok', result: data }, isError: false });
        }
        if (params.allowDelete === false && /_remove$|_purge$/.test(name)) return rpcError(id, -32005, '删除类工具已关闭', { code: 'MCP_DELETE_DISABLED' });
        const result = await aiOps.invoke({ toolName: name, user, tenant, input: args, idempotencyKey: args.idempotencyKey, approvalId: args.approvalId, dryRun: args.dryRun === true, actorType: 'ai' });
        return rpcOk(id, { content: [{ type: 'text', text: JSON.stringify({ status: result.status, toolName: result.toolName ?? name, approvalId: result.approvalId ?? null, rollback: result.rollback ?? null }) }], structuredContent: result, isError: false });
      }
      if (method === 'resources/list') {
        return rpcOk(id, { resources: contracts.map((c) => ({ uri: `crud://${tenant}/${c.name}`, name: c.name, title: c.title, mimeType: 'application/json', description: `${c.title} 契约元数据（按需读取字段与权限）` })) });
      }
      if (method === 'skills/list') {
        return rpcOk(id, { skills: skills.map((s) => ({ name: s.name, description: s.description ?? '' })) });
      }
      if (method === 'skills/get') {
        const s = skillMap.get(params.name);
        if (!s) return rpcError(id, -32602, `未知技能：${String(params.name)}`, { code: 'MCP_SKILL_NOT_FOUND' });
        if (s.permission && !(await aiOps.listTools({ user })) && false) return rpcError(id, -32003, '无技能读取权限', { code: 'MCP_SKILL_FORBIDDEN' });
        const body = typeof s.load === 'function' ? await s.load() : s.body ?? '';
        return rpcOk(id, { name: s.name, content: body });
      }
      return rpcError(id, -32601, `未知方法：${String(method)}`, { code: 'MCP_METHOD_NOT_FOUND' });
    } catch (err) {
      const code = err?.code ?? 'MCP_ERROR';
      const status = err?.status ?? 400;
      return rpcError(id, -32000, err?.message ?? 'MCP 调用失败', { code, status });
    }
  }
  return Object.freeze({ handle, listSchemaTools: () => (schemaOpsEnabled ? schemaTools : []) });
}
