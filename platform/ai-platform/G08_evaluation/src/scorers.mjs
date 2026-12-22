/**
 * G08 评测与护栏层 · 内置评分器（确定性、可扩展）
 * 评分器统一形状：{ name, evaluate(sample: { input, expected, actual, metadata }) → { score: 0..1, passed: boolean, detail? } }
 * 说明：大模型评委（LLM-as-a-Judge）只需按同一形状注入（异步场景由调用方先算好分数），
 *       注意其已知偏差（位置偏差/冗长偏差/自我偏好，Zheng et al. 2023），不可作为唯一门禁。
 */
import { EvaluationError } from './errors.mjs';

const round6 = (x) => Math.round(x * 1e6) / 1e6;
const str = (x) => (x === undefined || x === null ? '' : String(x));
const CJK_RE = /[\u3400-\u9fff]/;

function toTokens(text) {
  const lower = str(text).toLowerCase();
  const tokens = [];
  for (const m of lower.matchAll(/[a-z0-9]+/g)) tokens.push(m[0]);
  for (const ch of lower) if (CJK_RE.test(ch)) tokens.push(ch);
  return tokens;
}

/** 精确匹配：默认去首尾空白、忽略大小写、忽略中文全角/半角标点差异（只做 trim + 大小写折叠）。 */
export function exactScorer({ caseSensitive = false } = {}) {
  return {
    name: 'exact',
    evaluate({ expected, actual }) {
      let a = str(actual).trim();
      let e = str(expected).trim();
      if (!caseSensitive) {
        a = a.toLowerCase();
        e = e.toLowerCase();
      }
      const ok = a === e;
      return { score: ok ? 1 : 0, passed: ok };
    },
  };
}

/** 包含匹配：expected 为字符串或字符串数组，得分为命中的比例（数组为空视为 1）。 */
export function containsScorer() {
  return {
    name: 'contains',
    evaluate({ expected, actual }) {
      const list = (Array.isArray(expected) ? expected : [expected]).map((x) => str(x).toLowerCase()).filter((x) => x !== '');
      if (list.length === 0) return { score: 1, passed: true, detail: '空期望列表' };
      const hay = str(actual).toLowerCase();
      const hits = list.filter((needle) => hay.includes(needle));
      const score = round6(hits.length / list.length);
      return { score, passed: hits.length === list.length, detail: `命中 ${hits.length}/${list.length}` };
    },
  };
}

/** 正则匹配：pattern 可为 RegExp 或字符串（配 flags）；命中得 1 分。 */
export function regexScorer(pattern, flags = '') {
  const re = pattern instanceof RegExp ? pattern : new RegExp(String(pattern), flags);
  return {
    name: 'regex',
    evaluate({ actual }) {
      const ok = re.test(str(actual));
      return { score: ok ? 1 : 0, passed: ok, detail: String(re) };
    },
  };
}

/** JSON 合法性 + 必填键检查：actual 能解析为对象且含 required 列出的全部键得 1 分，否则 0。 */
export function jsonValidScorer({ required = [] } = {}) {
  if (!Array.isArray(required) || required.some((k) => typeof k !== 'string')) {
    throw new EvaluationError('INVALID_ARGUMENT', 'jsonValidScorer.required 必须是字符串数组');
  }
  return {
    name: 'json_valid',
    evaluate({ actual }) {
      let parsed;
      try {
        parsed = JSON.parse(str(actual));
      } catch {
        return { score: 0, passed: false, detail: '不是合法 JSON' };
      }
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { score: 0, passed: false, detail: 'JSON 顶层不是对象' };
      }
      const missing = required.filter((k) => !(k in parsed));
      if (missing.length > 0) return { score: 0, passed: false, detail: `缺少必需键：${missing.join(', ')}` };
      return { score: 1, passed: true };
    },
  };
}

/** 词袋 F1：英文数字词 + 中文字符的二元多重集 F1（对词序不敏感）。 */
export function tokenF1Scorer() {
  return {
    name: 'token_f1',
    evaluate({ expected, actual }) {
      const pred = toTokens(actual);
      const ref = toTokens(expected);
      if (pred.length === 0 && ref.length === 0) return { score: 1, passed: true, detail: '双方均为空' };
      if (pred.length === 0 || ref.length === 0) return { score: 0, passed: false, detail: '一方为空' };
      const counts = new Map();
      for (const t of ref) counts.set(t, (counts.get(t) ?? 0) + 1);
      let overlap = 0;
      for (const t of pred) {
        const c = counts.get(t) ?? 0;
        if (c > 0) {
          overlap += 1;
          counts.set(t, c - 1);
        }
      }
      const precision = overlap / pred.length;
      const recall = overlap / ref.length;
      const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
      const score = round6(f1);
      return { score, passed: score >= 0.5, detail: `P=${round6(precision)} R=${round6(recall)}` };
    },
  };
}

/** 校验并规范化外部注入的评分器（必须含 name 与 evaluate 函数）。 */
export function assertScorer(scorer) {
  if (!scorer || typeof scorer !== 'object' || typeof scorer.name !== 'string' || scorer.name.trim() === '' || typeof scorer.evaluate !== 'function') {
    throw new EvaluationError('INVALID_ARGUMENT', '评分器必须是 { name: 非空字符串, evaluate(sample) → { score, passed } }');
  }
  return scorer;
}
