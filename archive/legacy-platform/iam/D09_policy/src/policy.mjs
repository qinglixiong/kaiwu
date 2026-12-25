/**
 * D09 权限策略内核 · 策略数据（policy-as-data）。
 * 策略行（p）与角色继承（g）都是可注入的纯数据，可冻结、可复制；
 * 不碰 IO、不碰框架、不碰全局状态。
 *
 * 角色继承：g 边表达「subject 继承 role」。支持多级继承与环检测（环上访问过的节点不再展开）。
 * domain 模型下 g 边带第三元（domain），继承只在同 domain 内生效。
 *
 * 可选 ABAC 规则（addRule/snapshotRules）：在既有 p 行之外承载 effect（allow/deny）、
 * 结构化条件 AST 与策略属性；legacy 的 addPolicy/snapshotPolicies 语义完全不变。
 */

import { EFFECTS, isValidEffect, validateCondition } from './abac.mjs';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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

function cloneJson(v) {
  if (Array.isArray(v)) return v.map(cloneJson);
  if (isPlainObject(v)) {
    const out = {};
    for (const k of Object.keys(v)) out[k] = cloneJson(v[k]);
    return out;
  }
  return v;
}

function validAttr(attr) {
  if (attr === undefined || attr === null) return true;
  if (!isPlainObject(attr)) return false;
  for (const k of Object.keys(attr)) {
    if (FORBIDDEN_KEYS.has(k)) return false;
    const v = attr[k];
    if (!(isPrimitive(v) || (Array.isArray(v) && v.every(isPrimitive)))) return false;
  }
  return true;
}

function normalizeRule(rule, domain) {
  if (!isPlainObject(rule)) return null;
  const { sub, dom, obj, act, effect = EFFECTS.ALLOW, cond = null, attr = null } = rule;
  if (typeof sub !== 'string' || !sub || typeof obj !== 'string' || !obj
    || typeof act !== 'string' || !act) return null;
  if (domain && (typeof dom !== 'string' || !dom)) return null;
  if (!isValidEffect(effect)) return null;
  if (cond !== null && !validateCondition(cond).ok) return null;
  if (!validAttr(attr)) return null;
  return {
    sub,
    dom: domain ? dom : null,
    obj,
    act,
    effect,
    cond: cond === null ? null : cloneJson(cond),
    attr: attr === null ? null : cloneJson(attr),
  };
}

function ruleKey(r) {
  return JSON.stringify([r.sub, r.dom, r.obj, r.act, r.effect, r.cond, r.attr]);
}

/**
 * 创建策略集合。入参：
 *   params = { domain: boolean }
 * 返回带 addPolicy/removePolicy/hasPolicy/addRoleEdge/removeRoleEdge/rolesOf/snapshot 的纯对象。
 */

function roleClosure(edges, domain, dom, subject) {
  const out = [];
  const seen = new Set();
  const stack = [subject];
  while (stack.length) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    out.push(cur);
    for (const e of edges) {
      if (e.child !== cur) continue;
      if (domain && e.dom !== dom) continue;
      if (!seen.has(e.parent)) stack.push(e.parent);
    }
  }
  return out;
}

function policyRow(domain, sub, domOrObj, objOrAct, actMaybe) {
  return domain
    ? { sub, dom: domOrObj, obj: objOrAct, act: actMaybe }
    : { sub, dom: null, obj: domOrObj, act: objOrAct };
}

function samePolicy(a, b) {
  return a.sub === b.sub && a.dom === b.dom && a.obj === b.obj && a.act === b.act;
}

/** legacy p 行与 g 边（RBAC / domain RBAC）操作。 */
function createLegacyOps(state, domain) {
  const domKey = (d) => (domain ? d : null);
  const { policies, edges } = state;
  return {
    /** 添加策略行；返回是否发生新增（幂等：重复添加返回 false） */
    addPolicy(sub, domOrObj, objOrAct, actMaybe) {
      const row = policyRow(domain, sub, domOrObj, objOrAct, actMaybe);
      if (policies.some((p) => samePolicy(p, row))) return false;
      policies.push(row);
      return true;
    },
    /** 删除策略行；返回是否删除成功 */
    removePolicy(sub, domOrObj, objOrAct, actMaybe) {
      const row = policyRow(domain, sub, domOrObj, objOrAct, actMaybe);
      const i = policies.findIndex((p) => samePolicy(p, row));
      if (i < 0) return false;
      policies.splice(i, 1);
      return true;
    },
    /** 是否存在完全相同的策略行 */
    hasPolicy(sub, domOrObj, objOrAct, actMaybe) {
      const row = policyRow(domain, sub, domOrObj, objOrAct, actMaybe);
      return policies.some((p) => samePolicy(p, row));
    },
    /** 添加角色继承边 child → parent（child 继承 parent 的权限）；幂等 */
    addRoleEdge(child, parent, dom) {
      const d = domKey(dom);
      if (edges.some((e) => e.child === child && e.parent === parent && e.dom === d)) return false;
      edges.push({ child, parent, dom: d });
      return true;
    },
    /** 删除角色继承边 */
    removeRoleEdge(child, parent, dom) {
      const d = domKey(dom);
      const i = edges.findIndex((e) => e.child === child && e.parent === parent && e.dom === d);
      if (i < 0) return false;
      edges.splice(i, 1);
      return true;
    },
    /** 求 subject 的所有角色（含自身），沿 g 边向上闭包；环安全。domain 模型下只沿同 domain 的边。 */
    rolesOf(subject, dom) {
      return roleClosure(edges, domain, domKey(dom), subject);
    },
    /** 当前策略行快照（防御性拷贝，外部改不动内部） */
    snapshotPolicies() {
      return policies.map((p) => ({ ...p }));
    },
    /** 当前角色边快照 */
    snapshotEdges() {
      return edges.map((e) => ({ ...e }));
    },
    /** 策略行数（仅 legacy p 行；ABAC 规则不计入，保持既有口径） */
    size() {
      return policies.length;
    },
  };
}

/** 显式 ABAC 规则操作（与 legacy 隔离，fail-closed）。 */
function createRuleOps(state, domain) {
  const { rules } = state;
  return {
    /**
     * 添加 ABAC 规则（显式新能力）；非法规则/非法条件 AST 一律拒绝并返回 false（fail-closed）。
     * rule = { sub, dom?, obj, act, effect?: 'allow'|'deny', cond?: AST|null, attr?: object|null }
     */
    addRule(rule) {
      const r = normalizeRule(rule, domain);
      if (!r) return false;
      const key = ruleKey(r);
      if (rules.some((x) => ruleKey(x) === key)) return false;
      rules.push(r);
      return true;
    },
    /** 删除 ABAC 规则；返回是否删除成功 */
    removeRule(rule) {
      const r = normalizeRule(rule, domain);
      if (!r) return false;
      const i = rules.findIndex((x) => ruleKey(x) === ruleKey(r));
      if (i < 0) return false;
      rules.splice(i, 1);
      return true;
    },
    /** 是否存在完全相同的 ABAC 规则 */
    hasRule(rule) {
      const r = normalizeRule(rule, domain);
      if (!r) return false;
      return rules.some((x) => ruleKey(x) === ruleKey(r));
    },
    /** ABAC 规则快照（防御性拷贝） */
    snapshotRules() {
      return rules.map((r) => ({ ...r, cond: r.cond === null ? null : cloneJson(r.cond), attr: r.attr === null ? null : cloneJson(r.attr) }));
    },
  };
}

/**
 * 创建策略集合。入参：
 *   params = { domain: boolean }
 * 返回带 addPolicy/removePolicy/hasPolicy/addRoleEdge/removeRoleEdge/rolesOf/snapshot 的纯对象。
 */
export function createPolicySet({ domain = false } = {}) {
  const state = {
    policies: [], // p 行；非 domain 模型 dom=null
    edges: [], // g 边；非 domain 模型 dom=null
    rules: [], // ABAC 规则；与 legacy p 行隔离
  };
  return { ...createLegacyOps(state, domain), ...createRuleOps(state, domain) };
}
