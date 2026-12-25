/**
 * E07 搜索索引层 · 分词器（纯函数，零依赖）
 * 规则（对标 Lucene CJK bigram / MiniSearch 分词思路）：
 *  - 文本先 NFKC 归一 + 小写；
 *  - 拉丁/数字连续串按词切分（按非字母数字字符断开）；
 *  - 汉字连续串（\p{Script=Han}）同时产出「单字 + 相邻二元组」：单字提召回（单字查询可命中），二元组提精度与排序；
 *  - 其他文字（假名/谚文等）按连续串整体出词。
 */

const HAN = /\p{Script=Han}/u;
const WORD_CHAR = /[\p{L}\p{N}]/u;

export function normalizeText(text) {
  if (typeof text !== 'string') return '';
  return text.normalize('NFKC').toLowerCase();
}

/**
 * 分词：返回 token 数组（保留重复以计词频）。
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  const source = normalizeText(text);
  if (!source) return [];
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (HAN.test(ch)) {
      let j = i;
      while (j < source.length && HAN.test(source[j])) j += 1;
      const chars = [...source.slice(i, j)];
      for (let k = 0; k < chars.length; k++) {
        tokens.push(chars[k]);
        if (k + 1 < chars.length) tokens.push(chars[k] + chars[k + 1]);
      }
      i = j;
    } else if (WORD_CHAR.test(ch)) {
      let j = i;
      while (j < source.length && WORD_CHAR.test(source[j]) && !HAN.test(source[j])) j += 1;
      tokens.push(source.slice(i, j));
      i = j;
    } else {
      i += 1;
    }
  }
  return tokens;
}

/**
 * 编辑距离（Damerau-Levenshtein 的 OSA 变体：插入/删除/替换/相邻换位各计 1）——
 * 与 Lucene fuzzy 查询的编辑距离口径一致（"prodcut"→"product" 换位算 1）。
 * @param {string} a
 * @param {string} b
 * @param {number} max 距离上限（超过直接返回 max+1）
 */
export function boundedLevenshtein(a, b, max = 1) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = a.length;
  const n = b.length;
  const d = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) d[i][0] = i;
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2][j - 2] + 1);
      }
      d[i][j] = v;
    }
  }
  return d[m][n] > max ? max + 1 : d[m][n];
}
