/**
 * C01 应用服务层 · AI 操作闭环（S31）。
 * 权限收口、写动作强制审批、幂等键、dry-run 差异预览、审计（只记指纹不落明文）、
 * 可撤销动作调用用例回滚，否则生成补偿任务。
 */
import { permissionsOf, aiToolNameOf, aiToolsFromContract } from '#b07';
import { diffFields, fingerprintOf, planRollback } from '#d01';

export class AiOperationError extends Error {
  constructor(code, message, status = 400, details) {
    super(message);
    this.name = 'AiOperationError';
    this.code = code;
    this.status = status;
    if (details !== undefined) this.details = details;
  }
}

const READ_VERBS = new Set(['list', 'page', 'info']);

function permissionFor(contract, verb) {
  const perms = permissionsOf(contract);
  if (READ_VERBS.has(verb)) return perms.list;
  if (verb === 'add') return perms.add;
  if (verb === 'update' || verb === 'batchUpdate' || verb === 'import') return perms.update;
  if (verb === 'remove' || verb === 'batchRemove' || verb === 'purge') return perms.remove;
  const wf = contract.workflow?.actions?.[verb];
  if (wf?.permission) return wf.permission;
  if (verb === 'restore') return perms.restore ?? `${contract.permissionPrefix}:restore`;
  if (verb === 'export') return perms.list;
  return perms[verb] ?? `${contract.permissionPrefix}:${verb}`;
}

function resolveToolDef(contracts, tool) {
  if (tool.resource && tool.verb) {
    const contract = contracts.find((c) => c.name === tool.resource);
    return { ...tool, contract, isWrite: !READ_VERBS.has(tool.verb), requiresApproval: tool.requiresApproval ?? !READ_VERBS.has(tool.verb) };
  }
  for (const contract of contracts) {
    for (const def of aiToolsFromContract(contract, { approvalForWrites: true })) {
      if (def.name === tool.name) {
        return { ...def, ...tool, contract, resource: contract.name, verb: def.verb };
      }
    }
  }
  return null;
}

/**
 * @param {{contracts: object[], tools?: object[], executor: Function, audit?: object, clock?: object, ids?: object,
 *   policy?: object, compensationQueue?: object, undoers?: Record<string, Function>, preview?: Function, allowDelete?: boolean}} options
 */
async function canImpl(__ctx, user, permission) {
  const { policy, can } = __ctx;

    if (!user || !user.id) return false;
    if (policy?.can) return (await policy.can(user, permission)) === true;
    const perms = user.perms;
    if (Array.isArray(perms)) return perms.includes('*') || perms.includes(permission);
    if (perms && typeof perms.has === 'function') return perms.has('*') || perms.has(permission);
    return false;

}

function requireUserImpl(__ctx, user) {

    if (!user || !user.id) throw new AiOperationError('UNAUTHORIZED', '未登录或会话已失效', 401);

}

function visibleDefsImpl(__ctx, user, { allowDelete: del = __ctx.allowDelete } = {}) {
  const { defs } = __ctx;

    return [...defs.values()].filter((d) => {
      if (d.verb === 'remove' || d.verb === 'batchRemove' || d.verb === 'purge') { if (!del) return false; }
      return d.permissionOverride ? true : true;
    });

}

async function listToolsImpl(__ctx, { user, allowDelete: del = __ctx.allowDelete } = {}) {
  const { allowDelete, can, requireUser, visibleDefs } = __ctx;

    requireUser(user);
    const out = [];
    for (const d of visibleDefs(user, { allowDelete: del })) {
      const permission = d.permission ?? (d.contract ? permissionFor(d.contract, d.verb) : null);
      if (permission && !(await can(user, permission))) continue;
      out.push({ name: d.name, description: d.description ?? `${d.resource ?? ''} ${d.verb ?? ''}`, resource: d.resource ?? null, verb: d.verb ?? null, requiresApproval: d.isWrite ? true : false, parameters: d.parameters ?? { type: 'object', properties: {} } });
    }
    return out;

}

async function recordImpl(__ctx, entry) {
  const { auditEntries, audit, clock, record } = __ctx;

    const full = { kind: 'ai.operation', at: clock.now(), ...entry };
    auditEntries.push(Object.freeze({ ...full }));
    if (audit?.record) await audit.record(full);
    return full;

}

async function createPendingImpl(__ctx, { tool, user, tenant, payloadHash }) {
  const { approvals, clock } = __ctx;

    const approvalId = `aiapp-${++__ctx.seq}`;
    const rec = Object.freeze({ id: approvalId, tool: tool.name, resource: tool.resource ?? null, verb: tool.verb ?? null, tenant: tenant ?? null, requesterId: user.id, inputHash: payloadHash, status: 'pending', approverId: null, createdAt: clock.now() });
    approvals.set(approvalId, rec);
    return rec;

}

async function approveImpl(__ctx, { approvalId, approver } = {}) {
  const { approvals, clock, can, requireUser, record, approve } = __ctx;

    requireUser(approver);
    const rec = approvals.get(approvalId);
    if (!rec) throw new AiOperationError('AI_APPROVAL_NOT_FOUND', `审批单不存在：${String(approvalId)}`, 404);
    if (rec.status !== 'pending') throw new AiOperationError('AI_APPROVAL_STATE', `审批单状态不可审批：${rec.status}`, 409);
    if (rec.requesterId === approver.id) throw new AiOperationError('AI_SELF_APPROVAL_FORBIDDEN', 'AI 操作申请人不能自批', 403);
    if (!(await can(approver, rec.tenant ? `${rec.tenant}:ai:approve` : 'ai:approve')) && !(await can(approver, 'ai:approve'))) {
      throw new AiOperationError('AI_APPROVAL_FORBIDDEN', '无 AI 操作审批权限', 403);
    }
    const next = Object.freeze({ ...rec, status: 'approved', approverId: approver.id, approvedAt: clock.now() });
    approvals.set(approvalId, next);
    await record({ action: 'approval', toolName: rec.tool, resource: rec.resource, verb: rec.verb, tenant: rec.tenant, actorId: approver.id, approvalId, inputHash: rec.inputHash, resultStatus: 'approved' });
    return next;

}

async function runDryRunImpl(__ctx, state) {
  const { preview, record } = __ctx;
  const { toolName, tool, user, tenant, payload, isWrite, inputHash, idempotencyKey, actorType } = state;

  let before = null; let after = null;
  if (typeof preview === 'function') {
    const p = await preview({ tool, contract: tool.contract, user, tenant, payload });
    before = p?.before ?? null; after = p?.after ?? null;
  }
  const diff = diffFields(before, after);
  const result = { status: 'dry_run', toolName, resource: tool.resource ?? null, verb: tool.verb ?? null, requiresApproval: isWrite, inputHash, diff, wouldWrite: isWrite };
  await record({ action: 'dry_run', toolName, resource: tool.resource ?? null, verb: tool.verb ?? null, tenant, actorId: user.id, actorType, inputHash, idempotencyKey: idempotencyKey ?? null, dryRun: true, resultStatus: 'dry_run' });
  return result;
}

async function invokeImpl(__ctx, { toolName, user, tenant = 't1', input = {}, idempotencyKey, approvalId, dryRun = false, actorType = 'ai' } = {}) {
  const { defs, approvals, idempotency, executor, compensationQueue, undoers, preview, allowDelete, can, requireUser, record, createPending, invoke } = __ctx;

    requireUser(user);
    const tool = defs.get(toolName);
    if (!tool) throw new AiOperationError('AI_TOOL_NOT_FOUND', `AI 工具不存在：${String(toolName)}`, 404);
    const permission = tool.permission ?? (tool.contract ? permissionFor(tool.contract, tool.verb) : null);
    if (permission && !(await can(user, permission))) throw new AiOperationError('AI_FORBIDDEN', `无权调用 AI 工具 ${toolName}（需要 ${permission}）`, 403);
    if ((tool.verb === 'remove' || tool.verb === 'batchRemove' || tool.verb === 'purge') && allowDelete === false) throw new AiOperationError('AI_DELETE_DISABLED', '删除类 AI 工具已关闭', 403);
    const payload = input?.payload && typeof input.payload === 'object' ? input.payload : input;
    const inputHash = fingerprintOf({ toolName, tenant, payload });
    const isWrite = tool.isWrite === true;

    if (dryRun) {
      return runDryRunImpl(__ctx, { toolName, tool, user, tenant, payload, isWrite, inputHash, idempotencyKey, actorType });
    }

    let approval = null;
    if (isWrite) {
      if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) throw new AiOperationError('AI_IDEMPOTENCY_REQUIRED', 'AI 写动作必须提供 idempotencyKey', 400);
      const key = `${tenant}:${toolName}:${idempotencyKey}`;
      const prev = idempotency.get(key);
      if (prev) {
        if (prev.inputHash !== inputHash) throw new AiOperationError('AI_IDEMPOTENCY_CONFLICT', '同一幂等键被用于不同参数', 409);
        return { ...prev.result, idempotentReplay: true };
      }
      if (tool.requiresApproval) {
        if (!approvalId) {
          const pending = await createPending({ tool, user, tenant, payloadHash: inputHash });
          await record({ action: 'approval_requested', toolName, resource: tool.resource ?? null, verb: tool.verb ?? null, tenant, actorId: user.id, actorType, approvalId: pending.id, inputHash, idempotencyKey, resultStatus: 'pending_approval' });
          return { status: 'pending_approval', requiresApproval: true, approvalId: pending.id, toolName, inputHash };
        }
        const rec = approvals.get(approvalId);
        if (!rec || rec.status !== 'approved' || rec.tool !== toolName || rec.inputHash !== inputHash || (rec.tenant && rec.tenant !== tenant)) {
          throw new AiOperationError('AI_APPROVAL_INVALID', 'AI 写动作缺少有效审批或审批参数不匹配', 403);
        }
        if (rec.requesterId === user.id && rec.approverId === user.id) throw new AiOperationError('AI_SELF_APPROVAL_FORBIDDEN', '不能使用自批的审批单', 403);
        approval = rec;
      }
    }

    let result;
    try {
      if (typeof tool.handler === 'function') result = await tool.handler({ payload, user, tenant, tool, idempotencyKey, approval });
      else result = await executor({ tool, contract: tool.contract, resource: tool.resource ?? tool.contract?.name ?? null, verb: tool.verb, payload, user, tenant, idempotencyKey, approval, actorType });
    } catch (err) {
      await record({ action: 'invoke', toolName, resource: tool.resource ?? null, verb: tool.verb ?? null, tenant, actorId: user.id, actorType, approvalId: approval?.id ?? null, inputHash, idempotencyKey: idempotencyKey ?? null, dryRun: false, resultStatus: 'error', resultCode: err?.code ?? 'AI_EXECUTION_FAILED' });
      throw err;
    }

    let rollback = null;
    if (isWrite) {
      const undoer = undoers[toolName] ?? tool.undo;
      if (typeof undoer === 'function') {
        const undoResult = await undoer({ payload, result, user, tenant, tool });
        rollback = { ...planRollback({ tool: toolName, undoProvided: true, resource: tool.resource, recordId: payload?.id ?? result?.id ?? null, result }), undone: true, undoResult };
      } else if (compensationQueue) {
        const taskSpec = planRollback({ tool: toolName, inverseAction: tool.inverseAction ?? null, resource: tool.resource ?? tool.contract?.name ?? null, recordId: payload?.id ?? result?.id ?? null, result });
        if (taskSpec.mode === 'inverse') rollback = { ...taskSpec, note: '可由逆动作补偿' };
        else {
          const task = await (compensationQueue.enqueue ? compensationQueue.enqueue(taskSpec.task) : compensationQueue.submit(taskSpec.task));
          rollback = { mode: 'compensation', taskId: task?.id ?? null, task: taskSpec.task };
        }
      } else {
        rollback = { mode: 'none', reason: '未提供回滚用例/补偿队列' };
      }
      const out = { status: 'ok', toolName, resource: tool.resource ?? null, verb: tool.verb ?? null, result, rollback, approvalId: approval?.id ?? null, inputHash };
      idempotency.set(`${tenant}:${toolName}:${idempotencyKey}`, { inputHash, result: out });
      await record({ action: 'invoke', toolName, resource: tool.resource ?? null, verb: tool.verb ?? null, tenant, actorId: user.id, actorType, approvalId: approval?.id ?? null, inputHash, idempotencyKey, dryRun: false, resultStatus: 'ok', rollbackMode: rollback?.mode ?? 'none' });
      return out;
    }
    const out = { status: 'ok', toolName, resource: tool.resource ?? null, verb: tool.verb ?? null, result, approvalId: null, inputHash };
    await record({ action: 'invoke', toolName, resource: tool.resource ?? null, verb: tool.verb ?? null, tenant, actorId: user.id, actorType, approvalId: null, inputHash, dryRun: false, resultStatus: 'ok' });
    return out;

}

export function createAiOperations(options = {}) {
  const __ctx = {};
  Object.defineProperties(__ctx, { 'options': { get: () => options, enumerable: true }, 'defs': { get: () => defs, enumerable: true }, 'approvals': { get: () => approvals, enumerable: true }, 'idempotency': { get: () => idempotency, enumerable: true }, 'auditEntries': { get: () => auditEntries, enumerable: true }, 'seq': { get: () => seq, set: (v) => { seq = v; }, enumerable: true }, 'contracts': { get: () => contracts, enumerable: true }, 'extraTools': { get: () => extraTools, enumerable: true }, 'executor': { get: () => executor, enumerable: true }, 'audit': { get: () => audit, enumerable: true }, 'clock': { get: () => clock, enumerable: true }, 'ids': { get: () => ids, enumerable: true }, 'policy': { get: () => policy, enumerable: true }, 'compensationQueue': { get: () => compensationQueue, enumerable: true }, 'undoers': { get: () => undoers, enumerable: true }, 'preview': { get: () => preview, enumerable: true }, 'allowDelete': { get: () => allowDelete, enumerable: true }, 'can': { get: () => can, enumerable: true }, 'requireUser': { get: () => requireUser, enumerable: true }, 'visibleDefs': { get: () => visibleDefs, enumerable: true }, 'listTools': { get: () => listTools, enumerable: true }, 'record': { get: () => record, enumerable: true }, 'createPending': { get: () => createPending, enumerable: true }, 'approve': { get: () => approve, enumerable: true }, 'invoke': { get: () => invoke, enumerable: true } });
  const { contracts = [], tools: extraTools = [], executor, audit, clock = { now: () => 1700000000000 }, ids = { newId: (() => { let n = 0; return () => `ai-${++n}`; })() },
    policy = null, compensationQueue = null, undoers = {}, preview = null, allowDelete = true } = options;
  if (typeof executor !== 'function') throw new AiOperationError('AI_CONFIG_INVALID', '需要 executor 执行受控应用调用', 500);
  const defs = new Map();
  for (const c of contracts) {
    for (const def of aiToolsFromContract(c, { approvalForWrites: true })) {
      const isWrite = !READ_VERBS.has(def.verb);
      defs.set(def.name, { ...def, contract: c, resource: c.name, verb: def.verb, isWrite, requiresApproval: isWrite ? true : false });
    }
  }
  for (const tool of extraTools) {
    if (!tool?.name) throw new AiOperationError('AI_TOOL_INVALID', '额外工具需要 name', 500);
    defs.set(tool.name, resolveToolDef(contracts, tool) ?? { ...tool, isWrite: tool.isWrite ?? !READ_VERBS.has(tool.verb ?? ''), requiresApproval: tool.requiresApproval ?? true });
  }
  for (const [name, def] of defs) {
    if (def.isWrite && def.requiresApproval !== true) throw new AiOperationError('AI_WRITE_APPROVAL_REQUIRED', `AI 写工具 ${name} 必须 requiresApproval: true`, 500);
  }
  const approvals = new Map();
  const idempotency = new Map();
  const auditEntries = [];
  let seq = 0;

  const can = (...args) => canImpl(__ctx, ...args);
  const requireUser = (...args) => requireUserImpl(__ctx, ...args);
  const visibleDefs = (...args) => visibleDefsImpl(__ctx, ...args);
  const listTools = (...args) => listToolsImpl(__ctx, ...args);
  const record = (...args) => recordImpl(__ctx, ...args);
  const createPending = (...args) => createPendingImpl(__ctx, ...args);
  const approve = (...args) => approveImpl(__ctx, ...args);

  const invoke = (...args) => invokeImpl(__ctx, ...args);

  return Object.freeze({
    listTools,
    invoke,
    approve,
    approvals: (filter = {}) => [...approvals.values()].filter((a) => (!filter.status || a.status === filter.status) && (!filter.tenant || a.tenant === filter.tenant)),
    auditEntries: () => [...auditEntries],
    tools: () => [...defs.values()],
  });
}
