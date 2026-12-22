// B07 资源契约字段/关系访问器（由 index.mjs 聚合公开）。
import { fail, isResourceContract } from './resource-contract-core.mjs';

export function relationOf(contract, name) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return contract.relations.find((r) => r.name === name) ?? null;
}

export function relationsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return contract.relations ?? Object.freeze([]);
}

export function sensitiveFieldsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return Object.freeze(contract.fields.filter((f) => f.sensitive || f.readPermission || f.writePermission));
}

/** 字段读权限点（显式 readPermission 优先；sensitive 默认 <prefix>:read:<field>）。 */
export function readPermissionOf(contract, field) {
  if (field.readPermission) return field.readPermission;
  if (field.sensitive) return `${contract.permissionPrefix}:read:${field.name}`;
  return null;
}

/** 字段写权限点（显式 writePermission 优先；sensitive 默认 <prefix>:write:<field>）。 */
export function writePermissionOf(contract, field) {
  if (field.writePermission) return field.writePermission;
  if (field.sensitive) return `${contract.permissionPrefix}:write:${field.name}`;
  return null;
}
