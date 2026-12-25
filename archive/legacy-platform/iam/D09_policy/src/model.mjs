/**
 * D09 权限策略内核 · 模型配置（model-as-config）。
 * 重画自 Casbin 的 PERM 元模型（request/policy/role/effect/matcher），
 * 但实现全部自写、零外部依赖、零 IO——模型是纯数据，可注入、可冻结。
 *
 * 支持的模型形态（本批）：
 *   - basic RBAC：r = sub, obj, act；g = _, _
 *   - domain RBAC：r = sub, dom, obj, act；g = _, _, _
 *
 * 约束：模型一旦被 createEnforcer 接纳即冻结；改模型 = 换一套装配，不在运行时偷改。
 * ABAC 与多 effect 属新能力，须显式 model.abac=true 开启；缺省严格保持 some(allow) 旧语义。
 */

import { EFFECT_STRATEGIES, validateCondition } from './abac.mjs';

/** 内建模型：基础 RBAC（对应 Casbin rbac_model.conf） */
export const MODEL_RBAC = Object.freeze({
  request: Object.freeze(['sub', 'obj', 'act']),
  policy: Object.freeze(['sub', 'obj', 'act']),
  role: Object.freeze({ arity: 2, domain: false }), // g = _, _
  effect: 'some(allow)',
  matcher: 'g(r.sub,p.sub) && r.obj==p.obj && r.act==p.act',
});

/** 内建模型：带 domain 的多租户 RBAC（对应 rbac_with_domains_model.conf） */
export const MODEL_RBAC_DOMAIN = Object.freeze({
  request: Object.freeze(['sub', 'dom', 'obj', 'act']),
  policy: Object.freeze(['sub', 'dom', 'obj', 'act']),
  role: Object.freeze({ arity: 3, domain: true }), // g = _, _, _
  effect: 'some(allow)',
  matcher: 'g(r.sub,p.sub,r.dom) && r.dom==p.dom && r.obj==p.obj && r.act==p.act',
});

/** 内建模型：显式开启 ABAC（属性条件；effect 仍为 some(allow)） */
export const MODEL_ABAC = Object.freeze({
  request: Object.freeze(['sub', 'obj', 'act', 'attr']),
  policy: Object.freeze(['sub', 'obj', 'act']),
  role: Object.freeze({ arity: 2, domain: false }),
  effect: 'some(allow)',
  matcher: MODEL_RBAC.matcher,
  abac: true,
});

/** 内建模型：显式开启 ABAC + 多 effect（deny-override） */
export const MODEL_ABAC_DENY_OVERRIDE = Object.freeze({
  request: Object.freeze(['sub', 'dom', 'obj', 'act', 'attr']),
  policy: Object.freeze(['sub', 'dom', 'obj', 'act']),
  role: Object.freeze({ arity: 3, domain: true }),
  effect: 'deny-override',
  matcher: MODEL_RBAC_DOMAIN.matcher,
  abac: true,
});

const BUILTIN = Object.freeze({
  rbac: MODEL_RBAC,
  'rbac-domain': MODEL_RBAC_DOMAIN,
  abac: MODEL_ABAC,
  'abac-deny-override': MODEL_ABAC_DENY_OVERRIDE,
});

/**
 * 取内建模型；名称未知返回 null（不抛错，交给调用方决定失败策略）。
 */
export function builtinModel(name) {
  return BUILTIN[name] || null;
}

/**
 * 校验模型对象是否结构合法。返回 { ok, errors[] }。
 * 纯校验，不修改入参。
 */
export function validateModel(model) {
  const errors = [];
  if (!model || typeof model !== 'object') return { ok: false, errors: ['模型必须是对象'] };
  for (const k of ['request', 'policy']) {
    if (!Array.isArray(model[k]) || model[k].length === 0) {
      errors.push(`model.${k} 必须是非空字符串数组`);
    } else if (model[k].some((x) => typeof x !== 'string' || !x)) {
      errors.push(`model.${k} 含非法字段名`);
    }
  }
  if (!model.role || typeof model.role !== 'object' || ![2, 3].includes(model.role.arity)) {
    errors.push('model.role.arity 必须是 2 或 3');
  }
  if (model.role && model.role.domain !== (model.role.arity === 3)) {
    errors.push('model.role.domain 必须与 arity 一致（arity=3 才带 domain）');
  }
  const abacOptIn = model.abac === true;
  if (Object.hasOwn(model, 'abac') && !abacOptIn) {
    errors.push('model.abac 若出现必须为 true（ABAC 能力须显式开启）');
  }
  if (abacOptIn) {
    if (![EFFECT_STRATEGIES.SOME_ALLOW, EFFECT_STRATEGIES.DENY_OVERRIDE].includes(model.effect)) {
      errors.push('ABAC 模型的 effect 必须是 some(allow) 或 deny-override');
    }
    if (Object.hasOwn(model, 'condition')) {
      const cond = validateCondition(model.condition);
      if (!cond.ok) errors.push(`model.condition 非法：${cond.errors.join('；')}`);
    }
  } else {
    if (model.effect !== EFFECT_STRATEGIES.SOME_ALLOW) {
      errors.push('本批仅支持 effect=some(allow)（多 effect 须显式开启 model.abac=true）');
    }
    if (Object.hasOwn(model, 'condition')) {
      errors.push('model.condition 须显式开启 model.abac=true');
    }
  }
  if (typeof model.matcher !== 'string' || !model.matcher) errors.push('model.matcher 必须是非空字符串');
  return { ok: errors.length === 0, errors };
}

/**
 * 按模型字段名把位置参数组装成请求对象；长度不符返回 null。
 * 例：fields=['sub','dom','obj','act'] + ['alice','tenant1','data1','read']
 *     → { sub:'alice', dom:'tenant1', obj:'data1', act:'read' }
 */
export function bindRequest(fields, args) {
  if (!Array.isArray(fields) || !Array.isArray(args) || fields.length !== args.length) return null;
  const r = {};
  for (let i = 0; i < fields.length; i++) r[fields[i]] = args[i];
  return r;
}

/**
 * 按模型 policy 字段名把位置参数组装成策略行；长度不符返回 null。
 */
export function bindPolicy(fields, args) {
  return bindRequest(fields, args);
}
