/**
 * C01 应用服务层 · 通用业务资源用例（S26 CRUD + S27 平台化能力）。
 *
 * 一份资源契约 → CRUD 六动作 + 软删除(restore/purge) + 关联校验/include + 流程状态机动作
 * + batchUpdate/batchRemove + import/export(CSV) + 字段级读写权限 + 附件引用校验 + 领域事件。
 * 固定编排：鉴权 → 字段写权限 → 校验/白名单 → 附件/关联 → 数据范围 → 业务守卫/唯一性 → 读写（版本/时间戳）→ 审计 → 事件。
 * 业务规则不写在这里：字段规则/CSV 走 D01 纯函数，数据范围走 D09，查询走 D04，存储只认 DataSource 端口。
 */
import { querySource, aggregateSource } from '#d04';
import { rowInScope } from '#d09';
import { assertVersion } from '#d06';
import {
  validateResourceInput,
  runResourceGuards,
  assertGuardMap,
  csvToObjects,
  objectsToCsv,
} from '#d01';
import {
  NotFoundError,
  UnauthorizedError,
  ForbiddenError,
  ValidationError,
  RuleViolationError,
} from './errors.mjs';
import { bindCrudWrappers } from './crud-kit-wiring.mjs';

const RESOURCE_SCHEMA = 'resource-contract/1';
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function configError(message) {
  const error = new Error(`CRUD 装配配置错误：${message}`);
  error.status = 500;
  error.code = 'CRUD_CONFIG_INVALID';
  return error;
}

function permissionMapOf(contract) {
  const p = contract.permissionPrefix;
  const base = {
    list: `${p}:list`,
    add: `${p}:add`,
    update: `${p}:update`,
    remove: `${p}:remove`,
  };
  if (contract.softDelete) base.restore = `${p}:restore`;
  return Object.freeze(base);
}

function normalizeDirection(value, fallback = 'asc') {
  if (value === undefined) return fallback;
  if (value !== 'asc' && value !== 'desc') throw new ValidationError('排序方向只支持 asc/desc', { direction: '只支持 asc/desc' });
  return value;
}

function readPermOf(contract, field) {
  if (field.readPermission) return field.readPermission;
  if (field.sensitive) return `${contract.permissionPrefix}:read:${field.name}`;
  return null;
}

function writePermOf(contract, field) {
  if (field.writePermission) return field.writePermission;
  if (field.sensitive) return `${contract.permissionPrefix}:write:${field.name}`;
  return null;
}

function fileKeyOf(value) {
  if (typeof value === 'string') return value;
  if (isPlainObject(value) && typeof value.key === 'string') return value.key;
  return null;
}

function validateCrudDeps(contract, deps) {
  if (!contract || typeof contract !== 'object' || contract.schema !== RESOURCE_SCHEMA) throw configError('需要 B07 资源契约');
  if (!Array.isArray(contract.fields) || !contract.fields.length) throw configError('契约缺少 fields');
  if (!isPlainObject(deps)) throw configError('deps 必须是对象');
  const {
    source, ids, policy, audit, clock, logger, guards = {},
    relatedSources, events, files,
  } = deps;
  if (!source || typeof source.get !== 'function' || typeof source.list !== 'function' || typeof source.save !== 'function' || typeof source.remove !== 'function') {
    throw configError('source 必须实现 DataSource 端口（get/list/save/remove）');
  }
  if (!ids || typeof ids.newId !== 'function') throw configError('ids.newId 必填');
  if (!policy || typeof policy.can !== 'function') throw configError('policy.can(user, permission) 必填');
  if (typeof policy.scope !== 'function') throw configError('policy.scope(user) 必填（数据范围不能缺省放行）');
  if (contract.timestamps && (!clock || typeof clock.now !== 'function')) throw configError('契约启用了 timestamps，必须注入 clock.now()');
  if (contract.audit && !(typeof audit === 'function' || (audit && typeof audit.record === 'function'))) {
    throw configError('契约启用了 audit，必须注入审计端口（audit.record 或函数）');
  }
  if (events !== undefined && events !== null && typeof events !== 'function' && typeof events.emit !== 'function') {
    throw configError('events 必须是函数或带 emit 方法的对象');
  }
  if (files !== undefined && files !== null && (typeof files !== 'object' || typeof files.exists !== 'function')) {
    throw configError('files 必须是带 exists(key) 方法的对象');
  }
  return { source, ids, policy, audit, clock, logger, guards, relatedSources, events, files };
}

/**
 * @param {object} contract B07 defineResourceContract 产物（普通冻结对象）
 * @param {object} deps
 * @param {object} deps.source DataSource 端口
 * @param {{newId: () => string}} deps.ids ID 生成端口
 * @param {{can: Function, scope: Function}} deps.policy 权限与数据范围策略
 * @param {object|Function} [deps.audit] 审计端口（contract.audit=true 时必填）
 * @param {{now: () => number}} [deps.clock] 时钟端口
 * @param {Record<string, Function>} [deps.guards] D01 纯函数守卫映射
 * @param {object|Function} [deps.logger] 可选日志端口
 * @param {Record<string, object>|Function} [deps.relatedSources] 关联资源数据源（契约含 relations 时必填）
 * @param {Function|{emit: Function}} [deps.events] 领域事件端口（可选）
 * @param {{exists: Function}} [deps.files] 文件引用校验端口（契约含 file 字段时必填）
 */
export function defineCrudModule(contract, deps = {}) {
  const __ctx = {};
  Object.defineProperties(__ctx, { 'ForbiddenError': { get: () => ForbiddenError, enumerable: true }, 'NotFoundError': { get: () => NotFoundError, enumerable: true }, 'RuleViolationError': { get: () => RuleViolationError, enumerable: true }, 'UnauthorizedError': { get: () => UnauthorizedError, enumerable: true }, 'ValidationError': { get: () => ValidationError, enumerable: true }, 'aggregateSource': { get: () => aggregateSource, enumerable: true }, 'assertVersion': { get: () => assertVersion, enumerable: true }, 'configError': { get: () => configError, enumerable: true }, 'csvToObjects': { get: () => csvToObjects, enumerable: true }, 'fileKeyOf': { get: () => fileKeyOf, enumerable: true }, 'isPlainObject': { get: () => isPlainObject, enumerable: true }, 'normalizeDirection': { get: () => normalizeDirection, enumerable: true }, 'objectsToCsv': { get: () => objectsToCsv, enumerable: true }, 'querySource': { get: () => querySource, enumerable: true }, 'readPermOf': { get: () => readPermOf, enumerable: true }, 'rowInScope': { get: () => rowInScope, enumerable: true }, 'runResourceGuards': { get: () => runResourceGuards, enumerable: true }, 'validateResourceInput': { get: () => validateResourceInput, enumerable: true }, 'writePermOf': { get: () => writePermOf, enumerable: true }, 'contract': { get: () => contract, enumerable: true }, 'deps': { get: () => deps, enumerable: true }, 'relations': { get: () => relations, enumerable: true }, 'softDelete': { get: () => softDelete, enumerable: true }, 'workflow': { get: () => workflow, enumerable: true }, 'fileFields': { get: () => fileFields, enumerable: true }, 'workflowGuardNames': { get: () => workflowGuardNames, enumerable: true }, 'allGuardNames': { get: () => allGuardNames, enumerable: true }, 'perms': { get: () => perms, enumerable: true }, 'fieldNames': { get: () => fieldNames, enumerable: true }, 'sourceFields': { get: () => sourceFields, enumerable: true }, 'uniqueFields': { get: () => uniqueFields, enumerable: true }, 'scopeFields': { get: () => scopeFields, enumerable: true }, 'title': { get: () => title, enumerable: true }, 'sensitiveFields': { get: () => sensitiveFields, enumerable: true }, 'writeGuardedFields': { get: () => writeGuardedFields, enumerable: true }, 'virtualFields': { get: () => virtualFields, enumerable: true }, 'virtualFieldNames': { get: () => virtualFieldNames, enumerable: true }, 'stateField': { get: () => stateField, enumerable: true }, 'canFilterField': { get: () => canFilterField, enumerable: true }, 'source': { get: () => source, enumerable: true }, 'ids': { get: () => ids, enumerable: true }, 'policy': { get: () => policy, enumerable: true }, 'audit': { get: () => audit, enumerable: true }, 'clock': { get: () => clock, enumerable: true }, 'logger': { get: () => logger, enumerable: true }, 'guards': { get: () => guards, enumerable: true }, 'relatedSources': { get: () => relatedSources, enumerable: true }, 'events': { get: () => events, enumerable: true }, 'files': { get: () => files, enumerable: true } });
  const { source, ids, policy, audit, clock, logger, guards, relatedSources, events, files } = validateCrudDeps(contract, deps);

  const relations = Array.isArray(contract.relations) ? contract.relations : [];
  const softDelete = contract.softDelete && typeof contract.softDelete === 'object'
    ? contract.softDelete
    : contract.softDelete === true ? { deletedField: 'deleted', deletedAtField: 'deletedAt' } : null;
  const workflow = contract.workflow && typeof contract.workflow === 'object' ? contract.workflow : null;
  const fileFields = contract.fields.filter((f) => f.type === 'file');
  if (fileFields.length && !files) throw configError('契约含 file 字段，必须注入 files.exists(key) 校验文件引用');
  if (relations.length && !relatedSources) throw configError('契约声明了 relations，必须注入 relatedSources');
  const workflowGuardNames = workflow ? Object.values(workflow.actions ?? {}).flatMap((a) => a.guards ?? []) : [];
  const allGuardNames = [...new Set([...(contract.guards ?? []), ...workflowGuardNames])];
  assertGuardMap(guards, allGuardNames);

  const perms = permissionMapOf(contract);
  const fieldNames = new Set(contract.fields.map((f) => f.name));
  const sourceFields = Array.isArray(source.fields) ? new Set(source.fields) : null;
  const uniqueFields = contract.fields.filter((f) => f.unique);
  const scopeFields = contract.dataScope ?? { ownerField: 'id', deptField: 'deptId' };
  const title = contract.title || contract.name;
  const sensitiveFields = contract.fields.filter((f) => readPermOf(contract, f));
  const writeGuardedFields = contract.fields.filter((f) => writePermOf(contract, f));
  const virtualFields = contract.fields.filter((f) => f.persist === false);
  const virtualFieldNames = new Set(virtualFields.map((f) => f.name));
  const stateField = workflow?.stateField ?? null;

  const canFilterField = (name) => name === 'id' || fieldNames.has(name) || (sourceFields ? sourceFields.has(name) : false);

  const W = bindCrudWrappers(__ctx);
  Object.assign(__ctx, W);

  if (relations.length) {
    for (const rel of relations) {
      W.requireRelated(rel.target);
      if (rel.type === 'manyToMany') W.requireRelated(rel.through);
    }
  }

  return Object.freeze({
    resource: contract.name,
    contract,
    permissions: perms,
    list: W.list,
    page: W.page,
    info: W.info,
    add: W.add,
    update: W.update,
    remove: W.remove,
    restore: W.restore,
    purge: W.purge,
    batchUpdate: W.batchUpdate,
    batchRemove: W.batchRemove,
    importRows: W.importRows,
    exportRows: W.exportRows,
    projectRow: W.projectRow,
    dispatch: W.dispatch,
  });
}
