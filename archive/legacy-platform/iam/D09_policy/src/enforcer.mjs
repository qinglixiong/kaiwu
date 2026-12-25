/**
 * D09 权限策略内核 · 判定器（enforce）。
 * 重画自 Casbin 的 PERM 判定：some(allow) —— 只要有一条策略匹配即为允许。
 * 纯函数：输入模型 + 策略集合 + 请求 → 布尔；零 IO、零外部依赖、零全局状态。
 *
 * 本批 matcher 语义（与内建模型字符串一致，代码直译、不 eval）：
 *   基础 RBAC：g(r.sub,p.sub) && r.obj==p.obj && r.act==p.act
 *   domain RBAC：g(r.sub,p.sub,r.dom) && r.dom==p.dom && r.obj==p.obj && r.act==p.act
 * 通配：策略 act 为 '*' 匹配任意 act（沿用现有 createRolePolicy 的 admin 口径）。
 *
 * 可选 ABAC 扩展（须 model.abac===true 显式开启）：
 *   - 规则可带结构化条件 AST 与 allow/deny effect；effect='deny-override' 时任一 deny 命中即拒绝；
 *   - 未开启时走完全相同的 legacy 判定路径，既有 some(allow) 行为逐例不变。
 */

import { EFFECTS, EFFECT_STRATEGIES, compileCondition, evaluateCondition } from './abac.mjs';
import { builtinModel, validateModel } from './model.mjs';
import { createPolicySet } from './policy.mjs';

/** 通配符号 */
export const WILDCARD = '*';

/**
 * 创建判定器。params:
 *   model  - 模型对象或内建名字符串（'rbac' / 'rbac-domain'）
 *   policy - createPolicySet 实例
 * 返回 { enforce, model, ... }；模型非法返回 null（不抛错，失败策略交调用方）。
 */
/** 所有生效规则：legacy p 行视作无条件 allow，再叠加显式 ABAC 规则。 */
function allRulesFor(policy, abac) {
  const legacy = policy.snapshotPolicies().map((p) => ({
    sub: p.sub, dom: p.dom, obj: p.obj, act: p.act,
    effect: EFFECTS.ALLOW, cond: null, attr: null,
  }));
  return abac ? [...legacy, ...policy.snapshotRules()] : legacy;
}

/** 基础 RBAC 匹配（role 闭包 + domain + obj/act 通配），ABAC 与 legacy 共用。 */
function baseMatches(rule, r, subjectRoles, domain) {
  if (!subjectRoles.has(rule.sub)) return false;
  if (domain && r.dom !== rule.dom) return false;
  if (rule.obj !== WILDCARD && r.obj !== rule.obj) return false;
  if (rule.act !== WILDCARD && r.act !== rule.act) return false;
  return true;
}

function enforceAbac(ctx, r) {
  const { policy, domain, strategy, globalCondition } = ctx;
  if (globalCondition && !globalCondition.evaluate(r, null)) return false;
  const roles = new Set(policy.rolesOf(r.sub, domain ? r.dom : undefined));
  let allowed = false;
  for (const rule of allRulesFor(policy, true)) {
    if (!baseMatches(rule, r, roles, domain)) continue;
    if (rule.cond !== null && !evaluateCondition(rule.cond, r, rule)) continue;
    if (rule.effect === EFFECTS.DENY) {
      if (strategy === EFFECT_STRATEGIES.DENY_OVERRIDE) return false;
      continue; // some(allow) 下 deny 行不参与，保持旧语义
    }
    if (strategy === EFFECT_STRATEGIES.SOME_ALLOW) return true;
    allowed = true;
  }
  return allowed;
}

function enforceLegacy(ctx, r) {
  const { policy, domain } = ctx;
  const subjectRoles = new Set(policy.rolesOf(r.sub, domain ? r.dom : undefined));
  for (const p of policy.snapshotPolicies()) {
    if (!baseMatches(p, r, subjectRoles, domain)) continue;
    return true; // some(allow)
  }
  return false;
}

/**
 * enforce(sub, obj, act) 或 domain 模型 enforce(sub, dom, obj, act)。
 * 返回布尔；参数个数不符返回 false（失败关闭）。
 */
function enforceWithCtx(ctx, args) {
  const fields = ctx.model.request;
  if (args.length !== fields.length) return false;
  const r = {};
  for (let i = 0; i < fields.length; i++) r[fields[i]] = args[i];
  return ctx.abac ? enforceAbac(ctx, r) : enforceLegacy(ctx, r);
}

function permissionsOfWithCtx(ctx, subject, domOrObj, objMaybe, attr) {
  const { policy, domain, abac } = ctx;
  const dom = domain ? domOrObj : undefined;
  const obj = domain ? objMaybe : domOrObj;
  if (abac) {
    const acts = new Set();
    for (const rule of allRulesFor(policy, true)) acts.add(rule.act);
    const out = [];
    for (const act of acts) {
      const args = ctx.model.request.map((f) => {
        if (f === 'sub') return subject;
        if (f === 'dom') return dom;
        if (f === 'obj') return obj;
        if (f === 'act') return act;
        return attr;
      });
      if (enforceWithCtx(ctx, args)) out.push(act);
    }
    return out;
  }
  const roles = new Set(policy.rolesOf(subject, dom));
  const acts = new Set();
  for (const p of policy.snapshotPolicies()) {
    if (!roles.has(p.sub)) continue;
    if (domain && p.dom !== dom) continue;
    if (obj !== undefined && p.obj !== WILDCARD && p.obj !== obj) continue;
    acts.add(p.act);
  }
  return [...acts];
}

export function createEnforcer(model, policy) {
  const m = typeof model === 'string' ? builtinModel(model) : model;
  if (!m || !validateModel(m).ok) return null;
  if (!policy || typeof policy.rolesOf !== 'function' || typeof policy.snapshotPolicies !== 'function') return null;

  const domain = m.role.domain === true;
  const abac = m.abac === true;
  if (abac && typeof policy.snapshotRules !== 'function') return null;
  const globalCondition = abac && Object.hasOwn(m, 'condition')
    ? compileCondition(m.condition)
    : null;
  if (globalCondition && !globalCondition.ok) return null;

  const ctx = { model: m, policy, domain, abac, strategy: m.effect, globalCondition };
  const enforce = (...args) => enforceWithCtx(ctx, args);
  const permissionsOf = (subject, domOrObj, objMaybe, attr) => permissionsOfWithCtx(ctx, subject, domOrObj, objMaybe, attr);
  return Object.freeze({ enforce, permissionsOf, model: m, domain });
}

/**
 * 一次性判定便捷函数：给定模型 + 策略行数组 + 角色边数组 + 请求。
 * 内部构造 policy/enforcer，用完即弃——适合无状态场景。
 */
export function enforceWith(model, policyRows, roleEdges, request, abacRules = []) {
  const m = typeof model === 'string' ? builtinModel(model) : model;
  if (!m || !validateModel(m).ok) return false;
  if (!Array.isArray(request)) return false;
  const domain = m.role.domain === true;
  const ps = createPolicySetInline(domain, policyRows, roleEdges);
  if (m.abac === true) {
    for (const rule of abacRules || []) if (!ps.addRule(rule)) return false;
  }
  const enf = createEnforcer(m, ps);
  return enf ? enf.enforce(...request) : false;
}

function createPolicySetInline(domain, rows, edges) {
  const ps = createPolicySet({ domain });
  for (const row of rows || []) {
    if (domain) ps.addPolicy(row[0], row[1], row[2], row[3]);
    else ps.addPolicy(row[0], row[1], row[2]);
  }
  for (const e of edges || []) {
    ps.addRoleEdge(e[0], e[1], domain ? e[2] : undefined);
  }
  return ps;
}
