/**
 * D01 领域服务层 · 数据运营权限纯规则（S30）
 * 行级条件 DSL（结构化 AST + 受控上下文占位符，禁止 eval/Function）、部门树、
 * 共享协作者过期判断、字段条件读写与索引建议；全部纯函数、零 IO。
 */
import { assertCondition, evaluateCondition } from './automation-rules.mjs';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function resolvePlaceholder(value, ctx = {}) {
  if (!isPlainObject(value)) return value;
  const keys = Object.keys(value);
  if (keys.length === 1 && keys[0] === '$user') {
    const path = String(value.$user ?? '');
    if (path === 'id') return ctx.user?.id;
    if (path === 'deptId') return ctx.user?.deptId;
    if (path === 'deptIds') {
      const ids = Array.isArray(ctx.user?.deptIds) ? ctx.user.deptIds : [];
      return ctx.user?.deptId && !ids.includes(ctx.user.deptId) ? [...ids, ctx.user.deptId] : [...ids];
    }
    if (path === 'role') return ctx.user?.role;
    throw new Error(`不支持的用户条件占位符：$user.${path}`);
  }
  if (keys.length === 1 && keys[0] === '$tenant') return ctx.tenant;
  if (keys.length === 1 && keys[0] === '$now') return ctx.now;
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = resolvePlaceholder(v, ctx);
  return out;
}

/** 把条件 AST 中的占位符替换为本次请求上下文；返回新的条件树（不修改入参）。 */
export function resolveRowCondition(cond, ctx = {}) {
  if (cond === undefined || cond === null) return undefined;
  if (typeof cond !== 'object' || Array.isArray(cond)) throw new Error('条件必须是对象');
  if ('not' in cond) return { not: resolveRowCondition(cond.not, ctx) };
  if ('all' in cond) return { all: cond.all.map((c) => resolveRowCondition(c, ctx)) };
  if ('any' in cond) return { any: cond.any.map((c) => resolveRowCondition(c, ctx)) };
  const out = { field: cond.field, op: cond.op };
  if ('value' in cond) out.value = resolvePlaceholder(cond.value, ctx);
  return out;
}

/** 编译行级条件为可执行谓词；同时返回已解析的条件树，供查询层/审计复用。 */
export function compileRowCondition(condition, ctx = {}) {
  const resolved = resolveRowCondition(condition, ctx);
  if (!resolved) return null;
  assertCondition(resolved, 'rowCondition');
  return Object.freeze({
    condition: resolved,
    matches: (row) => evaluateCondition(resolved, row),
    describe: () => JSON.stringify(resolved),
  });
}

/** 校验行级策略声明（{ condition, bypassPermission? }）。 */
export function assertRowPolicy(policy) {
  if (policy === undefined || policy === null) return null;
  if (!isPlainObject(policy) || !policy.condition) throw new Error('rowPolicy 必须是 { condition, bypassPermission? }');
  const sample = resolveRowCondition(policy.condition, { user: { id: '', deptId: '', deptIds: [] }, tenant: '', now: 0 });
  assertCondition(sample, 'rowPolicy.condition');
  return policy;
}

/** 部门树：按 parentId 建树并返回从根到叶的节点列表。 */
export function buildDeptTree(rows = []) {
  if (!Array.isArray(rows)) throw new TypeError('部门列表必须是数组');
  const nodes = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string' || !row.id) continue;
    nodes.set(row.id, { id: row.id, name: row.name ?? row.id, parentId: row.parentId ?? null, children: [] });
  }
  const roots = [];
  for (const node of nodes.values()) {
    if (node.parentId && nodes.has(node.parentId) && node.parentId !== node.id) nodes.get(node.parentId).children.push(node);
    else roots.push(node);
  }
  return roots;
}

/** 给定部门 id 集合，返回它们及全部下级部门 id（防环）。 */
export function deptSubtreeIds(rows = [], rootIds = []) {
  const children = new Map();
  const known = new Set();
  for (const row of rows) {
    if (!row || typeof row.id !== 'string') continue;
    known.add(row.id);
    if (!row.parentId) continue;
    if (!children.has(row.parentId)) children.set(row.parentId, []);
    children.get(row.parentId).push(row.id);
  }
  const out = new Set();
  const stack = [...rootIds].filter((id) => known.has(id));
  while (stack.length) {
    const id = stack.pop();
    if (out.has(id)) continue;
    out.add(id);
    for (const child of children.get(id) ?? []) stack.push(child);
  }
  return [...out];
}

/** 共享协作者是否有效：未撤销、目标匹配、未过期。 */
export function isShareActive(share, { userId, now } = {}) {
  if (!share || typeof share !== 'object') return false;
  if (share.revoked === true) return false;
  if (share.userId !== userId) return false;
  if (share.expiresAt !== undefined && share.expiresAt !== null && Number(now) > Number(share.expiresAt)) return false;
  return true;
}

/** 字段条件读：readWhen 条件按行+上下文求值；未声明则允许（权限点由上层单独校验）。 */
export function allowsFieldRead(field, row, ctx = {}) {
  if (!field || !field.readWhen) return true;
  const compiled = compileRowCondition(field.readWhen, ctx);
  return compiled ? compiled.matches(row) : true;
}

/** 字段条件写：writeWhen 按待写值+当前行+上下文求值；未声明则允许（权限点由上层单独校验）。 */
export function allowsFieldWrite(field, nextRow, currentRow, ctx = {}) {
  if (!field || !field.writeWhen) return true;
  const compiled = compileRowCondition(field.writeWhen, ctx);
  return compiled ? compiled.matches({ ...currentRow, ...nextRow }) : true;
}

/** 深拷贝并按字段名掩码敏感字段（审计/日志脱敏用）。 */
export function maskFields(contract, row, mask = '***') {
  if (!row || typeof row !== 'object') return row ?? null;
  const out = { ...row };
  for (const field of contract?.fields ?? []) {
    if ((field.sensitive || field.encrypted) && Object.prototype.hasOwnProperty.call(out, field.name)) out[field.name] = mask;
  }
  for (const key of ['_shares']) delete out[key];
  return out;
}

/** 由契约与使用统计提出索引建议（唯一/筛选/排序/搜索/外键）。 */
export function suggestIndexes(contract, usage = {}) {
  if (!contract || !Array.isArray(contract.fields)) throw new TypeError('suggestIndexes 需要资源契约');
  const score = (field) => Number(usage[field] ?? 0) + Number(usage[`${field}:filter`] ?? 0) + Number(usage[`${field}:sort`] ?? 0);
  const suggestions = [];
  const seen = new Set();
  const push = (fields, reason, priority) => {
    const key = fields.join(',');
    if (seen.has(key)) return;
    seen.add(key);
    suggestions.push({ fields, reason, priority, score: fields.reduce((n, f) => n + score(f), 0) });
  };
  for (const f of contract.fields) {
    if (f.unique) push([f.name], '唯一约束', 'high');
    if (f.query === 'eq' || f.query === 'range') push([f.name], `查询字段(${f.query})`, score(f.name) > 0 ? 'high' : 'medium');
    if (f.searchable || f.query === 'like') push([f.name], '搜索字段', score(f.name) > 0 ? 'high' : 'low');
  }
  for (const rel of contract.relations ?? []) {
    if (rel.foreignKey) push([rel.foreignKey], `关联外键(${rel.target})`, 'medium');
  }
  return suggestions.sort((a, b) => b.score - a.score || a.fields.join().localeCompare(b.fields.join()));
}
