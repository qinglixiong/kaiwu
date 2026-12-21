/**
 * D01 领域服务层 · 声明式自动化规则（S29）
 * 纯规则：条件 AST 求值 + 白名单模板插值；不 eval/Function、不碰 IO。
 * 条件语法：
 *   { field: 'amount', op: 'gt', value: 1000 }
 *   { field: 'status', op: 'in', value: ['paid', 'submitted'] }
 *   { all: [cond...] } / { any: [cond...] } / { not: cond }
 * 操作符：eq/ne/gt/gte/lt/lte/in/contains/startsWith/endsWith/exists
 */
export class RuleExpressionError extends Error {
  constructor(message, code = 'EXPRESSION_INVALID') {
    super(message);
    this.name = 'RuleExpressionError';
    this.code = code;
    this.status = 400;
  }
}

const OPS = new Set(['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'contains', 'startsWith', 'endsWith', 'exists']);
const PATH_RE = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;

function isPlainObject(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

export function assertCondition(cond, path = 'condition') {
  if (!isPlainObject(cond)) throw new RuleExpressionError(`${path} 必须是条件对象`);
  if ('all' in cond || 'any' in cond || 'not' in cond) {
    const keys = Object.keys(cond);
    if (keys.length !== 1) throw new RuleExpressionError(`${path} 组合条件只能含 all/any/not 之一`);
    if ('not' in cond) { assertCondition(cond.not, `${path}.not`); return cond; }
    const list = cond.all ?? cond.any;
    if (!Array.isArray(list) || list.length === 0) throw new RuleExpressionError(`${path}.${'all' in cond ? 'all' : 'any'} 必须是非空数组`);
    list.forEach((c, i) => assertCondition(c, `${path}.${list === cond.all ? 'all' : 'any'}[${i}]`));
    return cond;
  }
  if (typeof cond.field !== 'string' || !PATH_RE.test(cond.field)) throw new RuleExpressionError(`${path}.field 必须是合法字段路径`);
  if (!OPS.has(cond.op)) throw new RuleExpressionError(`${path}.op 不支持：${String(cond.op)}`);
  if (cond.op === 'exists') return cond;
  if (!('value' in cond)) throw new RuleExpressionError(`${path}.value 必填`);
  if (cond.op === 'in' && !Array.isArray(cond.value)) throw new RuleExpressionError(`${path}.value 在 in 操作下必须是数组`);
  return cond;
}

export function readPath(data, field) {
  let cur = data;
  for (const part of String(field).split('.')) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[part];
  }
  return cur;
}

function compareValues(a, b, op) {
  if (op === 'eq') return a === b;
  if (op === 'ne') return a !== b;
  if (op === 'gt') return typeof a === 'number' && typeof b === 'number' && a > b;
  if (op === 'gte') return typeof a === 'number' && typeof b === 'number' && a >= b;
  if (op === 'lt') return typeof a === 'number' && typeof b === 'number' && a < b;
  if (op === 'lte') return typeof a === 'number' && typeof b === 'number' && a <= b;
  if (op === 'in') return Array.isArray(b) && b.some((v) => v === a);
  if (op === 'contains') return (typeof a === 'string' && typeof b === 'string' && a.includes(b)) || (Array.isArray(a) && a.includes(b));
  if (op === 'startsWith') return typeof a === 'string' && typeof b === 'string' && a.startsWith(b);
  if (op === 'endsWith') return typeof a === 'string' && typeof b === 'string' && a.endsWith(b);
  if (op === 'exists') return a !== undefined && a !== null;
  return false;
}

export function evaluateCondition(cond, data = {}) {
  if (cond === undefined || cond === null) return true;
  assertCondition(cond);
  if ('not' in cond) return !evaluateCondition(cond.not, data);
  if ('all' in cond) return cond.all.every((c) => evaluateCondition(c, data));
  if ('any' in cond) return cond.any.some((c) => evaluateCondition(c, data));
  const value = readPath(data, cond.field);
  if (cond.op === 'exists') {
    const exists = value !== undefined && value !== null;
    return cond.value === false ? !exists : exists;
  }
  return compareValues(value, cond.value, cond.op);
}

const ESCAPE_HTML = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtmlText(value) {
  return String(value).replace(/[&<>"']/g, (c) => ESCAPE_HTML[c]);
}

function stringify(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

/**
 * 模板插值：仅支持 `{{path}}` 占位符，不允许表达式/函数。
 * escapeHtml=true 时对插值做 HTML 转义。
 */
export function renderTemplateString(template, data = {}, { escapeHtml = false } = {}) {
  if (typeof template !== 'string') throw new RuleExpressionError('模板必须是字符串');
  return template.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_.]*)\s*\}\}/g, (_, path) => {
    const raw = stringify(readPath(data, path));
    return escapeHtml ? escapeHtmlText(raw) : raw;
  });
}

/** 递归渲染对象/数组中的字符串模板（用于自动化 action 参数）。 */
export function renderTemplateValue(value, data = {}, options = {}) {
  if (typeof value === 'string') return renderTemplateString(value, data, options);
  if (Array.isArray(value)) return value.map((v) => renderTemplateValue(v, data, options));
  if (isPlainObject(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = renderTemplateValue(v, data, options);
    return out;
  }
  return value;
}
