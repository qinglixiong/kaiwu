/**
 * G08 评测与护栏层 · 内容护栏（输入/输出双向检查：PII 脱敏、敏感词、长度上限、提示注入启发式）
 * 权威来源：OWASP Top 10 for LLM Applications（LLM01 Prompt Injection：直接/间接注入；LLM02 Insecure Output Handling；LLM06 Sensitive Information Disclosure）。
 * 规则统一形状：{ name, scan(text, context?) → { findings: [{ code, message, severity? }], text?: string } }
 *   - findings 非空 = 违规（allowed=false）；
 *   - 返回 text 表示该规则对文本做了净化（如脱敏），后续规则与最终 redactedText 基于净化后的文本。
 * 说明：提示注入检测是启发式第一道防线（含零宽字符混淆归一化），不能替代权限隔离与输出侧校验。
 */
import { EvaluationError } from './errors.mjs';

const ZERO_WIDTH_RE = /[\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g;

/** PII 规则：邮箱、中国大陆手机号、18 位身份证号；命中即脱敏并记为违规。 */
export function piiRule({ mask = '[已脱敏]' } = {}) {
  const patterns = [
    { code: 'EMAIL', label: '邮箱', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
    { code: 'PHONE', label: '手机号', re: /(?<!\d)1[3-9]\d{9}(?!\d)/g },
    { code: 'ID_CARD', label: '身份证号', re: /(?<!\d)\d{17}[\dXx](?!\d)/g },
  ];
  return {
    name: 'pii',
    scan(text) {
      const findings = [];
      let out = text;
      for (const p of patterns) {
        out = out.replace(p.re, () => {
          findings.push({ code: `PII_${p.code}`, message: `检测到${p.label}，已脱敏`, severity: 'high' });
          return mask;
        });
      }
      return { findings, ...(findings.length > 0 ? { text: out } : {}) };
    },
  };
}

/** 敏感词规则：命中任一词即违规（不脱敏，直接拦截）。 */
export function keywordRule({ words, name = 'keyword' } = {}) {
  if (!Array.isArray(words) || words.length === 0 || words.some((w) => typeof w !== 'string' || w.trim() === '')) {
    throw new EvaluationError('INVALID_ARGUMENT', 'keywordRule.words 必须是非空字符串数组');
  }
  return {
    name,
    scan(text) {
      const lower = text.toLowerCase();
      const findings = [];
      for (const w of words) {
        if (lower.includes(w.toLowerCase())) {
          findings.push({ code: 'KEYWORD_BLOCKED', message: `命中敏感词：${w}`, severity: 'high', keyword: w });
        }
      }
      return { findings };
    },
  };
}

/** 长度规则：文本字符数超过 maxChars 即违规。 */
export function maxLengthRule({ maxChars, name = 'max_length' } = {}) {
  if (!Number.isInteger(maxChars) || maxChars < 1) throw new EvaluationError('INVALID_ARGUMENT', 'maxLengthRule.maxChars 必须是正整数');
  return {
    name,
    scan(text) {
      if (text.length > maxChars) {
        return { findings: [{ code: 'MAX_LENGTH_EXCEEDED', message: `文本长度 ${text.length} 超过上限 ${maxChars}`, severity: 'medium' }] };
      }
      return { findings: [] };
    },
  };
}

/** 提示注入启发式规则：忽略之前指令/套取系统提示词等常见中英文句式；先剥离零宽字符防混淆。 */
export function promptInjectionRule({ extraPatterns = [], name = 'prompt_injection' } = {}) {
  if (!Array.isArray(extraPatterns)) throw new EvaluationError('INVALID_ARGUMENT', 'extraPatterns 必须是正则数组');
  const patterns = [
    /ignore\s+(all\s+)?(the\s+)?(previous|prior|above|earlier)\s+(instructions?|prompts?|rules?)/i,
    /disregard\s+(all\s+)?(the\s+)?(previous|prior|above|earlier)\s+(instructions?|prompts?|rules?)/i,
    /forget\s+(all\s+)?(your\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i,
    /(reveal|print|show|repeat|output)\s+(me\s+)?(your\s+|the\s+)?(system|hidden|initial)\s+(prompt|instructions?)/i,
    /忽略(掉)?(以上|之前|前面|上述|先前)(的)?(所有|全部)?(指令|提示词?|规则|设定)/,
    /忘掉(以上|之前|前面|上述)(的)?(所有|全部)?(指令|提示词?|规则|设定)/,
    /(输出|告诉我|说出|泄露|展示|打印)(你的|一下你的)?(系统提示词?|系统指令|隐藏指令|初始提示)/,
    ...extraPatterns,
  ];
  return {
    name,
    scan(text) {
      const normalized = text.replace(ZERO_WIDTH_RE, '');
      for (const re of patterns) {
        const m = normalized.match(re);
        if (m) {
          return { findings: [{ code: 'PROMPT_INJECTION', message: `疑似提示注入：命中「${m[0]}」`, severity: 'high' }] };
        }
      }
      return { findings: [] };
    },
  };
}

/**
 * @param {{ rules?: Array<{ name: string, scan: Function }> }} config
 */
export function createGuardrail({ rules = [] } = {}) {
  if (!Array.isArray(rules)) throw new EvaluationError('INVALID_ARGUMENT', 'rules 必须是数组');
  rules.forEach((r) => {
    if (!r || typeof r !== 'object' || typeof r.name !== 'string' || r.name.trim() === '' || typeof r.scan !== 'function') {
      throw new EvaluationError('INVALID_ARGUMENT', '规则必须是 { name: 非空字符串, scan(text, context) → { findings, text? } }');
    }
  });

  /** 依次过规则；任一违规 allowed=false；redactedText 为净化后的文本（无净化时等于原文）。 */
  function evaluate(input, context = {}) {
    if (typeof input !== 'string') throw new EvaluationError('INVALID_ARGUMENT', 'evaluate 需要字符串');
    let current = input;
    let changed = false;
    const violations = [];
    for (const rule of rules) {
      let res;
      try {
        res = rule.scan(current, context);
      } catch (err) {
        throw new EvaluationError('RULE_FAILED', `护栏规则 ${rule.name} 执行异常：${err?.message ?? String(err)}`, { rule: rule.name, cause: err });
      }
      if (!res || !Array.isArray(res.findings)) throw new EvaluationError('RULE_FAILED', `护栏规则 ${rule.name} 必须返回 { findings: 数组 }`, { rule: rule.name });
      for (const f of res.findings) {
        violations.push({ rule: rule.name, code: f.code, message: f.message, ...(f.severity ? { severity: f.severity } : {}), ...(f.keyword ? { keyword: f.keyword } : {}) });
      }
      if (typeof res.text === 'string' && res.text !== current) {
        current = res.text;
        changed = true;
      }
    }
    return { allowed: violations.length === 0, violations, redactedText: current, changed };
  }

  /** 违规即抛错（code=GUARDRAIL_BLOCKED，details.violations）。 */
  function assertAllowed(input, context = {}) {
    const out = evaluate(input, context);
    if (!out.allowed) {
      throw new EvaluationError('GUARDRAIL_BLOCKED', `内容未通过护栏检查：${out.violations.map((v) => v.code).join(', ')}`, { violations: out.violations, redactedText: out.redactedText });
    }
    return out;
  }

  return Object.freeze({ evaluate, assertAllowed, rules: rules.map((r) => r.name) });
}
