/**
 * D09 权限策略内核 · ABAC 结构化属性条件与多 effect 判定（纯函数）。
 *
 * ABAC 条件必须是结构化 AST（JSON 可序列化），绝不解析或执行字符串表达式：
 *   Condition ::=
 *     | { op: 'and' | 'or', args: Condition[] }            // 非空数组
 *     | { op: 'not', arg: Condition }
 *     | { op: 'exists' | 'missing', attr: AttrPath }
 *     | { op: 'eq' | 'ne' | 'in' | 'not_in' | 'contains'
 *       | 'gt' | 'gte' | 'lt' | 'lte', left: Term, right: Term }
 *   Term     ::= { attr: AttrPath } | { value: Primitive | Primitive[] }
 *   AttrPath ::= 'r.sub' | 'r.obj' | 'r.act' | 'r.dom'
 *              | 'r.attr.<seg>(.<seg>)*' | 'p.attr.<seg>(.<seg>)*'
 *
 * 全部比较在属性缺失/类型不匹配时返回 false（fail-closed）；未知 op、多余键、
 * 超深/超长 AST 在校验阶段即拒绝。零 IO、零外部依赖、零全局可变状态。
 */

export const EFFECTS = Object.freeze({ ALLOW: 'allow', DENY: 'deny' });
export const EFFECT_STRATEGIES = Object.freeze({
  SOME_ALLOW: 'some(allow)',
  DENY_OVERRIDE: 'deny-override',
});

export const ABAC_MAX_DEPTH = 16;
export const ABAC_MAX_NODES = 128;

const BINARY_OPS = new Set([
  'eq', 'ne', 'in', 'not_in', 'contains', 'gt', 'gte', 'lt', 'lte',
]);
const LOGICAL_OPS = new Set(['and', 'or']);
const EXISTENCE_OPS = new Set(['exists', 'missing']);
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);
const ATTR_PATH_RE = /^(?:r\.(?:sub|obj|act|dom)|[rp]\.attr(?:\.[A-Za-z_][A-Za-z0-9_-]*)+)$/;

function isPlainObject(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function isPrimitive(v) {
  return typeof v === 'string'
    || typeof v === 'boolean'
    || v === null
    || (typeof v === 'number' && Number.isFinite(v));
}

function isPrimitiveArray(v) {
  return Array.isArray(v) && v.every(isPrimitive);
}

function exactKeys(node, allowed) {
  return Object.keys(node).length === allowed.length && allowed.every((k) => Object.hasOwn(node, k));
}

function isValidAttrPath(path) {
  if (typeof path !== 'string' || !ATTR_PATH_RE.test(path)) return false;
  return path.split('.').every((seg) => !FORBIDDEN_SEGMENTS.has(seg));
}

/** 校验单个 Term（属性引用或字面量）。 */
export function validateTerm(term) {
  if (!isPlainObject(term)) return false;
  const keys = Object.keys(term);
  if (keys.length !== 1) return false;
  if (keys[0] === 'attr') return isValidAttrPath(term.attr);
  if (keys[0] === 'value') return isPrimitive(term.value) || isPrimitiveArray(term.value);
  return false;
}

/**
 * 校验结构化条件 AST。返回 { ok: boolean, errors: string[] }；纯校验，不改入参。
 */
export function validateCondition(node, depth = 0, counter = { count: 0 }) {
  if (depth > ABAC_MAX_DEPTH) return { ok: false, errors: ['条件 AST 超过最大嵌套深度'] };
  if (!isPlainObject(node)) return { ok: false, errors: ['条件 AST 必须是纯对象'] };
  counter.count += 1;
  if (counter.count > ABAC_MAX_NODES) return { ok: false, errors: ['条件 AST 超过最大节点数'] };

  const op = node.op;
  if (typeof op !== 'string') return { ok: false, errors: ['条件 AST 缺少 op 字符串'] };

  if (LOGICAL_OPS.has(op)) {
    if (!exactKeys(node, ['op', 'args'])) return { ok: false, errors: [`${op} 只接受 op/args`] };
    if (!Array.isArray(node.args) || node.args.length === 0) {
      return { ok: false, errors: [`${op}.args 必须是非空数组`] };
    }
    const errors = [];
    for (const child of node.args) {
      const res = validateCondition(child, depth + 1, counter);
      if (!res.ok) errors.push(...res.errors);
    }
    return { ok: errors.length === 0, errors };
  }

  if (op === 'not') {
    if (!exactKeys(node, ['op', 'arg'])) return { ok: false, errors: ['not 只接受 op/arg'] };
    return validateCondition(node.arg, depth + 1, counter);
  }

  if (EXISTENCE_OPS.has(op)) {
    if (!exactKeys(node, ['op', 'attr'])) return { ok: false, errors: [`${op} 只接受 op/attr`] };
    if (!isValidAttrPath(node.attr)) return { ok: false, errors: [`${op}.attr 路径非法：${String(node.attr)}`] };
    return { ok: true, errors: [] };
  }

  if (BINARY_OPS.has(op)) {
    if (!exactKeys(node, ['op', 'left', 'right'])) {
      return { ok: false, errors: [`${op} 只接受 op/left/right`] };
    }
    if (!validateTerm(node.left) || !validateTerm(node.right)) {
      return { ok: false, errors: [`${op} 的 left/right 必须是合法 Term`] };
    }
    if ((op === 'in' || op === 'not_in') && node.right.value !== undefined && !isPrimitiveArray(node.right.value)) {
      return { ok: false, errors: [`${op} 的右值字面量必须是基本类型数组`] };
    }
    return { ok: true, errors: [] };
  }

  return { ok: false, errors: [`不支持的条件操作符：${op}`] };
}

/** 按白名单路径解析属性；越界/缺失一律返回 undefined。 */
export function resolveAttr(path, r = {}, p = null) {
  if (!isValidAttrPath(path)) return undefined;
  const parts = path.split('.');
  const root = parts[0] === 'r' ? r : p;
  if (!root || typeof root !== 'object') return undefined;
  let cur = root;
  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i];
    if (FORBIDDEN_SEGMENTS.has(seg)) return undefined;
    if (cur === null || typeof cur !== 'object' || !Object.hasOwn(cur, seg)) return undefined;
    cur = cur[seg];
  }
  return cur;
}

function termValue(term, r, p) {
  return Object.hasOwn(term, 'attr') ? resolveAttr(term.attr, r, p) : term.value;
}

function primitivesEqual(a, b) {
  if (isPrimitive(a) && isPrimitive(b)) return a === b;
  if (isPrimitiveArray(a) && isPrimitiveArray(b)) {
    return a.length === b.length && a.every((x, i) => x === b[i]);
  }
  return false;
}

function compare(op, left, right) {
  if (left === undefined || left === null || right === undefined || right === null) return false;
  switch (op) {
    case 'eq': return primitivesEqual(left, right);
    case 'ne': return !primitivesEqual(left, right);
    case 'in':
    case 'not_in': {
      if (!isPrimitive(left) || !isPrimitiveArray(right)) return false;
      const hit = right.includes(left);
      return op === 'in' ? hit : !hit;
    }
    case 'contains': {
      if (isPrimitiveArray(left) && isPrimitive(right)) return left.includes(right);
      if (typeof left === 'string' && isPrimitive(right)) return left.includes(String(right));
      return false;
    }
    case 'gt': case 'gte': case 'lt': case 'lte': {
      const sameType = (typeof left === 'number' && typeof right === 'number')
        || (typeof left === 'string' && typeof right === 'string');
      if (!sameType) return false;
      if (op === 'gt') return left > right;
      if (op === 'gte') return left >= right;
      if (op === 'lt') return left < right;
      return left <= right;
    }
    default: return false;
  }
}

function evalNode(node, r, p) {
  switch (node.op) {
    case 'and': return node.args.every((child) => evalNode(child, r, p));
    case 'or': return node.args.some((child) => evalNode(child, r, p));
    case 'not': return !evalNode(node.arg, r, p);
    case 'exists': {
      const v = resolveAttr(node.attr, r, p);
      return v !== undefined && v !== null;
    }
    case 'missing': {
      const v = resolveAttr(node.attr, r, p);
      return v === undefined || v === null;
    }
    default: return compare(node.op, termValue(node.left, r, p), termValue(node.right, r, p));
  }
}

/**
 * 编译条件 AST；非法 AST 返回 ok:false 且 evaluate:null（失败关闭）。
 * 通过校验后返回可重复调用的纯判定函数。
 */
export function compileCondition(node) {
  const check = validateCondition(node);
  if (!check.ok) return { ok: false, errors: check.errors, evaluate: null };
  return { ok: true, errors: [], evaluate: (r, p = null) => evalNode(node, r, p) };
}

/** 一次性判定条件 AST；任何非法输入一律 false。 */
export function evaluateCondition(node, r, p = null) {
  const compiled = compileCondition(node);
  return compiled.ok ? compiled.evaluate(r, p) : false;
}

/** 校验 effect 值（仅 allow/deny）。 */
export function isValidEffect(effect) {
  return effect === EFFECTS.ALLOW || effect === EFFECTS.DENY;
}
