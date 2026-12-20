/**
 * S17 双跑等价测试：旧 createRolePolicy（control） vs D09 内核 createD09RolePolicy（candidate）。
 * 全组合比对 can()/permissionsOf() 返回值；差异清零才证明可装配替换。
 * 纯测试，无 node 内置依赖。
 */
import assert from 'node:assert/strict';
import { createD09RolePolicy, createRolePolicy, DEFAULT_ROLE_PERMISSIONS } from '../src/policy.mjs';

const roleSets = [
  DEFAULT_ROLE_PERMISSIONS,
  { admin: ['*'], editor: ['post:read', 'post:write'], guest: ['post:read'] },
  {}, // 空角色表
];

const probes = [
  ...Object.keys(DEFAULT_ROLE_PERMISSIONS),
  'editor', 'guest', 'ghost', '', null, undefined,
];
const permissions = [
  'self:read', 'self:write', 'admin:write', 'anything:at:all',
  'post:read', 'post:write', '*', '', 'unknown:perm', null, undefined,
];

let checked = 0;
const diffs = [];

for (const rolePermissions of roleSets) {
  const control = createRolePolicy(rolePermissions);
  const candidate = createD09RolePolicy(rolePermissions);

  for (const role of probes) {
    for (const permission of permissions) {
      const a = control.can(role, permission);
      const b = candidate.can(role, permission);
      checked++;
      if (a !== b) diffs.push(`can(${JSON.stringify(role)}, ${JSON.stringify(permission)}): control=${a} candidate=${b}`);
    }
  }

  for (const role of probes) {
    const a = control.permissionsOf(role).slice().sort().join(',');
    const b = candidate.permissionsOf(role).slice().sort().join(',');
    checked++;
    if (a !== b) diffs.push(`permissionsOf(${JSON.stringify(role)}): control=${a} candidate=${b}`);
  }
}

assert.equal(diffs.length, 0, `双跑差异不为零（${diffs.length} 项）：\n- ${diffs.slice(0, 20).join('\n- ')}`);
console.log(`S17 双跑等价通过：${checked} 个组合，新旧实现返回值完全一致（差异 0）`);
