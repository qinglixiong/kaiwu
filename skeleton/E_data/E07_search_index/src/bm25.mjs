/**
 * E07 搜索索引层 · BM25 打分（纯函数）
 * 公式（Lucene BM25Similarity 同族，非负 IDF 变体）：
 *   idf(t) = ln(1 + (N - df + 0.5) / (df + 0.5))
 *   score(t,d) = idf(t) * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * dl / avgdl))
 * Lucene 默认 k1=1.2、b=0.75（见 docs 权威来源）。tf>0 时 tf 增大带来饱和；短字段 dl 小得分更高。
 */

export function idf(docCount, df) {
  if (!Number.isFinite(docCount) || !Number.isFinite(df) || docCount < 0 || df < 0 || df > docCount) {
    throw new RangeError(`idf 参数不合法：N=${docCount}, df=${df}`);
  }
  return Math.log(1 + (docCount - df + 0.5) / (df + 0.5));
}

export function bm25TermScore({ tf, dl, avgdl, docCount, df, k1 = 1.2, b = 0.75 }) {
  if (tf <= 0) return 0;
  if (avgdl <= 0) return 0;
  const norm = 1 - b + b * (dl / avgdl);
  return idf(docCount, df) * ((tf * (k1 + 1)) / (tf + k1 * norm));
}
