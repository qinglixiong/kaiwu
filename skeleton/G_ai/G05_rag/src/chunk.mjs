/**
 * G05 检索增强层 · 文档切分（边界优先、有重叠、确定性）
 * 权威来源：LangChain RecursiveCharacterTextSplitter（优先保留段落/句子等大单位，超限再逐级下切；chunkOverlap 缓解跨块信息丢失）。
 */
import { RagError } from './errors.mjs';

const BREAK_PRIORITY = ['\n\n', '\n', '。', '！', '？', '；', '. ', '! ', '? ', '; ', '，', ', ', ' '];

function findBreak(text, maxChars) {
  const window = text.slice(0, maxChars);
  for (const sep of BREAK_PRIORITY) {
    const idx = window.lastIndexOf(sep);
    if (idx > 0) {
      const end = idx + sep.length;
      // 切出的片段不能太短（避免只剩一两个字符），至少占上限的 1/4
      if (end >= Math.floor(maxChars / 4)) return end;
    }
  }
  return maxChars;
}

function splitToFit(text, maxChars, out) {
  if (text.length <= maxChars) {
    if (text.trim() !== '') out.push(text);
    return;
  }
  const end = findBreak(text, maxChars);
  const piece = text.slice(0, end).replace(/\s+$/, '');
  if (piece.trim() !== '') out.push(piece);
  const rest = text.slice(end).replace(/^\s+/, '');
  if (rest !== '') splitToFit(rest, maxChars, out);
}

/**
 * 切分文本为块：每块长度 ≤ maxChars；相邻块之间重叠上一块尾部 overlap 个字符（上限内尽可能）。
 * @param {string} text
 * @param {{ maxChars?: number, overlap?: number }} options
 * @returns {Array<{ index: number, text: string }>}
 */
export function chunkText(text, { maxChars = 500, overlap = 50 } = {}) {
  if (typeof text !== 'string') throw new RagError('INVALID_ARGUMENT', 'chunkText 需要字符串');
  if (!Number.isInteger(maxChars) || maxChars < 1) throw new RagError('INVALID_ARGUMENT', `maxChars 必须是正整数：${String(maxChars)}`);
  if (!Number.isInteger(overlap) || overlap < 0 || overlap >= maxChars) {
    throw new RagError('INVALID_ARGUMENT', `overlap 必须在 0..maxChars-1 之间：${String(overlap)}`);
  }
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  if (normalized === '') return [];
  const pieces = [];
  splitToFit(normalized, maxChars, pieces);
  const chunks = [];
  for (let i = 0; i < pieces.length; i += 1) {
    let content = pieces[i];
    if (i > 0 && overlap > 0) {
      const tail = pieces[i - 1].slice(-overlap);
      const room = maxChars - content.length;
      if (room > 0) content = tail.slice(-room) + content;
    }
    chunks.push({ index: i, text: content });
  }
  return chunks;
}
