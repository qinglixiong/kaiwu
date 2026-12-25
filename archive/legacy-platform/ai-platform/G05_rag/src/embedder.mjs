/**
 * G05 检索增强层 · 确定性本地嵌入器（特征哈希）与余弦相似度
 * 权威来源：OpenAI Vector embeddings（向量近似近邻、余弦相似度；输出向量 L2 归一化后点积等价余弦）。
 * 说明：本嵌入器是零依赖参考实现（英文词 + CJK 单字/二元组 → 64 位 FNV 哈希分桶 → 符号哈希 → L2 归一化），
 *       用于离线/测试与最小可用；生产以真实嵌入供应商替换同接口 `{ dimensions, embed, embedBatch }`。
 */
import { RagError } from './errors.mjs';

const CJK_RUN = /[\u3400-\u9fff\u3040-\u30ff\uac00-\ud7af]+/g;

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 英文/数字小写词 + CJK 单字与二元组。 */
export function embedTokens(text) {
  const lower = String(text).toLowerCase();
  const tokens = [];
  for (const m of lower.matchAll(/[a-z0-9_]+/g)) tokens.push(m[0]);
  for (const run of lower.match(CJK_RUN) ?? []) {
    for (let i = 0; i < run.length; i += 1) {
      tokens.push(run[i]);
      if (i + 1 < run.length) tokens.push(run.slice(i, i + 2));
    }
  }
  return tokens;
}

export function createHashingEmbedder({ dimensions = 256 } = {}) {
  if (!Number.isInteger(dimensions) || dimensions < 8 || dimensions > 65536) {
    throw new RagError('INVALID_ARGUMENT', `dimensions 必须是 8..65536 的整数：${String(dimensions)}`);
  }
  function embed(text) {
    if (typeof text !== 'string') throw new RagError('INVALID_ARGUMENT', 'embed 需要字符串');
    const vec = new Array(dimensions).fill(0);
    const tokens = embedTokens(text);
    for (const tok of tokens) {
      const h = fnv1a(tok);
      const bucket = h % dimensions;
      const sign = (Math.floor(h / dimensions) & 1) === 0 ? 1 : -1;
      vec[bucket] += sign;
    }
    let norm = 0;
    for (const v of vec) norm += v * v;
    norm = Math.sqrt(norm);
    if (norm > 0) {
      for (let i = 0; i < dimensions; i += 1) vec[i] = Math.round((vec[i] / norm) * 1e12) / 1e12;
    }
    return vec;
  }
  function embedBatch(texts) {
    if (!Array.isArray(texts)) throw new RagError('INVALID_ARGUMENT', 'embedBatch 需要字符串数组');
    return texts.map((t) => embed(t));
  }
  return Object.freeze({ dimensions, embed, embedBatch });
}

/** 余弦相似度：同维度有限数值向量；零向量返回 0。 */
export function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) throw new RagError('EMBEDDING_INVALID', '余弦相似度需要两个向量数组');
  if (a.length !== b.length) throw new RagError('EMBEDDING_DIM_MISMATCH', `向量维度不一致：${a.length} vs ${b.length}`);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i];
    const y = b[i];
    if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
      throw new RagError('EMBEDDING_INVALID', '向量元素必须是有限数值');
    }
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return Math.round((dot / Math.sqrt(na * nb)) * 1e9) / 1e9;
}
