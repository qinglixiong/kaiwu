/**
 * G04 提示与上下文层 · 上下文装配与 token 预算
 * 权威来源：OpenAI Prompting / Prompt caching（稳定前缀放最前，动态内容靠后）；LangChain 语义检索（按相关度截断防稀释上下文）。
 * 预算策略：system 与 user 必留；其余按 检索资料(按相关度) → 记忆 → 历史(保留最近连续后缀) 顺序尝试装入；
 *           装不下时丢弃并记录 dropped，保证 usedTokens ≤ maxTokens；必留部分超预算直接抛 CONTEXT_OVERFLOW。
 */
import { PromptError } from './errors.mjs';
import { assertMessages } from './template.mjs';

const CJK_RE = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/g;
const PER_MESSAGE_OVERHEAD = 4;

/** 确定性 token 估算：CJK 字符按 1 token/字，其余字符按 4 字符/token 向上取整（近似值，生产可注入真实 tokenizer）。 */
export function estimateTokens(text) {
  if (typeof text !== 'string') throw new PromptError('INVALID_ARGUMENT', 'estimateTokens 需要字符串');
  if (text === '') return 0;
  const cjk = text.match(CJK_RE)?.length ?? 0;
  const other = text.length - cjk;
  return cjk + Math.ceil(other / 4);
}

function asItem(x, index) {
  if (typeof x === 'string') return { content: x, score: 0, index };
  if (x && typeof x === 'object' && typeof x.content === 'string') {
    return { content: x.content, score: typeof x.score === 'number' ? x.score : 0, index };
  }
  throw new PromptError('INVALID_ARGUMENT', '上下文条目必须是字符串或 { content, score? }');
}

/**
 * @param {{ countTokens?: (text: string) => number, system?: string, maxTokens?: number }} config
 */
function validateBuildInput({ user, baseSystem, memories, retrieved, history }) {
  if (typeof user !== 'string' || user.trim() === '') throw new PromptError('INVALID_ARGUMENT', 'user 必须是非空字符串');
  if (baseSystem !== undefined && typeof baseSystem !== 'string') throw new PromptError('INVALID_ARGUMENT', 'system 必须是字符串');
  if (!Array.isArray(memories) || !Array.isArray(retrieved) || !Array.isArray(history)) {
    throw new PromptError('INVALID_ARGUMENT', 'memories/retrieved/history 必须是数组');
  }
  assertMessages(history);
}

function buildSystemContent(baseSystem, memories, retrieved) {
  const parts = [];
  if (baseSystem !== undefined) parts.push(baseSystem);
  if (memories.length > 0) parts.push(`[记忆]\n${memories.map((m) => `- ${m.content}`).join('\n')}`);
  if (retrieved.length > 0) parts.push(`[检索资料]\n${retrieved.map((m, i) => `[${i + 1}] ${m.content}`).join('\n')}`);
  return parts.length > 0 ? parts.join('\n\n') : undefined;
}

function keepRecentHistory({ history, keptHistory, dropped, totalTokens, maxTokens }) {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    keptHistory.unshift(history[i]);
    if (totalTokens() > maxTokens) {
      keptHistory.shift();
      for (let j = i; j >= 0; j -= 1) dropped.push({ source: 'history', index: j });
      break;
    }
  }
}

function messageTokens(countTokens, content) { return countTokens(content) + PER_MESSAGE_OVERHEAD; }

function validateContextConfig({ countTokens, system, maxTokens }) {
  if (typeof countTokens !== 'function') throw new PromptError('INVALID_ARGUMENT', 'countTokens 必须是函数');
  if (system !== undefined && (typeof system !== 'string' || system.trim() === '')) throw new PromptError('INVALID_ARGUMENT', 'system 必须是非空字符串');
  if (!Number.isInteger(maxTokens) || maxTokens < 1) throw new PromptError('INVALID_ARGUMENT', `maxTokens 必须是正整数：${String(maxTokens)}`);
}

export function createContextBuilder({ countTokens = estimateTokens, system, maxTokens = 4096 } = {}) {
  validateContextConfig({ countTokens, system, maxTokens });


  /**
   * @param {{
   *   system?: string,
   *   memories?: Array<string|{content:string}>,
   *   retrieved?: Array<string|{content:string,score?:number}>,
   *   history?: Array<{role:string,content:string}>,
   *   user: string,
   * }} input
   */
  function build(input = {}) {
    const { system: callSystem, memories = [], retrieved = [], history = [], user } = input;
    const baseSystem = callSystem ?? system;
    validateBuildInput({ user, baseSystem, memories, retrieved, history });

    const userTokens = messageTokens(countTokens, user);
    const baseSystemTokens = baseSystem !== undefined ? messageTokens(countTokens, baseSystem) : 0;
    if (userTokens + baseSystemTokens > maxTokens) {
      throw new PromptError('CONTEXT_OVERFLOW', `必留的 system+user 已超过预算 ${maxTokens}（需要 ${userTokens + baseSystemTokens}）`, { maxTokens });
    }

    const keptRetrieved = [];
    const keptMemories = [];
    const keptHistory = [];
    const dropped = [];
    const totalTokens = () => {
      const sys = buildSystemContent(baseSystem, keptMemories, keptRetrieved);
      const sysTokens = sys !== undefined ? messageTokens(countTokens, sys) : 0;
      const histTokens = keptHistory.reduce((sum, m) => sum + messageTokens(countTokens, m.content), 0);
      return sysTokens + histTokens + userTokens;
    };

    // 1) 检索资料：按 score 降序（同分保持原序）尽量装入
    const retrievedItems = retrieved.map((x, i) => asItem(x, i)).sort((a, b) => b.score - a.score || a.index - b.index);
    for (const item of retrievedItems) {
      keptRetrieved.push(item);
      if (totalTokens() > maxTokens) {
        keptRetrieved.pop();
        dropped.push({ source: 'retrieved', index: item.index });
      }
    }

    // 2) 记忆：按给定顺序尽量装入（通常已是 recall 排序结果）
    for (let i = 0; i < memories.length; i += 1) {
      const item = asItem(memories[i], i);
      keptMemories.push(item);
      if (totalTokens() > maxTokens) {
        keptMemories.pop();
        dropped.push({ source: 'memory', index: i });
      }
    }

    // 3) 历史：保留最近的连续后缀（从新往旧装入，遇到装不下即停，更旧的都算丢弃）
    keepRecentHistory({ history, keptHistory, dropped, totalTokens, maxTokens });

    const systemContent = buildSystemContent(baseSystem, keptMemories, keptRetrieved);
    const messages = [];
    if (systemContent !== undefined) messages.push({ role: 'system', content: systemContent });
    for (const m of keptHistory) messages.push({ role: m.role, content: m.content });
    messages.push({ role: 'user', content: user });

    const usedTokens = totalTokens();
    if (usedTokens > maxTokens) {
      throw new PromptError('CONTEXT_OVERFLOW', `装配结果 ${usedTokens} 超过预算 ${maxTokens}`);
    }
    return {
      messages,
      usedTokens,
      budget: maxTokens,
      remaining: maxTokens - usedTokens,
      dropped,
      included: { memory: keptMemories.length, retrieved: keptRetrieved.length, history: keptHistory.length },
    };
  }

  return Object.freeze({ build, countTokens, maxTokens });
}
