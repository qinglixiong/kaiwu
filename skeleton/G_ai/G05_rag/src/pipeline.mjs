/**
 * G05 检索增强层 · RAG 管道（入库切块 → 检索 → 组装带引用的上下文）
 * 权威来源：Lewis et al. 2020 RAG（参数化记忆 + 非参数化稠密向量索引检索增强生成）；OpenAI Embeddings 指南（余弦相似度排序）。
 */
import { RagError } from './errors.mjs';
import { chunkText } from './chunk.mjs';

function asPositiveInt(value, fallback, name) {
  const v = value ?? fallback;
  if (!Number.isInteger(v) || v < 1) throw new RagError('INVALID_ARGUMENT', `${name} 必须是正整数：${String(v)}`);
  return v;
}

/**
 * @param {{
 *   store: { add: Function, delete: Function, search: Function },
 *   maxChars?: number,
 *   overlap?: number,
 *   topK?: number,
 *   minScore?: number,
 *   maxContextChars?: number,
 * }} config
 */
function assembleRagContext({ query, results, budget }) {
  const used = [];
  const skipped = [];
  // 估算装配后长度：[n] + 空格 + 文本，块间两个换行
  let length = 0;
  for (const r of results) {
    const marker = `[${used.length + 1}] `;
    const addition = (used.length > 0 ? 2 : 0) + marker.length + r.text.length;
    if (length + addition > budget) {
      skipped.push(r.id);
      continue;
    }
    used.push(r);
    length += addition;
  }
  const context = used.map((r, i) => `[${i + 1}] ${r.text}`).join('\n\n');
  const citations = used.map((r, i) => ({
    marker: `[${i + 1}]`,
    chunkId: r.id,
    docId: r.docId,
    chunkIndex: r.chunkIndex,
    score: r.score,
  }));
  return { query, context, citations, used: used.length, skipped, results: used };
}

export function createRagPipeline(config = {}) {
  const { store, maxChars = 500, overlap = 50 } = config;
  if (!store || typeof store.add !== 'function' || typeof store.delete !== 'function' || typeof store.search !== 'function') {
    throw new RagError('INVALID_ARGUMENT', 'pipeline 需要 store（add/delete/search）');
  }
  chunkText('', { maxChars, overlap }); // 复用切块参数校验
  const defaultTopK = asPositiveInt(config.topK, 5, 'topK');
  const defaultMinScore = config.minScore ?? 0;
  if (typeof defaultMinScore !== 'number' || Number.isNaN(defaultMinScore)) throw new RagError('INVALID_ARGUMENT', 'minScore 必须是数值');
  const defaultMaxContextChars = asPositiveInt(config.maxContextChars, 2000, 'maxContextChars');
  const docChunks = new Map(); // docId → chunkId[]

  function requireDocId(docId) {
    if (typeof docId !== 'string' || docId.trim() === '') throw new RagError('INVALID_ARGUMENT', 'docId 必须是非空字符串');
    return docId;
  }

  /** 文档入库：切块、向量化、upsert；重复入库时清理旧块（内容变短后不残留）。 */
  function ingest(docId, text, { metadata = {} } = {}) {
    requireDocId(docId);
    if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) throw new RagError('INVALID_ARGUMENT', 'metadata 必须是对象');
    const chunks = chunkText(text, { maxChars, overlap });
    if (chunks.length === 0) throw new RagError('DOCUMENT_INVALID', `文档 ${docId} 内容为空`);
    const previous = docChunks.get(docId) ?? [];
    const ids = [];
    for (const chunk of chunks) {
      const chunkId = `${docId}#${chunk.index}`;
      store.add(chunkId, { text: chunk.text, metadata: { ...structuredClone(metadata), docId, chunkIndex: chunk.index } });
      ids.push(chunkId);
    }
    for (const oldId of previous) {
      if (!ids.includes(oldId)) store.delete(oldId);
    }
    docChunks.set(docId, ids);
    return { docId, chunks: chunks.length, ids };
  }

  function remove(docId) {
    requireDocId(docId);
    const ids = docChunks.get(docId) ?? [];
    let removed = 0;
    for (const id of ids) if (store.delete(id)) removed += 1;
    docChunks.delete(docId);
    return removed;
  }

  function retrieve(query, { topK, minScore, filter } = {}) {
    if (typeof query !== 'string' || query.trim() === '') throw new RagError('INVALID_ARGUMENT', 'query 必须是非空字符串');
    const k = asPositiveInt(topK, defaultTopK, 'topK');
    const min = minScore ?? defaultMinScore;
    if (typeof min !== 'number' || Number.isNaN(min)) throw new RagError('INVALID_ARGUMENT', 'minScore 必须是数值');
    const rows = store.search(query, { topK: k, minScore: min, ...(filter !== undefined ? { filter } : {}) });
    return {
      query,
      results: rows.map((r) => ({
        id: r.id,
        docId: r.metadata?.docId,
        chunkIndex: r.metadata?.chunkIndex,
        text: r.text,
        score: r.score,
        metadata: structuredClone(r.metadata ?? {}),
      })),
    };
  }

  /** 检索并组装上下文（带 [1][2] 引用标号；超出 maxChars 的低分结果跳过）。 */
  function buildContext(query, { topK, minScore, filter, maxChars: contextBudget } = {}) {
    const budget = asPositiveInt(contextBudget, defaultMaxContextChars, 'maxChars');
    const { results } = retrieve(query, { topK, minScore, filter });
    return assembleRagContext({ query, results, budget });
  }

  return Object.freeze({ ingest, remove, retrieve, buildContext, docs: () => [...docChunks.keys()] });
}
