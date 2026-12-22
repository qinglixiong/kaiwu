/**
 * E07 搜索索引层 · 内存倒排索引 + BM25 检索
 * 层内标准：governance/J02_docs/层内结构/E07_搜索索引层层内结构标准.md
 *
 * 能力：多字段倒排索引、BM25 排序（k1/b 可调）、字段权重 boost、过滤、分页、
 * 精确/前缀/模糊（有界编辑距离）匹配、AND/OR 组合、增删改（upsert 先清旧词项）、统计。
 * 对标：Lucene/Elasticsearch BM25Similarity、Tantivy/MiniSearch（库式内存倒排 + 增量索引）。
 */
import { bm25TermScore } from './bm25.mjs';
import { boundedLevenshtein, normalizeText, tokenize } from './tokenizer.mjs';

export class SearchIndexError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'SearchIndexError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

function fieldValue(doc, field) {
  const v = doc?.[field];
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  return '';
}

function docKey(value) {
  if (typeof value === 'string' && value.trim() !== '') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  throw new SearchIndexError('DOCUMENT_ID_MISSING', `文档缺少合法主键（字符串或有限数字）：${String(value)}`);
}

/**
 * @param {{
 *   fields: string[],
 *   boost?: Record<string, number>,
 *   idField?: string,
 *   k1?: number,
 *   b?: number,
 *   tokenizer?: (text: string) => string[],
 *   fuzzyMaxDistance?: number,
 * }} options
 */
function indexDocImpl(__ctx, id, doc, rawDoc) {
  const { tokenizer, fieldList, postings, vocab, docs, totalLen, add } = __ctx;

    const lengths = {};
    for (const field of fieldList) {
      const tokens = tokenizer(fieldValue(doc, field));
      lengths[field] = tokens.length;
      totalLen.set(field, totalLen.get(field) + tokens.length);
      const fieldPostings = postings.get(field);
      const fieldVocab = vocab.get(field);
      for (const token of tokens) {
        let byId = fieldPostings.get(token);
        if (!byId) {
          byId = new Map();
          fieldPostings.set(token, byId);
          fieldVocab.add(token);
        }
        byId.set(id, (byId.get(id) ?? 0) + 1);
      }
    }
    docs.set(id, { id, doc: rawDoc, lengths });

}

function deindexDocImpl(__ctx, id) {
  const { tokenizer, fieldList, postings, vocab, docs, totalLen } = __ctx;

    const entry = docs.get(id);
    if (!entry) return false;
    // 用原始 doc 重新分词得到旧词项（与索引时同一分词器，确定性）
    for (const field of fieldList) {
      const tokens = tokenizer(fieldValue(entry.doc, field));
      totalLen.set(field, totalLen.get(field) - tokens.length);
      const fieldPostings = postings.get(field);
      const fieldVocab = vocab.get(field);
      for (const token of new Set(tokens)) {
        const byId = fieldPostings.get(token);
        if (!byId) continue;
        byId.delete(id);
        if (byId.size === 0) {
          fieldPostings.delete(token);
          fieldVocab.delete(token);
        }
      }
    }
    docs.delete(id);
    return true;

}

function upsertImpl(__ctx, doc) {
  const { idField, docs, indexDoc, deindexDoc, has } = __ctx;

    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
      throw new SearchIndexError('DOCUMENT_INVALID', '文档必须是对象');
    }
    const id = docKey(doc[idField]);
    const existed = docs.has(id);
    if (existed) deindexDoc(id);
    indexDoc(id, doc, structuredClone(doc));
    return { id, replaced: existed };

}

function addImpl(__ctx, doc) {
  const { upsert } = __ctx;

    return upsert(doc);

}

function addAllImpl(__ctx, list) {
  const { upsert, addAll } = __ctx;

    if (!Array.isArray(list)) throw new SearchIndexError('DOCUMENTS_INVALID', 'addAll 需要文档数组');
    let n = 0;
    for (const doc of list) {
      upsert(doc);
      n += 1;
    }
    return n;

}

function removeImpl(__ctx, id) {
  const { deindexDoc } = __ctx;

    return deindexDoc(docKey(id));

}

function hasImpl(__ctx, id) {
  const { docs, has } = __ctx;

    try { return docs.has(docKey(id)); } catch { return false; }

}

function expandTokenImpl(__ctx, field, term, { prefix, fuzzy }) {
  const { fuzzyMaxDistance, postings, vocab, add, has } = __ctx;

    const found = new Set();
    const fieldPostings = postings.get(field);
    if (fieldPostings.has(term)) found.add(term);
    if (prefix) {
      for (const token of vocab.get(field)) {
        if (token.startsWith(term)) found.add(token);
      }
    }
    if (fuzzy) {
      for (const token of vocab.get(field)) {
        if (found.has(token)) continue;
        if (boundedLevenshtein(term, token, fuzzyMaxDistance) <= fuzzyMaxDistance) found.add(token);
      }
    }
    return found;

}

function searchImpl(__ctx, query, options = {}) {
  const { boost, k1, b, tokenizer, fieldList, postings, docs, totalLen, add, expandToken } = __ctx;

    const { fields: queryFields, limit = 10, offset = 0, filter, prefix = false, fuzzy = false, operator = 'or' } = options;
    if (!['or', 'and'].includes(operator)) {
      throw new SearchIndexError('OPERATOR_INVALID', `operator 只支持 or/and：${String(operator)}`);
    }
    if (!Number.isInteger(limit) || limit < 0 || !Number.isInteger(offset) || offset < 0) {
      throw new SearchIndexError('PAGING_INVALID', 'limit/offset 必须是 >=0 的整数');
    }
    if (filter !== undefined && typeof filter !== 'function') {
      throw new SearchIndexError('FILTER_INVALID', 'filter 必须是函数');
    }
    const targetFields = queryFields === undefined ? fieldList : queryFields;
    if (!Array.isArray(targetFields) || targetFields.some((f) => !fieldList.includes(f))) {
      throw new SearchIndexError('FIELD_UNKNOWN', `检索字段不在索引声明中：${JSON.stringify(queryFields)}`);
    }
    const rawTokens = tokenizer(normalizeText(query));
    if (rawTokens.length === 0) return { total: 0, results: [] };
    const queryTerms = [...new Set(rawTokens)];
    const N = docs.size;
    if (N === 0) return { total: 0, results: [] };

    const scores = new Map(); // id → score
    const matchedTerms = new Map(); // id → Set<term>
    for (const term of queryTerms) {
      for (const field of targetFields) {
        const fieldPostings = postings.get(field);
        const terms = expandToken(field, term, { prefix, fuzzy });
        for (const matched of terms) {
          const byId = fieldPostings.get(matched);
          if (!byId) continue;
          const df = byId.size;
          const avgdl = totalLen.get(field) / N;
          const weight = boost[field] ?? 1;
          for (const [id, tf] of byId) {
            const entry = docs.get(id);
            const dl = entry.lengths[field] ?? 0;
            const s = bm25TermScore({ tf, dl, avgdl, docCount: N, df, k1, b }) * weight;
            scores.set(id, (scores.get(id) ?? 0) + s);
            let set = matchedTerms.get(id);
            if (!set) { set = new Set(); matchedTerms.set(id, set); }
            set.add(term);
          }
        }
      }
    }

    const candidates = [];
    for (const [id, score] of scores) {
      if (operator === 'and' && matchedTerms.get(id).size < queryTerms.length) continue;
      const entry = docs.get(id);
      if (filter && !filter(structuredClone(entry.doc))) continue;
      candidates.push({ id, score, doc: entry.doc });
    }
    candidates.sort((a, b2) => {
      if (b2.score !== a.score) return b2.score - a.score;
      return a.id < b2.id ? -1 : a.id > b2.id ? 1 : 0;
    });
    const page = candidates.slice(offset, offset + limit).map((c) => ({ id: c.id, score: c.score, doc: structuredClone(c.doc) }));
    return { total: candidates.length, results: page };

}

function statsImpl(__ctx) {
  const { fields, fieldList, vocab, docs } = __ctx;

    let terms = 0;
    for (const field of fieldList) terms += vocab.get(field).size;
    return { docs: docs.size, terms, fields: [...fieldList] };

}

function clearImpl(__ctx) {
  const { fieldList, postings, vocab, docs, totalLen, clear } = __ctx;

    for (const field of fieldList) {
      postings.get(field).clear();
      vocab.get(field).clear();
      totalLen.set(field, 0);
    }
    docs.clear();

}

export function createSearchIndex({
  fields,
  boost = {},
  idField = 'id',
  k1 = 1.2,
  b = 0.75,
  tokenizer = tokenize,
  fuzzyMaxDistance = 1,
} = {}) {
  const __ctx = {};
  if (!Array.isArray(fields) || fields.length === 0 || fields.some((f) => typeof f !== 'string' || !f.trim())) {
    throw new SearchIndexError('FIELDS_REQUIRED', 'fields 必须是非空字段名数组');
  }
  if (!(k1 >= 0) || !(b >= 0 && b <= 1)) {
    throw new SearchIndexError('BM25_PARAMS_INVALID', `BM25 参数不合法：k1=${String(k1)}（>=0），b=${String(b)}（0..1）`);
  }
  if (typeof tokenizer !== 'function') {
    throw new SearchIndexError('TOKENIZER_INVALID', 'tokenizer 必须是函数');
  }
  for (const f of Object.keys(boost)) {
    if (!fields.includes(f)) throw new SearchIndexError('BOOST_FIELD_UNKNOWN', `boost 指定了未声明字段：${f}`);
    if (!(boost[f] > 0)) throw new SearchIndexError('BOOST_INVALID', `boost.${f} 必须是正数`);
  }

  const fieldList = Object.freeze([...new Set(fields)]);
  const postings = new Map(fieldList.map((f) => [f, new Map()])); // field → token → Map<id, tf>
  const vocab = new Map(fieldList.map((f) => [f, new Set()]));
  const docs = new Map(); // id → { id, doc, lengths: { field: n } }
  const totalLen = new Map(fieldList.map((f) => [f, 0]));

  const indexDoc = (...args) => indexDocImpl(__ctx, ...args);

  const deindexDoc = (...args) => deindexDocImpl(__ctx, ...args);

  /** 新增或整体替换一篇文档（同 id 先删旧词项再加新词项）。 */
  const upsert = (...args) => upsertImpl(__ctx, ...args);

  /** 新增文档（同 id 已存在则整体替换，与 upsert 同义）。 */
  const add = (...args) => addImpl(__ctx, ...args);

  const addAll = (...args) => addAllImpl(__ctx, ...args);

  const remove = (...args) => removeImpl(__ctx, ...args);

  const has = (...args) => hasImpl(__ctx, ...args);

  const expandToken = (...args) => expandTokenImpl(__ctx, ...args);

  /**
   * 检索。
   * @param {string} query
   * @param {{ fields?: string[], limit?: number, offset?: number, filter?: (doc: object) => boolean, prefix?: boolean, fuzzy?: boolean, operator?: 'or'|'and' }} options
   * @returns {{ total: number, results: Array<{ id: string, score: number, doc: object }> }}
   */
  const search = (...args) => searchImpl(__ctx, ...args);

  const stats = (...args) => statsImpl(__ctx, ...args);

  const clear = (...args) => clearImpl(__ctx, ...args);

  Object.assign(__ctx, { fields, boost, idField, k1, b, tokenizer, fuzzyMaxDistance, fieldList, postings, vocab, docs, totalLen, indexDoc, deindexDoc, upsert, add, addAll, remove, has, expandToken, search, stats, clear });
  return Object.freeze({
    fields: fieldList,
    get size() { return docs.size; },
    add,
    addAll,
    upsert,
    remove,
    has,
    search,
    stats,
    clear,
  });
}
