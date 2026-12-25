/**
 * G06 Agent 与工具编排层 · 契约工具编排适配（S31）。
 * 只把 B07 契约派生工具描述交给模型/编排器，执行与审批/幂等/审计一律走 C01 AI 操作。
 */
import { aiToolsFromContract } from '#b07';
import { AgentError } from './errors.mjs';
import { createToolRegistry } from './tools.mjs';

export function buildContractToolDefinitions(contracts = [], { namePrefix = '' } = {}) {
  const defs = [];
  for (const c of contracts) {
    for (const t of aiToolsFromContract(c, { namePrefix, approvalForWrites: true })) {
      defs.push({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: structuredClone(t.parameters) },
        'x-requiresApproval': t.requiresApproval === true,
        'x-resource': c.name, 'x-verb': t.verb,
      });
    }
  }
  return defs;
}

export function createContractToolOrchestrator({ aiOps, contracts = [], namePrefix = '' } = {}) {
  if (!aiOps || typeof aiOps.listTools !== 'function' || typeof aiOps.invoke !== 'function') {
    throw new AgentError('INVALID_ARGUMENT', '需要 AI 操作桥（listTools/invoke）');
  }
  const defs = buildContractToolDefinitions(contracts, { namePrefix });
  const approvalMap = new Map(defs.map((d) => [d.function.name, d['x-requiresApproval']]));
  async function listTools(user) {
    const allowed = await aiOps.listTools({ user });
    const set = new Set(allowed.map((t) => t.name));
    return defs.filter((d) => set.has(d.function.name));
  }
  async function execute({ name, args = {}, user, tenant = 't1', idempotencyKey, approvalId, dryRun = false } = {}) {
    if (!defs.some((d) => d.function.name === name)) throw new AgentError('TOOL_NOT_FOUND', `工具不在契约工具清单：${String(name)}`);
    return aiOps.invoke({ toolName: name, user, tenant, input: args, idempotencyKey, approvalId, dryRun });
  }
  async function runCalls({ calls = [], user, tenant = 't1', stopOnError = true } = {}) {
    const out = [];
    for (const call of calls) {
      try {
        const r = await execute({ name: call.name, args: call.args ?? call.arguments ?? {}, user, tenant, idempotencyKey: call.idempotencyKey, approvalId: call.approvalId, dryRun: call.dryRun === true });
        out.push({ name: call.name, ok: true, result: r });
      } catch (e) {
        out.push({ name: call.name, ok: false, error: { code: e?.code ?? 'TOOL_FAILED', message: e?.message ?? String(e), status: e?.status ?? 400 } });
        if (stopOnError) break;
      }
    }
    return out;
  }
  /** 同步到 G06 通用工具注册表（用于已有 AgentRunner 循环）。 */
  function toRegistry({ user, tenant = 't1', idempotencyKeyPrefix = 'agent', keyGen = null } = {}) {
    const registry = createToolRegistry();
    for (const d of defs) {
      registry.register(d.function.name, {
        description: d.function.description,
        parameters: d.function.parameters,
        requiresApproval: d['x-requiresApproval'],
        handler: (args) => aiOps.invoke({ toolName: d.function.name, user, tenant, input: args, idempotencyKey: keyGen ? keyGen(d.function.name) : `${idempotencyKeyPrefix}-${d.function.name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, approvalId: args.approvalId, dryRun: args.dryRun === true }),
      });
    }
    return registry;
  }
  return Object.freeze({ definitions: () => defs, listTools, execute, runCalls, toRegistry, approvalRequired: (name) => approvalMap.get(name) === true });
}
