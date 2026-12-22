/**
 * G05 检索增强层 · 内存向量库（upsert/get/delete/search，元数据过滤，确定性排序）
 * 接口形状可替换为真实向量数据库适配器（Milvus/pgvector/Qdrant 等）。
 */
import { RagError } from './errors.mjs';
import { cosineSimilarity } from './embedder.mjs';

function validateVector(vec, expectedDims) {
  if (!Array.isArray(vec) || vec.length === 0) throw new RagError('EMBEDDING_INVALID', '嵌入结果必须是非空数值数组');
  if (expectedDims !== undefined && vec.length !== expectedDims) {
    throw new RagError('EMBEDDING_DIM_MISMATCH', `向量维度不一致：期望 ${expectedDims}，收到 ${vec.length}`);
  }
  for (const v of vec) {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new RagError('EMBEDDING_INVALID', '向量元素必须是有限数值');
  }
  return vec;
}

function matchesFilter(metadata, filter) {
  if (filter === undefined) return true;
  if (typeof filter === 'function') return Boolean(filter(metadata));
  if (filter && typeof filter === 'object' && !Array.isArray(filter)) {
    return Object.entries(filter).every(([k, v]) => metadata?.[k] === v);
  }
  throw new RagError('INVALID_ARGUMENT', 'filter 必须是对象或函数');
}

/**
 * @param {{ embedder: { embed: Function, dimensions?: number }, now?: () => number }} config
 */
export function createVectorStore({ embedder, now = Date.now } = {}) {
  if (!embedder || typeof embedder.embed !== 'function') throw new RagError('INVALID_ARGUMENT', 'vector store 需要 embedder.embed');
  if (typeof now !== 'function') throw new RagError('INVALID_ARGUMENT', 'now 必须是函数');
  const docs = new Map(); // id → { id, text, metadata, vector, updatedAt }
  let dimensions = embedder.dimensions;

  function embedText(text) {
    const vec = embedder.embed(text);
    return validateVector(vec, dimensions);
  }

  function add(id, { text, metadata = {} } = {}) {
    if (typeof id !== 'string' || id.trim() === '') throw new RagError('INVALID_ARGUMENT', 'id 必须是非空字符串');
    if (typeof text !== 'string' || text.trim() === '') throw new RagError('INVALID_ARGUMENT', 'text 必须是非空字符串');
    if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) throw new RagError('INVALID_ARGUMENT', 'metadata 必须是对象');
    const vec = embedText(text);
    if (dimensions === undefined) dimensions = vec.length;
    const entry = { id, text, metadata: structuredClone(metadata), vector: [...vec], updatedAt: now() };
    docs.set(id, entry);
    return { id, dimensions: vec.length, updatedAt: entry.updatedAt };
  }

  function get(id) {
    const entry = docs.get(id);
    if (!entry) return null;
    return { id: entry.id, text: entry.text, metadata: structuredClone(entry.metadata), vector: [...entry.vector], updatedAt: entry.updatedAt };
  }

  function remove(id) {
    return docs.delete(id);
  }

  /**
   * 检索：query 可为字符串（用 embedder 向量化）或已算好的向量；返回按相似度降序（同分按 id 升序）。
   */
  function search(query, { topK = 5, minScore = -Infinity, filter } = {}) {
    if (!Number.isInteger(topK) || topK < 1) throw new RagError('INVALID_ARGUMENT', `topK 必须是正整数：${String(topK)}`);
    if (typeof minScore !== 'number' || Number.isNaN(minScore)) throw new RagError('INVALID_ARGUMENT', 'minScore 必须是数值');
    let queryVec;
    if (typeof query === 'string') {
      if (query.trim() === '') throw new RagError('INVALID_ARGUMENT', 'query 必须是非空字符串');
      queryVec = embedText(query);
    } else {
      queryVec = validateVector(query, dimensions);
    }
    const rows = [];
    for (const entry of docs.values()) {
      if (!matchesFilter(entry.metadata, filter)) continue;
      const score = cosineSimilarity(queryVec, entry.vector);
      if (score < minScore) continue;
      rows.push({ id: entry.id, text: entry.text, metadata: structuredClone(entry.metadata), score });
    }
    rows.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return rows.slice(0, topK);
  }

  return Object.freeze({
    add,
    get,
    delete: remove,
    search,
    size: () => docs.size,
    dimensions: () => dimensions,
    clear: () => docs.clear(),
  });
}
