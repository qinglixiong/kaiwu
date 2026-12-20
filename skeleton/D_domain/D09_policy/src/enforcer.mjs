/**
 * D09 权限策略内核 · 判定器（enforce）。
 * 重画自 Casbin 的 PERM 判定：some(allow) —— 只要有一条策略匹配即为允许。
 * 纯函数：输入模型 + 策略集合 + 请求 → 布尔；零 IO、零外部依赖、零全局状态。
 *
 * 本批 matcher 语义（与内建模型字符串一致，代码直译、不 eval）：
 *   基础 RBAC：g(r.sub,p.sub) && r.obj==p.obj && r.act==p.act
 *   domain RBAC：g(r.sub,p.sub,r.dom) && r.dom==p.dom && r.obj==p.obj && r.act==p.act
 * 通配：策略 act 为 '*' 匹配任意 act（沿用现有 createRolePolicy 的 admin 口径）。
 */

import { builtinModel, validateModel } from './model.mjs';

/** 通配符号 */
export const WILDCARD = '*';

/**
 * 创建判定器。params:
 *   model  - 模型对象或内建名字符串（'rbac' / 'rbac-domain'）
 *   policy - createPolicySet 实例
 * 返回 { enforce, model, ... }；模型非法返回 null（不抛错，失败策略交调用方）。
 */
export function createEnforcer(model, policy) {
  const m = typeof model === 'string' ? builtinModel(model) : model;
  if (!m || !validateModel(m).ok) return null;
  if (!policy || typeof policy.rolesOf !== 'function' || typeof policy.snapshotPolicies !== 'function') return null;

  const domain = m.role.domain === true;

  /**
   * enforce(sub, obj, act) 或 domain 模型 enforce(sub, dom, obj, act)。
   * 返回布尔；参数个数不符返回 false（失败关闭）。
   */
  function enforce(...args) {
    const fields = m.request;
    if (args.length !== fields.length) return false;
    const r = {};
    for (let i = 0; i < fields.length; i++) r[fields[i]] = args[i];

    const subjectRoles = new Set(policy.rolesOf(r.sub, domain ? r.dom : undefined));
    const rows = policy.snapshotPolicies();
    for (const p of rows) {
      // g(r.sub, p.sub[, r.dom])：subject 的角色闭包须含策略主体
      if (!subjectRoles.has(p.sub)) continue;
      // r.dom == p.dom（domain 模型）
      if (domain && r.dom !== p.dom) continue;
      // r.obj == p.obj（对象相等；'*' 对象通配亦支持）
      if (p.obj !== WILDCARD && r.obj !== p.obj) continue;
      // r.act == p.act 或策略 act 为 '*'
      if (p.act !== WILDCARD && r.act !== p.act) continue;
      return true; // some(allow)
    }
    return false;
  }

  /**
   * 列出 subject 在某资源上的全部权限点（用于视图裁剪/前端下发）。
   * 返回去重后的 act 数组；含 '*' 时原样返回 ['*']。
   */
  function permissionsOf(subject, domOrObj, objMaybe) {
    const dom = domain ? domOrObj : undefined;
    const obj = domain ? objMaybe : domOrObj;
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

  return Object.freeze({ enforce, permissionsOf, model: m, domain });
}

/**
 * 权限组合判定（等价内化自 cool-admin 的 checkPerm 业务规则）。
 * 纯函数：把「单一权限点」与「or/and 组合」统一收敛到同一个 can 判定上。
 *   - 字符串：直接 can
 *   - { or: [...] }：任一满足即真
 *   - { and: [...] }：全部满足才真
 * 这是业务规则，不是 UI 逻辑——故进内核，前端 v-permission 只是它的表现层调用。
 */
export function checkPerm(can, value) {
  if (!value) return false;
  if (typeof value === 'string') return can(value);
  if (typeof value === 'object') {
    if (Array.isArray(value.or)) return value.or.some((v) => checkPerm(can, v));
    if (Array.isArray(value.and)) return value.and.every((v) => checkPerm(can, v));
  }
  return false;
}

/**
 * 一次性判定便捷函数：给定模型 + 策略行数组 + 角色边数组 + 请求。
 * 内部构造 policy/enforcer，用完即弃——适合无状态场景。
 */
export function enforceWith(model, policyRows, roleEdges, request) {
  const m = typeof model === 'string' ? builtinModel(model) : model;
  if (!m || !validateModel(m).ok) return false;
  const domain = m.role.domain === true;
  const ps = createPolicySetInline(domain, policyRows, roleEdges);
  const enf = createEnforcer(m, ps);
  return enf ? enf.enforce(...request) : false;
}

function createPolicySetInline(domain, rows, edges) {
  const R = domain ? 4 : 3;
  const policies = (rows || []).map((row) =>
    domain
      ? { sub: row[0], dom: row[1], obj: row[2], act: row[3] }
      : { sub: row[0], dom: null, obj: row[1], act: row[2] },
  );
  const es = (edges || []).map((e) => domain
    ? { child: e[0], parent: e[1], dom: e[2] }
    : { child: e[0], parent: e[1], dom: null },
  );
  return {
    rolesOf(subject, dom) {
      const out = [];
      const seen = new Set();
      const stack = [subject];
      while (stack.length) {
        const cur = stack.pop();
        if (seen.has(cur)) continue;
        seen.add(cur);
        out.push(cur);
        for (const e of es) {
          if (e.child !== cur) continue;
          if (domain && e.dom !== dom) continue;
          if (!seen.has(e.parent)) stack.push(e.parent);
        }
      }
      return out;
    },
    snapshotPolicies() { return policies.map((p) => ({ ...p })); },
  };
}
