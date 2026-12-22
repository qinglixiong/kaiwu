/**
 * D09 权限套选型门面（变体点 D09_permission_rules）。
 * 基线＝sets/scaffold（scaffold-master 权限＋数据范围）；变体＝sets/cooladmin（cool-admin 菜单/权限语义）。
 * 「按配置装配」由这里落地：resolvePermissionSet(config) 依 config.permissionSet 选套，缺省回退基线 scaffold。
 * 两套共享 casbin 内核（model/policy/enforcer），差异只在权限/菜单语义；数据范围仅 scaffold 套提供。
 */
import * as scaffold from './sets/scaffold/scaffold-permission.mjs';
import * as scaffoldScope from './sets/scaffold/data-scope.mjs';
import * as cooladminMenu from './sets/cooladmin/menu-model.mjs';
import * as cooladminPerm from './sets/cooladmin/check-perm.mjs';
import INTENT_VOCAB from './intent-vocabulary.json' with { type: 'json' };

export const PERMISSION_SETS = Object.freeze({
  scaffold: Object.freeze({
    name: 'scaffold',
    ...scaffold,
    ...scaffoldScope,
  }),
  cooladmin: Object.freeze({
    name: 'cooladmin',
    ...cooladminMenu,
    ...cooladminPerm,
  }),
});

/** 依配置选权限套；未知/缺省回退基线 scaffold（失败不抛，回退默认）。 */
export function resolvePermissionSet(config = {}) {
  const key = config && config.permissionSet;
  return PERMISSION_SETS[key] ?? PERMISSION_SETS.scaffold;
}

/**
 * 意图词 → 权限套适配（R-SEM-01/02 第四道：换权限套业务零改动）。
 * 业务只声明 (intent, section) 封闭词表；由本桥接把意图词翻译成所选权限套的原生权限点与超管口径。
 * 词表外一律默认拒绝（fail-closed）；非法权限套显式报错，避免静默回退掩盖装配错误。
 *
 * @param {'scaffold'|'cooladmin'} name 权限套名
 * @param {{user?:object, roleCodes?:string[], roleIds?:number[], roleLabels?:string[], permissions?:string[]}} grant 该套原生授权事实
 * @param {Record<string,string>} [mapping] 意图词（section:intent）→ 该套原生权限点；缺省恒等映射
 * @returns {(intent:string, section:string) => boolean}
 */
export function createIntentAuthorizer(name, grant = {}, mapping = {}) {
  const set = PERMISSION_SETS[name];
  if (!set) throw new Error(`未知权限套：${String(name)}（可选 ${Object.keys(PERMISSION_SETS).join('/')}）`);
  const { user = { status: 1 }, roleCodes = [], roleIds = [], roleLabels = [], permissions = [] } = grant;
  const intents = INTENT_VOCAB.intents;
  const sections = INTENT_VOCAB.sections;
  return function can(intent, section) {
    if (!intents.includes(intent) || !sections.includes(section)) return false;
    const code = mapping[`${section}:${intent}`] ?? `${section}:${intent}`;
    if (name === 'scaffold') return set.hasPermission({ user, roleCodes, permissions }, code);
    if (name === 'cooladmin') {
      if (set.isSuperRole(roleIds) || set.isAdminRole(roleLabels)) return true;
      return set.checkPerm((p) => permissions.includes(p), code);
    }
    return false;
  };
}
