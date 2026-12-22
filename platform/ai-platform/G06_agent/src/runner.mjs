/**
 * G06 Agent 与工具编排层 · 编排循环（ReAct 风格：思考→工具调用→观察→再思考，可暂停等人工审批）
 * 权威来源：ReAct (Yao et al. 2023) 推理-行动交替；OpenAI Function calling（tool call id/name/arguments，单轮可并行多个调用）。
 * 状态机：completed（模型给出最终回答）/ awaiting_approval（有工具需人工审批且本次未提供审批函数，用 resume() 带审批继续）/
 *         max_steps（步数耗尽）。
 * 可恢复错误（未知工具、参数不合法、工具执行失败、审批被拒）不会中断循环，而是作为工具结果回传给模型让它自行纠正。
 */
import { AgentError } from './errors.mjs';

const DEFAULT_MAX_TOOL_RESULT_CHARS = 4000;
const CHAT_ROLES = new Set(['system', 'user', 'assistant', 'tool']);

function normalizeResponse(response) {
  if (response === null || typeof response !== 'object') throw new AgentError('MODEL_ERROR', '模型返回必须是对象');
  // 兼容 OpenAI chat/completions 原始形状与已归一化形状
  const message = response.choices?.[0]?.message ?? response;
  let content = message.content ?? '';
  if (typeof content !== 'string') content = content === null ? '' : JSON.stringify(content);
  const rawCalls = message.toolCalls ?? message.tool_calls ?? [];
  if (!Array.isArray(rawCalls)) throw new AgentError('MODEL_ERROR', 'toolCalls 必须是数组');
  const toolCalls = rawCalls.map((call, i) => {
    const fn = call.function ?? call;
    const name = fn.name;
    if (typeof name !== 'string' || name.trim() === '') throw new AgentError('MODEL_ERROR', '工具调用缺少 name');
    let args = fn.arguments ?? call.arguments ?? {};
    if (typeof args === 'string') {
      try {
        args = args.trim() === '' ? {} : JSON.parse(args);
      } catch (err) {
        throw new AgentError('MODEL_ERROR', `工具调用 ${name} 的 arguments 不是合法 JSON`, { cause: err });
      }
    }
    if (args === null || typeof args !== 'object' || Array.isArray(args)) throw new AgentError('MODEL_ERROR', `工具调用 ${name} 的 arguments 必须是对象`);
    return { id: typeof call.id === 'string' && call.id !== '' ? call.id : `call_${i}`, name, arguments: args };
  });
  return { content, toolCalls };
}

function serializeResult(result, maxChars) {
  let text;
  if (typeof result === 'string') text = result;
  else {
    try {
      text = JSON.stringify(result ?? null);
    } catch {
      text = String(result);
    }
  }
  if (text.length > maxChars) return `${text.slice(0, maxChars)}…[truncated]`;
  return text;
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) throw new AgentError('INVALID_ARGUMENT', 'messages 必须是非空数组');
  for (const m of messages) {
    if (!m || typeof m !== 'object' || !CHAT_ROLES.has(m.role) || typeof m.content !== 'string') {
      throw new AgentError('INVALID_ARGUMENT', 'messages 每条需为 { role: system|user|assistant|tool, content: string }');
    }
  }
  return messages;
}

/**
 * @param {{
 *   model: { chat: (request: { messages: any[], tools: any[], step: number }) => any },
 *   tools: { definitions: Function, get: Function, execute: Function },
 *   maxSteps?: number,
 *   maxToolResultChars?: number,
 * }} config
 */
async function executeBatchImpl(__ctx, toolCalls, step, approve, messages) {
  const { tools, maxToolResultChars } = __ctx;

    const records = [];
    for (const call of toolCalls) {
      const tool = tools.get(call.name);
      const record = { step, id: call.id, name: call.name, arguments: structuredClone(call.arguments) };
      let resultText;
      if (!tool) {
        record.status = 'error';
        record.error = { code: 'TOOL_NOT_FOUND', message: `工具未注册：${call.name}` };
        resultText = `错误[TOOL_NOT_FOUND]: ${record.error.message}`;
      } else {
        let approved = true;
        if (tool.requiresApproval) {
          let decision;
          try {
            decision = await approve({ id: call.id, name: call.name, arguments: structuredClone(call.arguments) }, { step, tool: { name: tool.name, description: tool.description, requiresApproval: true } });
          } catch (err) {
            throw new AgentError('APPROVAL_ERROR', `审批函数异常：${err?.message ?? String(err)}`, { step, callId: call.id, cause: err });
          }
          approved = Boolean(decision === true || (decision && typeof decision === 'object' && decision.approved === true));
        }
        if (!approved) {
          record.status = 'denied';
          record.approval = 'denied';
          record.error = { code: 'APPROVAL_DENIED', message: `工具 ${call.name} 的人工审批未通过` };
          resultText = `错误[APPROVAL_DENIED]: ${record.error.message}`;
        } else {
          if (tool.requiresApproval) record.approval = 'approved';
          try {
            const result = await tools.execute(call.name, call.arguments);
            record.status = 'ok';
            record.result = result;
            resultText = serializeResult(result, maxToolResultChars);
          } catch (err) {
            record.status = 'error';
            record.error = { code: err instanceof AgentError ? err.code : 'TOOL_FAILED', message: err?.message ?? String(err) };
            resultText = `错误[${record.error.code}]: ${record.error.message}`;
          }
        }
      }
      records.push(record);
      messages.push({ role: 'tool', toolCallId: call.id, name: call.name, content: resultText });
    }
    return records;

}

async function loopImpl(__ctx, { messages, trace, startStep, stepLimit, approve }) {
  const { model, tools, executeBatch } = __ctx;

    for (let step = startStep; step <= stepLimit; step += 1) {
      let response;
      try {
        response = await model.chat({ messages: messages.map((m) => ({ ...m })), tools: tools.definitions(), step });
      } catch (err) {
        throw new AgentError('MODEL_ERROR', `模型调用失败（第 ${step} 步）：${err?.message ?? String(err)}`, { step, cause: err });
      }
      const { content, toolCalls } = normalizeResponse(response);

      if (toolCalls.length === 0) {
        messages.push({ role: 'assistant', content });
        return { status: 'completed', output: content, messages, steps: step, stepLimit, trace };
      }

      // 先过一遍审批：批次中任一调用需要审批且本次没有 approve 函数 → 挂起返回，不执行任何调用
      const approvalsNeeded = [];
      for (const call of toolCalls) {
        const tool = tools.get(call.name);
        if (tool?.requiresApproval) approvalsNeeded.push({ id: call.id, name: call.name, arguments: structuredClone(call.arguments) });
      }
      messages.push({ role: 'assistant', content, toolCalls: toolCalls.map((c) => ({ ...c, arguments: structuredClone(c.arguments) })) });
      if (approvalsNeeded.length > 0 && approve === undefined) {
        return { status: 'awaiting_approval', pending: approvalsNeeded, messages, steps: step, stepLimit, trace };
      }

      const records = await executeBatch(toolCalls, step, approve, messages);
      trace.push(...records);
    }
    return { status: 'max_steps', messages, steps: stepLimit, stepLimit, trace };

}

async function runImpl(__ctx, input = {}) {
  const { maxSteps, loop } = __ctx;

    let messages;
    if (input.user !== undefined) {
      if (typeof input.user !== 'string' || input.user.trim() === '') throw new AgentError('INVALID_ARGUMENT', 'user 必须是非空字符串');
      if (input.messages !== undefined) throw new AgentError('INVALID_ARGUMENT', 'messages 与 user 只能二选一');
      messages = [{ role: 'user', content: input.user }];
    } else {
      messages = validateMessages(input.messages).map((m) => ({ ...m }));
    }
    const { approve } = input;
    if (approve !== undefined && typeof approve !== 'function') throw new AgentError('INVALID_ARGUMENT', 'approve 必须是函数');
    const stepLimit = input.maxSteps ?? maxSteps;
    if (!Number.isInteger(stepLimit) || stepLimit < 1) throw new AgentError('INVALID_ARGUMENT', 'maxSteps 必须是正整数');
    return loop({ messages, trace: [], startStep: 1, stepLimit, approve });

}

async function resumeImpl(__ctx, paused, { approve, maxSteps: nextMaxSteps } = {}) {
  const { executeBatch, loop, resume } = __ctx;

    if (!paused || typeof paused !== 'object' || paused.status !== 'awaiting_approval' || !Array.isArray(paused.messages) || !Array.isArray(paused.trace) || !Number.isInteger(paused.steps)) {
      throw new AgentError('INVALID_ARGUMENT', 'resume 需要 awaiting_approval 状态的挂起结果');
    }
    if (typeof approve !== 'function') throw new AgentError('INVALID_ARGUMENT', 'resume 必须提供 approve 函数');
    const stepLimit = nextMaxSteps ?? paused.stepLimit ?? maxSteps;
    if (!Number.isInteger(stepLimit) || stepLimit < 1) throw new AgentError('INVALID_ARGUMENT', 'maxSteps 必须是正整数');
    const messages = paused.messages.map((m) => ({ ...m }));
    const last = messages.at(-1);
    if (!last || last.role !== 'assistant' || !Array.isArray(last.toolCalls) || last.toolCalls.length === 0) {
      throw new AgentError('INVALID_ARGUMENT', '挂起结果的消息末尾缺少待审批的工具调用批次');
    }
    const trace = paused.trace.map((t) => ({ ...t }));
    if (paused.steps < stepLimit) {
      const records = await executeBatch(last.toolCalls, paused.steps, approve, messages);
      trace.push(...records);
    } else {
      return { status: 'max_steps', messages, steps: stepLimit, stepLimit, trace };
    }
    return loop({ messages, trace, startStep: paused.steps + 1, stepLimit, approve });

}

export function createAgentRunner({ model, tools, maxSteps = 8, maxToolResultChars = DEFAULT_MAX_TOOL_RESULT_CHARS } = {}) {
  const __ctx = {};
  if (!model || typeof model.chat !== 'function') throw new AgentError('INVALID_ARGUMENT', 'runner 需要 model.chat 函数');
  if (!tools || typeof tools.definitions !== 'function' || typeof tools.get !== 'function' || typeof tools.execute !== 'function') {
    throw new AgentError('INVALID_ARGUMENT', 'runner 需要 tools（definitions/get/execute）');
  }
  if (!Number.isInteger(maxSteps) || maxSteps < 1) throw new AgentError('INVALID_ARGUMENT', `maxSteps 必须是正整数：${String(maxSteps)}`);
  if (!Number.isInteger(maxToolResultChars) || maxToolResultChars < 1) throw new AgentError('INVALID_ARGUMENT', 'maxToolResultChars 必须是正整数');

  /** 执行一批工具调用（已追加 assistant 消息之后调用）：逐个执行并追加 tool 结果消息，返回本次 trace 记录。 */
  const executeBatch = (...args) => executeBatchImpl(__ctx, ...args);

  /** 主循环：从 startStep 跑到 stepLimit。 */
  const loop = (...args) => loopImpl(__ctx, ...args);

  /**
   * @param {{ messages?: any[], user?: string, approve?: Function, maxSteps?: number }} input
   * approve 由调用方按需提供：(call:{id,name,arguments}, context:{step,tool}) => boolean | Promise<boolean>
   */
  const run = (...args) => runImpl(__ctx, ...args);

  /**
   * 从 awaiting_approval 挂起状态继续：执行挂起批次（此时必须提供 approve 函数处理审批），再继续循环。
   * @param {{ status: string, messages: any[], steps: number, stepLimit?: number, trace: any[] }} paused
   * @param {{ approve: Function, maxSteps?: number }} options
   */
  const resume = (...args) => resumeImpl(__ctx, ...args);

  Object.assign(__ctx, { model, tools, maxSteps, maxToolResultChars, executeBatch, loop, run, resume });
  return Object.freeze({ run, resume, maxSteps });
}
