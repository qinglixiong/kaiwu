// B07 资源契约公开面：校验/定义 + 访问器（常量与归一化核心在 resource-contract-core.mjs）。
import {
  RESOURCE_CONTRACT_SCHEMA,
  CRUD_VERBS,
  V2_COMMON_VERBS,
  V2_SPECIAL_VERBS,
  ContractError,
  fail,
  isResourceContract,
  buildResourceContract,
} from './resource-contract-core.mjs';

export {
  RESOURCE_CONTRACT_SCHEMA,
  FIELD_TYPES,
  RELATION_TYPES,
  CRUD_VERBS,
  V2_COMMON_VERBS,
  V2_SPECIAL_VERBS,
  ContractError,
  isResourceContract,
} from './resource-contract-core.mjs';

export function defineResourceContract(input) {
  return buildResourceContract(input);
}

export function fieldOf(contract, fieldName) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return contract.fields.find((f) => f.name === fieldName) ?? null;
}

export function permissionsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  const p = contract.permissionPrefix;
  return Object.freeze({
    list: `${p}:list`,
    add: `${p}:add`,
    update: `${p}:update`,
    remove: `${p}:remove`,
  });
}

/** 所有可路由动词：S26 六动作 + v2 通用动作 +（软删除时）restore/purge + workflow 动作。 */
export function allVerbsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  const verbs = [...CRUD_VERBS, ...V2_COMMON_VERBS];
  if (contract.softDelete) verbs.push(...V2_SPECIAL_VERBS);
  if (contract.workflow) verbs.push(...Object.keys(contract.workflow.actions));
  return Object.freeze([...new Set(verbs)]);
}

export function actionOf(contract, verb) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  if (!allVerbsOf(contract).includes(verb)) fail(`不支持的资源动作：${String(verb)}`, 'ACTION_UNSUPPORTED');
  return `api/${contract.name}/${verb}`;
}

/** S26 兼容：固定返回六动作。 */
export function actionsOf(contract) {
  return Object.freeze(CRUD_VERBS.map((verb) => actionOf(contract, verb)));
}

/** v2：返回契约声明的全部动作路由。 */
export function allActionsOf(contract) {
  return Object.freeze(allVerbsOf(contract).map((verb) => actionOf(contract, verb)));
}

export function workflowActionsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  if (!contract.workflow) return Object.freeze([]);
  return Object.freeze(Object.values(contract.workflow.actions));
}

export function writableFieldsOf(contract) {
  return Object.freeze(contract.fields.filter((f) => !f.readonly));
}

export function publicFieldsOf(contract) {
  return Object.freeze(contract.fields.filter((f) => f.list));
}

/** 仅写不落库的虚拟字段（如密码）：参与校验/写权限，但不进入存储与响应。 */
export function virtualFieldsOf(contract) {
  return Object.freeze(contract.fields.filter((f) => f.persist === false));
}

export function useCaseOf(contract, name) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return (contract.useCases ?? []).find((u) => u.name === name) ?? null;
}

export function automationsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return contract.automations ?? Object.freeze([]);
}

export function approvalOf(contract, name) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return (contract.approvals ?? []).find((a) => a.name === name) ?? null;
}

export function rowPolicyOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return contract.rowPolicy ?? null;
}

export function encryptedFieldsOf(contract) {
  if (!isResourceContract(contract)) fail('不是合法的资源契约');
  return Object.freeze(contract.fields.filter((f) => f.encrypted === true));
}
