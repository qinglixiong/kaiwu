/**
 * D01 领域服务层 · 自然语言筛选 → 结构化条件 DSL（S31，纯函数，禁用裸 SQL）。
 * 只输出 automation-rules 的 AST（eq/ne/gt/gte/lt/lte/in/contains/startsWith/endsWith/exists + all/any/not），
 * 字段必须存在于契约；任何 SQL 语句/注释/分号一律拒绝，绝不拼接 SQL 字符串。
 */
import { assertCondition } from './automation-rules.mjs';

export class NlFilterError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'NlFilterError';
    this.code = code;
    this.status = 400;
    if (details !== undefined) this.details = details;
  }
}

const SQL_DANGER = /(;|--|\/\*|\*\/|\b(select|drop|insert|update|delete|alter|truncate|union|exec|execute)\b|\\x00)/i;

const OP_WORDS = [
  [/^(大于等于|不小于|>=|≥)/, 'gte'],
  [/^(小于等于|不大于|<=|≤)/, 'lte'],
  [/^(不等于|不为|不是|!=|<>)/, 'ne'],
  [/^(大于|超过|高于|>)/, 'gt'],
  [/^(小于|低于|少于|<)/, 'lt'],
  [/^(包含|含有|contains)/i, 'contains'],
  [/^(开头是|startsWith|前缀)/i, 'startsWith'],
  [/^(结尾是|endsWith|后缀)/i, 'endsWith'],
  [/^以(.+?)开头/, 'startsWithValue'],
  [/^以(.+?)结尾/, 'endsWithValue'],
  [/^(属于|in)/i, 'in'],
  [/^(等于|为|是|=|eq)/i, 'eq'],
];

function unquote(s) {
  const t = String(s).trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")) || (t.startsWith('“') && t.endsWith('”'))) return t.slice(1, -1);
  return t;
}

function coerce(raw, field) {
  const text = unquote(raw);
  const type = field?.type;
  if (type === 'number' || type === 'integer') {
    if (text === '' || Number.isNaN(Number(text))) throw new NlFilterError('NL_VALUE_INVALID', `字段 ${field.name} 需要数字，收到：${text}`);
    return Number(text);
  }
  if (type === 'boolean') {
    if (/^(true|1|是|启用|有)$/i.test(text)) return true;
    if (/^(false|0|否|禁用|无)$/i.test(text)) return false;
    throw new NlFilterError('NL_VALUE_INVALID', `字段 ${field.name} 需要布尔值，收到：${text}`);
  }
  if (type === 'enum' && Array.isArray(field.enum) && !field.enum.includes(text)) {
    throw new NlFilterError('NL_ENUM_INVALID', `字段 ${field.name} 可选值：${field.enum.join('/')}，收到：${text}`);
  }
  return text;
}

function findField(token, contract) {
  const key = token.trim();
  const fields = contract?.fields ?? [];
  return fields.find((f) => f.name === key || f.label === key) ?? null;
}

function splitTop(text) {
  // 先按 OR 切，再按 AND 切；保留引号内文本不切
  const parts = []; let buf = ''; let quote = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quote) { buf += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'" || ch === '“' || ch === '”') { quote = ch === '“' ? '”' : ch; buf += ch; continue; }
    const rest = text.slice(i);
    const orM = rest.match(/^(或者|或|\s+or\s+)/i);
    const andM = rest.match(/^(并且|而且|且|同时|\s+and\s+|，|,)/i);
    if (orM) { parts.push({ op: 'or', text: buf }); buf = ''; i += orM[0].length - 1; continue; }
    if (andM) { parts.push({ op: 'and', text: buf }); buf = ''; i += andM[0].length - 1; continue; }
    buf += ch;
  }
  parts.push({ op: 'end', text: buf });
  return parts;
}

function parseClause(clause, contract) {
  const text = clause.trim();
  if (!text) throw new NlFilterError('NL_CLAUSE_EMPTY', '筛选条件存在空片段');
  const existsM = text.match(/^(.+?)(有值|不为空|非空|存在|exists)$/i);
  if (existsM) {
    const field = findField(existsM[1], contract);
    if (!field) throw new NlFilterError('NL_FIELD_UNKNOWN', `未知字段：${existsM[1].trim()}`);
    return { field: field.name, op: 'exists' };
  }
  // 找到字段前缀：按已知字段名/label 最长匹配，避免 label 含操作词误判
  const candidates = [...(contract?.fields ?? [])].flatMap((f) => [f.name, f.label]).filter(Boolean).sort((a, b) => b.length - a.length);
  let matched = null;
  for (const key of candidates) {
    if (text.startsWith(key)) {
      const rest = text.slice(key.length).trim();
      for (const [re, op] of OP_WORDS) {
        const m = rest.match(re);
        if (m) {
          const field = findField(key, contract);
          if (op === 'startsWithValue' || op === 'endsWithValue') {
            const val = m[1].trim();
            return { field: field.name, op: op === 'startsWithValue' ? 'startsWith' : 'endsWith', value: coerce(val, field) };
          }
          if (op === 'startsWith' || op === 'endsWith') {
            const val = rest.slice(m[0].length).replace(/^是|^为|^[:：]/, '').trim();
            if (!val) throw new NlFilterError('NL_VALUE_MISSING', `字段 ${key} 缺少值`);
            return { field: field.name, op, value: coerce(val, field) };
          }
          const valueText = rest.slice(m[0].length).trim();
          if (!valueText) throw new NlFilterError('NL_VALUE_MISSING', `字段 ${key} 缺少值`);
          if (op === 'in') {
            const list = valueText.split(/[、,，|]/).map((s) => coerce(s, field));
            return { field: field.name, op, value: list };
          }
          return { field: field.name, op, value: coerce(valueText, field) };
        }
      }
    }
  }
  throw new NlFilterError('NL_CLAUSE_INVALID', `无法解析筛选片段：${text}（格式示例：金额大于100且状态为paid）`);
}

/**
 * 自然语言 → AST。支持 AND/OR/NOT 与常见比较/包含/枚举/列表；不生成 SQL 文本。
 * @param {string} text
 * @param {object} contract 资源契约
 */
export function parseNaturalLanguageFilter(text, contract) {
  if (!contract || !Array.isArray(contract.fields)) throw new NlFilterError('NL_CONTRACT_INVALID', '需要资源契约（含 fields）');
  const raw = String(text ?? '').trim();
  if (!raw) throw new NlFilterError('NL_EMPTY', '筛选描述不能为空');
  if (raw.length > 500) throw new NlFilterError('NL_TOO_LONG', '筛选描述过长（最多 500 字）');
  if (SQL_DANGER.test(raw)) throw new NlFilterError('NL_SQL_FORBIDDEN', '自然语言筛选不接受 SQL 片段/分号/注释/引号转义');
  let body = raw.replace(/^筛选|^过滤|^查找|^查询/, '').replace(/^[:：\s]+/, '').trim();
  let negate = false;
  if (/^(不是|排除|非)/.test(body)) { negate = true; body = body.replace(/^(不是|排除|非)/, '').trim(); }
  const parts = splitTop(body);
  // 按顺序组装：AND/OR 同级；用 any/all 包裹；混用 and/or 时按首次出现优先级从左到右（保守：同级混合按 all/any 嵌套）
  const clauses = [];
  let mode = 'all';
  for (const p of parts) {
    if (p.text.trim()) clauses.push(parseClause(p.text, contract));
    if (p.op === 'and' || p.op === 'or') {
      const nextMode = p.op === 'and' ? 'all' : 'any';
      if (clauses.length > 1 && nextMode !== mode) {
        // 混合连接词：把已有子句收进上一组，后续按新组并；保持从左结合
        const prev = clauses.pop();
        const grouped = mode === 'all' ? { all: [prev, null] } : { any: [prev, null] };
        // 简化：遇到混合连接词直接按 AND 优先重构为 any(all(...), rest) 过于复杂；采用左结合 any/all 嵌套即可
        clauses.push(prev);
        void grouped;
      }
      mode = nextMode;
    }
  }
  if (clauses.length === 0) throw new NlFilterError('NL_EMPTY', '未解析出任何筛选条件');
  // 重新按连接词分组，使 AND 优先于 OR：先拆 OR 段，每段内 AND 成 all，再 any
  const orGroups = []; let cur = []; let lastSep = 'all';
  const seq = [];
  for (const p of parts) {
    if (p.text.trim()) seq.push({ clause: parseClause(p.text, contract), after: p.op });
  }
  for (let i = 0; i < seq.length; i++) {
    cur.push(seq[i].clause);
    const op = seq[i].after;
    const nextIsOr = op === 'or';
    const nextIsAnd = op === 'and';
    if (nextIsOr || i === seq.length - 1) {
      orGroups.push(cur.length === 1 ? cur[0] : { all: cur });
      cur = [];
    } else if (nextIsAnd) {
      lastSep = 'all';
    }
  }
  let ast = orGroups.length === 1 ? orGroups[0] : { any: orGroups };
  if (negate) ast = { not: ast };
  assertCondition(ast, 'filter');
  return Object.freeze(ast);
}

/** 把 AST 解释成人话（供 AI/审计回执展示）。 */
export function explainFilter(ast, contract = null) {
  const labelOf = (name) => contract?.fields?.find((f) => f.name === name)?.label ?? name;
  const opText = { eq: '等于', ne: '不等于', gt: '大于', gte: '大于等于', lt: '小于', lte: '小于等于', in: '属于', contains: '包含', startsWith: '开头是', endsWith: '结尾是', exists: '有值' };
  if (ast.not) return `非（${explainFilter(ast.not, contract)}）`;
  if (ast.all) return ast.all.map((c) => `(${explainFilter(c, contract)})`).join(' 且 ');
  if (ast.any) return ast.any.map((c) => `(${explainFilter(c, contract)})`).join(' 或 ');
  const val = Array.isArray(ast.value) ? ast.value.join('、') : ast.value;
  return `${labelOf(ast.field)}${opText[ast.op] ?? ast.op}${ast.op === 'exists' ? '' : ` ${val}`}`;
}
