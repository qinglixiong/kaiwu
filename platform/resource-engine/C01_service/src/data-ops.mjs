/**
 * C01 应用服务层 · 数据运营用例（S30）
 * 权限进阶与敏感保护、行级条件、共享协作者、字段级加密读写的统一数据访问入口；
 * 列表/详情/更新/删除/导出/报表全部走同一套访问判定，避免各处口径分叉。
 * 业务规则来自 D01/D09 纯函数；存储只认 DataSource 端口；加密由注入的密码学适配器完成。
 */
import { readPermissionOf, writePermissionOf, permissionsOf, fieldOf } from '#b07';
import { rowInScope } from '#d09';
import {
  validateResourceInput,
  compileRowCondition,
  deptSubtreeIds,
  allowsFieldRead,
  allowsFieldWrite,
  isShareActive,
  maskFields,
} from '#d01';
import {
  NotFoundError, UnauthorizedError, ForbiddenError, ValidationError,
} from './errors.mjs';

import { canImpl, requireUserImpl, requirePermissionImpl, scopeOfImpl, ctxOfImpl, rowInScopeForImpl, rowAllowedImpl, maskAuditImpl, writeAuditImpl, aadOfImpl, projectRowImpl, encryptFieldsImpl, assertFieldWriteImpl, assertUniqueImpl, isDeletedImpl, loadRowImpl, invalidateImpl, listKeyImpl, allRowsImpl, secureRowsImpl, listImpl, infoImpl } from './data-ops-helpers.mjs';
import { createImpl, updateImpl, removeImpl, shareImpl, revokeShareImpl, exportRowsImpl } from './data-ops-helpers-2.mjs';
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => (v === undefined ? undefined : structuredClone(v));

function configError(message) {
  const error = new Error(`数据运营装配配置错误：${message}`);
  error.status = 500;
  error.code = 'DATAOPS_CONFIG_INVALID';
  return error;
}

function validateDataOpsDeps({ contracts, sources, policy, ids, clock, audit, encryption, cache }) {
  if (!Array.isArray(contracts) || contracts.length === 0) throw configError('需要 contracts');
  if (!isPlainObject(sources)) throw configError('需要 sources {资源名: DataSource}');
  if (!policy || typeof policy.can !== 'function' || typeof policy.scope !== 'function') throw configError('需要 policy {can,scope}');
  if (!ids || typeof ids.newId !== 'function') throw configError('需要 ids.newId');
  if (!clock || typeof clock.now !== 'function') throw configError('需要 clock.now');
  const byName = new Map();
  for (const contract of contracts) {
    if (!contract || typeof contract.name !== 'string') throw configError('契约缺少 name');
    if (byName.has(contract.name)) throw configError(`契约重复：${contract.name}`);
    if (!sources[contract.name] || typeof sources[contract.name].get !== 'function' || typeof sources[contract.name].list !== 'function') {
      throw configError(`资源 ${contract.name} 缺少 DataSource`);
    }
    if ((contract.fields ?? []).some((f) => f.encrypted) && (!encryption || typeof encryption.encrypt !== 'function' || typeof encryption.decrypt !== 'function')) {
      throw configError(`资源 ${contract.name} 声明了 encrypted 字段，必须注入 encryption 适配器`);
    }
    byName.set(contract.name, contract);
  }
  if (typeof audit === 'function' || (audit && typeof audit.record === 'function')) { /* ok */ }
  else if ([...byName.values()].some((c) => c.audit !== false)) throw configError('资源启用审计，必须注入 audit');
  if (cache && (typeof cache.get !== 'function' || typeof cache.set !== 'function' || typeof cache.invalidate !== 'function')) throw configError('cache 必须实现 get/set/invalidate');
  const stats = { cacheHits: 0, cacheMisses: 0, invalidations: 0, writes: 0 };
  return { byName, stats };
}

export function createDataOperations(options = {}) {
  const __ctx = {};
  Object.defineProperties(__ctx, { 'ForbiddenError': { get: () => ForbiddenError, enumerable: true }, 'NotFoundError': { get: () => NotFoundError, enumerable: true }, 'UnauthorizedError': { get: () => UnauthorizedError, enumerable: true }, 'ValidationError': { get: () => ValidationError, enumerable: true }, 'allowsFieldRead': { get: () => allowsFieldRead, enumerable: true }, 'allowsFieldWrite': { get: () => allowsFieldWrite, enumerable: true }, 'compileRowCondition': { get: () => compileRowCondition, enumerable: true }, 'configError': { get: () => configError, enumerable: true }, 'deptSubtreeIds': { get: () => deptSubtreeIds, enumerable: true }, 'isPlainObject': { get: () => isPlainObject, enumerable: true }, 'isShareActive': { get: () => isShareActive, enumerable: true }, 'maskFields': { get: () => maskFields, enumerable: true }, 'permissionsOf': { get: () => permissionsOf, enumerable: true }, 'readPermissionOf': { get: () => readPermissionOf, enumerable: true }, 'rowInScope': { get: () => rowInScope, enumerable: true }, 'validateResourceInput': { get: () => validateResourceInput, enumerable: true }, 'writePermissionOf': { get: () => writePermissionOf, enumerable: true }, 'options': { get: () => options, enumerable: true }, 'byName': { get: () => byName, enumerable: true }, 'stats': { get: () => stats, enumerable: true }, 'contract': { get: () => contract, enumerable: true }, 'source': { get: () => source, enumerable: true }, 'now': { get: () => now, enumerable: true }, 'contracts': { get: () => contracts, enumerable: true }, 'sources': { get: () => sources, enumerable: true }, 'policy': { get: () => policy, enumerable: true }, 'ids': { get: () => ids, enumerable: true }, 'clock': { get: () => clock, enumerable: true }, 'audit': { get: () => audit, enumerable: true }, 'encryption': { get: () => encryption, enumerable: true }, 'cache': { get: () => cache, enumerable: true }, 'cacheTtlMs': { get: () => cacheTtlMs, enumerable: true }, 'deptRows': { get: () => deptRows, enumerable: true }, 'observe': { get: () => observe, enumerable: true }, 'can': { get: () => can, enumerable: true }, 'requireUser': { get: () => requireUser, enumerable: true }, 'requirePermission': { get: () => requirePermission, enumerable: true }, 'scopeOf': { get: () => scopeOf, enumerable: true }, 'ctxOf': { get: () => ctxOf, enumerable: true }, 'rowInScopeFor': { get: () => rowInScopeFor, enumerable: true }, 'rowAllowed': { get: () => rowAllowed, enumerable: true }, 'maskAudit': { get: () => maskAudit, enumerable: true }, 'writeAudit': { get: () => writeAudit, enumerable: true }, 'aadOf': { get: () => aadOf, enumerable: true }, 'projectRow': { get: () => projectRow, enumerable: true }, 'encryptFields': { get: () => encryptFields, enumerable: true }, 'assertFieldWrite': { get: () => assertFieldWrite, enumerable: true }, 'assertUnique': { get: () => assertUnique, enumerable: true }, 'isDeleted': { get: () => isDeleted, enumerable: true }, 'loadRow': { get: () => loadRow, enumerable: true }, 'invalidate': { get: () => invalidate, enumerable: true }, 'listKey': { get: () => listKey, enumerable: true }, 'allRows': { get: () => allRows, enumerable: true }, 'secureRows': { get: () => secureRows, enumerable: true }, 'list': { get: () => list, enumerable: true }, 'info': { get: () => info, enumerable: true }, 'create': { get: () => create, enumerable: true }, 'update': { get: () => update, enumerable: true }, 'remove': { get: () => remove, enumerable: true }, 'share': { get: () => share, enumerable: true }, 'revokeShare': { get: () => revokeShare, enumerable: true }, 'exportRows': { get: () => exportRows, enumerable: true } });
  const {
    contracts, sources, policy, ids, clock, audit, encryption,
    cache, cacheTtlMs = 60000, deptRows = [], observe,
  } = options;
  const { byName, stats } = validateDataOpsDeps({ contracts, sources, policy, ids, clock, audit, encryption, cache });
  const contract = (name) => {
    const c = byName.get(name);
    if (!c) throw new NotFoundError('资源', name);
    return c;
  };
  const source = (name) => sources[name];
  const now = () => {
    const t = clock.now();
    return t instanceof Date ? t.getTime() : Number(t);
  };

  const can = (...args) => canImpl(__ctx, ...args);
  const requireUser = (...args) => requireUserImpl(__ctx, ...args);
  const requirePermission = (...args) => requirePermissionImpl(__ctx, ...args);
  const scopeOf = (...args) => scopeOfImpl(__ctx, ...args);
  const ctxOf = (...args) => ctxOfImpl(__ctx, ...args);
  const rowInScopeFor = (...args) => rowInScopeForImpl(__ctx, ...args);
  const rowAllowed = (...args) => rowAllowedImpl(__ctx, ...args);
  const maskAudit = (...args) => maskAuditImpl(__ctx, ...args);
  const writeAudit = (...args) => writeAuditImpl(__ctx, ...args);
  const aadOf = (...args) => aadOfImpl(__ctx, ...args);
  const projectRow = (...args) => projectRowImpl(__ctx, ...args);
  const encryptFields = (...args) => encryptFieldsImpl(__ctx, ...args);
  const assertFieldWrite = (...args) => assertFieldWriteImpl(__ctx, ...args);
  const assertUnique = (...args) => assertUniqueImpl(__ctx, ...args);
  const isDeleted = (...args) => isDeletedImpl(__ctx, ...args);
  const loadRow = (...args) => loadRowImpl(__ctx, ...args);
  const invalidate = (...args) => invalidateImpl(__ctx, ...args);
  const listKey = (...args) => listKeyImpl(__ctx, ...args);
  const allRows = (...args) => allRowsImpl(__ctx, ...args);

  /** 对大报表读模型/快照行做同一套权限、行级条件、共享、脱敏裁决。 */
  const secureRows = (...args) => secureRowsImpl(__ctx, ...args);

  const list = (...args) => listImpl(__ctx, ...args);

  const info = (...args) => infoImpl(__ctx, ...args);

  const create = (...args) => createImpl(__ctx, ...args);

  const update = (...args) => updateImpl(__ctx, ...args);

  const remove = (...args) => removeImpl(__ctx, ...args);

  const share = (...args) => shareImpl(__ctx, ...args);

  const revokeShare = (...args) => revokeShareImpl(__ctx, ...args);

  const exportRows = (...args) => exportRowsImpl(__ctx, ...args);

  return Object.freeze({
    contract, can, allRows, secureRows, list, info, create, update, remove, share, revokeShare, exportRows,
    invalidate, stats: () => ({ ...stats }), decrypt: (token, opts) => encryption.decrypt(token, opts),
  });
}
