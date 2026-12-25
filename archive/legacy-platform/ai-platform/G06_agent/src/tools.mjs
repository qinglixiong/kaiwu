/**
 * G06 Agent 与工具编排层 · 工具注册表
 * 权威来源：OpenAI Function calling（工具 = name + description + parameters(JSON Schema)；调用由模型给出 name/arguments，由应用校验后执行）。
 */
import { AgentError } from './errors.mjs';
import { assertArgs } from './schema.mjs';

const NAME_RE = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * @param {{ register: Function, get: Function, has: Function, names: Function, definitions: Function, execute: Function }} registry
 */
export function createToolRegistry() {
  const tools = new Map();

  /**
   * @param {string} name
   * @param {{ description: string, parameters: object, handler: (args: any) => any, requiresApproval?: boolean }} def
   */
  function register(name, def) {
    if (typeof name !== 'string' || !NAME_RE.test(name)) throw new AgentError('INVALID_ARGUMENT', `工具名非法：${String(name)}`);
    if (def === null || typeof def !== 'object') throw new AgentError('TOOL_INVALID', `工具 ${name} 定义必须是对象`);
    if (tools.has(name)) throw new AgentError('TOOL_CONFLICT', `工具 ${name} 已注册`);
    const { description, parameters, handler, requiresApproval = false } = def;
    if (typeof description !== 'string' || description.trim() === '') throw new AgentError('TOOL_INVALID', `工具 ${name} 缺少 description`);
    if (parameters === null || typeof parameters !== 'object' || Array.isArray(parameters) || parameters.type !== 'object') {
      throw new AgentError('TOOL_INVALID', `工具 ${name} 的 parameters 必须是 type:object 的 JSON Schema`);
    }
    if (typeof handler !== 'function') throw new AgentError('TOOL_INVALID', `工具 ${name} 缺少 handler 函数`);
    if (typeof requiresApproval !== 'boolean') throw new AgentError('TOOL_INVALID', `工具 ${name} 的 requiresApproval 必须是布尔值`);
    const entry = Object.freeze({
      name,
      description,
      parameters: structuredClone(parameters),
      handler,
      requiresApproval,
    });
    tools.set(name, entry);
    return { name, requiresApproval };
  }

  function requireTool(name) {
    const entry = tools.get(name);
    if (!entry) throw new AgentError('TOOL_NOT_FOUND', `工具未注册：${String(name)}`);
    return entry;
  }

  function get(name) {
    const entry = tools.get(name);
    if (!entry) return null;
    return { name: entry.name, description: entry.description, parameters: structuredClone(entry.parameters), handler: entry.handler, requiresApproval: entry.requiresApproval };
  }

  function names() {
    return [...tools.keys()];
  }

  /** 供模型使用的工具定义（OpenAI tools 格式）。 */
  function definitions() {
    return [...tools.values()].map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: structuredClone(t.parameters) },
    }));
  }

  /** 校验参数并执行工具；handler 可同步或返回 Promise；异常统一包装为 TOOL_FAILED。 */
  async function execute(name, args) {
    const entry = requireTool(name);
    assertArgs(entry.parameters, args, `工具 ${name}`);
    try {
      return await entry.handler(args);
    } catch (err) {
      if (err instanceof AgentError) throw err;
      throw new AgentError('TOOL_FAILED', `工具 ${name} 执行失败：${err?.message ?? String(err)}`, { tool: name, cause: err });
    }
  }

  return Object.freeze({ register, get, has: (name) => tools.has(name), names, definitions, execute });
}
