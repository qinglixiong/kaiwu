/**
 * G04 提示与上下文层 · 记忆存储（按作用域：记住/召回/遗忘，关键词+近期+重要度打分，容量裁剪）
 * 层内标准：J_governance/J02_docs/层内结构/G04_提示与上下文层层内结构标准.md
 */
import { PromptError } from './errors.mjs';

const CJK = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]/;

/** 轻量分词：英文/数字小写词 + CJK 单字与二元组（与 E07 思路同口径，本层独立实现不跨层依赖）。 */
export function tokenizeForMatch(text) {
  const out = [];
  const lower = String(text).toLowerCase();
  const wordRe = /[a-z0-9_]+/g;
  for (const m of lower.matchAll(wordRe)) out.push(m[0]);
  const cjkRuns = lower.match(/[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g) ?? [];
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length; i += 1) {
      out.push(run[i]);
      if (i + 1 < run.length) out.push(run.slice(i, i + 2));
    }
  }
  return out;
}

/**
 * @param {{ now?: () => number, maxItemsPerScope?: number }} deps
 */
function pruneMemoryList(list, maxItemsPerScope) {
  if (list.length <= maxItemsPerScope) return;
  // 淘汰顺序：重要度低的先淘汰，同重要度淘汰更早的
  const sorted = [...list].sort((a, b) => a.importance - b.importance || a.createdAt - b.createdAt);
  const remove = new Set(sorted.slice(0, list.length - maxItemsPerScope).map((i) => i.id));
  const kept = list.filter((i) => !remove.has(i.id));
  list.length = 0;
  list.push(...kept);
}

function scoreMemoryItem(item, queryTokens, time) {
  let score = item.importance * 0.1;
  if (queryTokens.size > 0) {
    const itemTokens = new Set(tokenizeForMatch(`${item.content} ${item.tags.join(' ')}`));
    let overlap = 0;
    for (const tok of queryTokens) if (itemTokens.has(tok)) overlap += 1;
    score += (overlap / queryTokens.size) * 2;
  }
  const ageHours = Math.max(0, time - item.createdAt) / 3600000;
  score += 1 / (1 + ageHours); // 越新越靠前（注入时钟保证确定性）
  return Math.round(score * 1e6) / 1e6;
}

function recallMemories({ scopes, now }, scope, { query = '', tags = [], limit = 5 } = {}) {
  requireMemoryScope(scope);
  if (typeof query !== 'string') throw new PromptError('INVALID_ARGUMENT', 'query 必须是字符串');
  if (!Array.isArray(tags)) throw new PromptError('INVALID_ARGUMENT', 'tags 必须是数组');
  if (!Number.isInteger(limit) || limit < 1) throw new PromptError('INVALID_ARGUMENT', `limit 必须是正整数：${String(limit)}`);
  const list = scopes.get(scope) ?? [];
  const queryTokens = new Set(tokenizeForMatch(query));
  const time = now();
  const rows = [];
  for (const item of list) {
    if (tags.some((tag) => !item.tags.includes(tag))) continue;
    rows.push({ item, score: scoreMemoryItem(item, queryTokens, time) });
  }
  rows.sort((a, b) => b.score - a.score || b.item.createdAt - a.item.createdAt || (a.item.id < b.item.id ? -1 : 1));
  return rows.slice(0, limit).map((r) => ({ ...r.item, tags: [...r.item.tags], score: r.score }));
}

function requireMemoryScope(scope) {
  if (typeof scope !== 'string' || scope.trim() === '') throw new PromptError('INVALID_ARGUMENT', 'scope 必须是非空字符串');
  return scope;
}

export function createMemoryStore({ now = Date.now, maxItemsPerScope = 100 } = {}) {
  if (typeof now !== 'function') throw new PromptError('INVALID_ARGUMENT', 'now 必须是函数');
  if (!Number.isInteger(maxItemsPerScope) || maxItemsPerScope < 1) {
    throw new PromptError('INVALID_ARGUMENT', `maxItemsPerScope 必须是正整数：${String(maxItemsPerScope)}`);
  }
  const scopes = new Map(); // scope → item[]
  let sequence = 0;

  function bucket(scope) {
    let list = scopes.get(scope);
    if (!list) {
      list = [];
      scopes.set(scope, list);
    }
    return list;
  }

  const prune = (list) => pruneMemoryList(list, maxItemsPerScope);

  function remember(scope, { content, tags = [], importance = 1 } = {}) {
    requireMemoryScope(scope);
    if (typeof content !== 'string' || content.trim() === '') throw new PromptError('INVALID_ARGUMENT', 'content 必须是非空字符串');
    if (!Array.isArray(tags) || tags.some((t) => typeof t !== 'string' || t.trim() === '')) {
      throw new PromptError('INVALID_ARGUMENT', 'tags 必须是非空字符串数组');
    }
    if (typeof importance !== 'number' || !Number.isFinite(importance) || importance < 0 || importance > 10) {
      throw new PromptError('INVALID_ARGUMENT', `importance 必须在 0..10 之间：${String(importance)}`);
    }
    const item = {
      id: `mem-${now().toString(36)}-${++sequence}`,
      content,
      tags: [...new Set(tags)],
      importance,
      createdAt: now(),
    };
    const list = bucket(scope); list.push(item); prune(list);
    return { ...item, tags: [...item.tags] };
  }

  function clone(item, score) {
    return {
      id: item.id, content: item.content, tags: [...item.tags], importance: item.importance, createdAt: item.createdAt,
      ...(score !== undefined ? { score } : {}),
    };
  }

  /** 召回：按 tags 过滤（需全部命中）+ 关键词重合度 + 重要度 + 时间衰减综合打分。 */
  function recall(scope, opts = {}) {
    return recallMemories({ scopes, now }, scope, opts);
  }

  function list(scope) {
    requireMemoryScope(scope);
    return (scopes.get(scope) ?? []).map((i) => clone(i));
  }

  function forget(scope, id) {
    requireMemoryScope(scope);
    const list = scopes.get(scope);
    if (!list) return false;
    const idx = list.findIndex((i) => i.id === id);
    if (idx < 0) return false;
    list.splice(idx, 1);
    return true;
  }

  function clear(scope) {
    requireMemoryScope(scope);
    return scopes.delete(scope);
  }

  function size(scope) {
    requireMemoryScope(scope);
    return (scopes.get(scope) ?? []).length;
  }

  return Object.freeze({ remember, recall, list, forget, clear, size });
}
