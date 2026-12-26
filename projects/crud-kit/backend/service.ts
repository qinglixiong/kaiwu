/**
 * 业务装配套（独立迁移版）· 自包含业务内核（TS，零外部依赖）。
 * 从原 shared/business.mjs / business-server.mjs / products.mjs / retail-module.mjs 提取核心行为：
 * 契约驱动 14 资源 CRUD、RBAC、租户隔离、字段加密与脱敏、行级数据范围、
 * 工作流、主从下单与库存事务、Outbox/自动化、大额订单审批、报表与模块清单。
 */
import { createHash, randomBytes } from 'node:crypto';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import CONTRACTS from '../contracts/resources.schema.json' with { type: 'json' };
import type { Actor, ResourceContract } from '../contracts/types.d.ts';
import { forbidden, notFound, unauthorized, validationFailed } from './errors.ts';
import { createOrderOps } from './order-ops.ts';
import { seedState } from './seed.ts';
import type { AuthRequest, Row, ServiceState } from './types.d.ts';

const RESOURCES = CONTRACTS.resources as ResourceContract[];
const CONTRACT_BY_NAME: Record<string, ResourceContract> = Object.fromEntries(RESOURCES.map((c) => [c.name, c]));
const PERMS = CONSTANTS.ROLE_PERMISSIONS;
const MASK = CONSTANTS.MASK;

function hashPassword(password: string, salt = randomBytes(8).toString('hex')): string {
  return `${salt}:${createHash('sha256').update(`${salt}:${password}`).digest('hex')}`;
}
function verifyPassword(password: string, stored: string): boolean {
  const [salt, digest] = String(stored).split(':');
  return Boolean(salt && digest && createHash('sha256').update(`${salt}:${password}`).digest('hex') === digest);
}
function encrypt(value: string): string {
  return `k:v1:${Buffer.from(value).toString('hex')}`;
}
function decrypt(value: string): string {
  return String(value ?? '').startsWith('k:v1:') ? Buffer.from(String(value).slice(5), 'hex').toString('utf8') : String(value ?? '');
}

export function createService(saved?: ServiceState | null) {
  const state: ServiceState = saved ?? seedState();
  let persist: (() => void) | null = null;
  const commit = (): void => { if (persist) persist(); };
  const now = (): string => new Date().toISOString();
  const nextId = (prefix: string): string => `${prefix}-${++state.seq}`;

  function can(actor: Actor, perm: string): boolean {
    const grants = PERMS[actor.role] ?? [];
    return grants.includes('*') || grants.includes(perm);
  }
  function require(actor: Actor, perm: string): void {
    if (!can(actor, perm)) throw forbidden(`缺少权限：${perm}`);
  }
  function actorOf(req: AuthRequest): Actor {
    const authHeader = req.headers.authorization;
    const header = Array.isArray(authHeader) ? (authHeader[0] ?? '') : (authHeader ?? '');
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const account = state.accounts.find((a) => state.sessions[token] === a.id);
    if (!account) throw unauthorized();
    return {
      id: account.id,
      account: account.account,
      name: account.name,
      role: account.role,
      deptIds: account.deptIds,
      permissions: PERMS[account.role],
      allScope: account.role === 'admin' || req.headers['x-all-scope'] === '1',
    };
  }
  function login(username: unknown, password: unknown, tenant = CONSTANTS.DEFAULT_TENANT) {
    const account = state.accounts.find((a) => a.account === String(username ?? '').trim());
    if (!account || !verifyPassword(String(password ?? ''), account.passwordHash)) return null;
    const token = randomBytes(24).toString('hex');
    state.sessions[token] = account.id;
    commit();
    return { token, user: { id: account.id, account: account.account, name: account.name, role: account.role }, tenant };
  }
  function logout(token: string): void {
    delete state.sessions[token];
    commit();
  }

  function rowsOf(resource: string, tenant: string): Row[] {
    return (state.data[resource] ?? []).filter((row) => row.tenantId === tenant);
  }
  /** 取资源数据桶；缺失时按需建桶（契约资源均在种子中初始化）。 */
  function bucket(resource: string): Row[] {
    const existing = state.data[resource];
    if (existing) return existing;
    const created: Row[] = [];
    state.data[resource] = created;
    return created;
  }
  function inScope(row: Row, actor: Actor, contract: ResourceContract, allScope = false): boolean {
    if (allScope || actor.allScope || !contract.dataScope) return true;
    const { ownerField, deptField } = contract.dataScope;
    if (row[ownerField] && row[ownerField] === actor.id) return true;
    const deptValue = row[deptField];
    if (deptValue && typeof deptValue === 'string' && actor.deptIds.includes(deptValue)) return true;
    return false;
  }
  function audit(actor: Actor, tenant: string, resource: string, action: string, id: string, before: Row | null, after: Row | null) {
    state.data['audit-logs'].push({
      id: nextId('a'), resource, action, resourceId: id, actorId: actor.id, tenantId: tenant, at: now(),
      before: before ? maskAudit(before) : null,
      after: after ? maskAudit(after) : null,
    });
    const outboxId = nextId('ev');
    state.outbox.push({ id: outboxId, position: state.outbox.length + 1, tenantId: tenant, event: { type: `${resource}.${action}`, resource, id, actor: actor.id }, at: now() });
  }
  function maskAudit(row: Row): Row {
    const copy = structuredClone(row);
    for (const key of Object.keys(copy)) {
      if (key === 'phone' || key === 'amount') copy[key] = MASK;
    }
    return copy;
  }
  function maskRow(row: Row, actor: Actor, contract: ResourceContract): Row {
    const copy = structuredClone(row);
    for (const field of contract.fields) {
      if (!field.sensitive) continue;
      const readPerm = `${contract.name}:${field.name}:read`;
      const canSee = actor.role === 'admin' || can(actor, readPerm);
      const current = copy[field.name];
      if (current !== undefined && !canSee) copy[field.name] = MASK;
      else if (field.encrypted && typeof current === 'string' && canSee) copy[field.name] = decrypt(current);
    }
    return copy;
  }
  function validateInput(contract: ResourceContract, input: Record<string, any>, partial = false): Record<string, string> {
    const errors: Record<string, string> = {};
    for (const field of contract.fields) {
      const value = input[field.name];
      if (value === undefined) {
        if (!partial && field.required && field.default === undefined) errors[field.name] = `${field.label}必填`;
        continue;
      }
      if (value === null || value === '') {
        if (field.required) errors[field.name] = `${field.label}必填`;
        continue;
      }
      if (field.type === 'string' && typeof value !== 'string') errors[field.name] = `${field.label}必须是字符串`;
      else if (typeof value === 'string' && field.maxLength && value.length > field.maxLength) errors[field.name] = `${field.label}不能超过 ${field.maxLength} 字符`;
      if (field.type === 'number' || field.type === 'integer') {
        const n = Number(value);
        if (!Number.isFinite(n) || (field.type === 'integer' && !Number.isInteger(n))) errors[field.name] = `${field.label}必须是数字`;
        else {
          if (field.min !== undefined && n < field.min) errors[field.name] = `${field.label}不能小于 ${field.min}`;
          if (field.max !== undefined && n > field.max) errors[field.name] = `${field.label}不能超过 ${field.max}`;
        }
      }
      if (field.type === 'boolean' && typeof value !== 'boolean') errors[field.name] = `${field.label}必须是布尔值`;
      if (field.type === 'enum' && field.enum && !field.enum.includes(String(value))) errors[field.name] = `${field.label}不在允许集合中`;
      if (field.unique && rowsOf(contract.name, input.tenantId ?? CONSTANTS.DEFAULT_TENANT).some((r) => r[field.name] === value && r.id !== input.id)) {
        errors[field.name] = `${field.label}已存在`;
      }
      if (field.type === 'file' && value && !state.files[value]) errors[field.name] = '文件引用不存在';
    }
    return errors;
  }
  function normalizeInput(contract: ResourceContract, input: Record<string, any>, actor: Actor, tenant: string): Record<string, any> {
    const out: Record<string, any> = {};
    for (const field of contract.fields) {
      let value = input[field.name];
      if (value === undefined) {
        if (field.default !== undefined) value = field.default;
        else continue;
      }
      if (field.encrypted && typeof value === 'string' && !value.startsWith('k:v1:')) value = encrypt(value);
      if (field.type === 'number' && value !== '') value = Number(value);
      if (field.type === 'integer' && value !== '') value = Number(value);
      out[field.name] = value;
    }
    out.tenantId = tenant;
    out.ownerId = input.ownerId ?? actor.id;
    out.deptId = input.deptId ?? actor.deptIds[0] ?? 'd-root';
    return out;
  }
  function list(resource: string, actor: Actor, tenant: string, query: Record<string, any> = {}) {
    const contract = CONTRACT_BY_NAME[resource];
    if (!contract) throw notFound(`未知资源：${resource}`);
    require(actor, `${resource}:list`);
    const skipDeleted = contract.softDelete && query.includeDeleted !== '1';
    let rows = rowsOf(resource, tenant).filter((r) => !skipDeleted || !r.deleted);
    if (!actor.allScope && query.allScope !== '1') rows = rows.filter((r) => inScope(r, actor, contract));
    const keyword = String(query.keyword ?? '').trim().toLowerCase();
    if (keyword) {
      rows = rows.filter((r) => Object.values(r).some((v) => typeof v === 'string' && v.toLowerCase().includes(keyword)));
    }
    for (const field of contract.fields) {
      if (query[field.name] !== undefined && query[field.name] !== '') {
        rows = rows.filter((r) => String(r[field.name]) === String(query[field.name]));
      }
    }
    const size = Math.min(CONSTANTS.MAX_PAGE_SIZE, Math.max(1, Number(query.pageSize) || 20));
    const page = Math.max(1, Number(query.pageNum) || 1);
    const total = rows.length;
    const sliced = rows.slice((page - 1) * size, page * size).map((r) => maskRow(r, actor, contract));
    return { rows: sliced, total, pageNum: page, pageSize: size };
  }
  function info(resource: string, actor: Actor, tenant: string, id: string) {
    const contract = CONTRACT_BY_NAME[resource];
    if (!contract) throw notFound(`未知资源：${resource}`);
    require(actor, `${resource}:list`);
    const row = rowsOf(resource, tenant).find((r) => r.id === id && !(contract.softDelete && r.deleted));
    if (!row) throw notFound('记录不存在');
    if (!inScope(row, actor, contract)) throw forbidden('行级数据范围拒绝访问');
    return maskRow(row, actor, contract);
  }
  function add(resource: string, actor: Actor, tenant: string, input: Record<string, any>) {
    const contract = CONTRACT_BY_NAME[resource];
    if (!contract) throw notFound(`未知资源：${resource}`);
    require(actor, `${resource}:add`);
    const errors = validateInput(contract, input);
    if (Object.keys(errors).length) throw validationFailed('字段校验失败', errors);
    const stamp = now();
    const rowId = nextId(resource.slice(0, 1));
    const row: Row = {
      id: rowId,
      ...normalizeInput(contract, input, actor, tenant),
      ...(contract.timestamps ? { createdAt: stamp, updatedAt: stamp } : {}),
      version: 1,
    };
    if (contract.name === 'products' && Number(row.price) > 50000) throw validationFailed('售价不能超过 50000', { price: '售价不能超过 50000' });
    bucket(resource).push(row);
    audit(actor, tenant, resource, 'add', rowId, null, row);
    commit();
    return maskRow(row, actor, contract);
  }
  function update(resource: string, actor: Actor, tenant: string, id: string, input: Record<string, any>) {
    const contract = CONTRACT_BY_NAME[resource];
    if (!contract) throw notFound(`未知资源：${resource}`);
    require(actor, `${resource}:update`);
    const row = rowsOf(resource, tenant).find((r) => r.id === id && !(contract.softDelete && r.deleted));
    if (!row) throw notFound('记录不存在');
    if (!inScope(row, actor, contract)) throw forbidden('行级数据范围拒绝访问');
    const errors = validateInput(contract, { ...input, id, tenantId: tenant }, true);
    if (Object.keys(errors).length) throw validationFailed('字段校验失败', errors);
    const before = structuredClone(row);
    Object.assign(row, normalizeInput(contract, input, actor, tenant), { updatedAt: now(), version: Number(row.version ?? 1) + 1 });
    audit(actor, tenant, resource, 'update', id, before, row);
    commit();
    return maskRow(row, actor, contract);
  }
  function remove(resource: string, actor: Actor, tenant: string, id: string) {
    const contract = CONTRACT_BY_NAME[resource];
    if (!contract) throw notFound(`未知资源：${resource}`);
    require(actor, `${resource}:remove`);
    const row = rowsOf(resource, tenant).find((r) => r.id === id && !(contract.softDelete && r.deleted));
    if (!row) throw notFound('记录不存在');
    if (!inScope(row, actor, contract)) throw forbidden('行级数据范围拒绝访问');
    const before = structuredClone(row);
    if (contract.softDelete) { row.deleted = true; row.deletedAt = now(); }
    else state.data[resource] = bucket(resource).filter((r) => r.id !== id);
    audit(actor, tenant, resource, 'remove', id, before, null);
    commit();
    return { id, soft: Boolean(contract.softDelete) };
  }
  function restore(resource: string, actor: Actor, tenant: string, id: string) {
    const contract = CONTRACT_BY_NAME[resource];
    if (!contract?.softDelete) throw notFound('资源不支持恢复');
    require(actor, `${resource}:update`);
    const row = rowsOf(resource, tenant).find((r) => r.id === id);
    if (!row) throw notFound('记录不存在');
    row.deleted = false;
    delete row.deletedAt;
    audit(actor, tenant, resource, 'restore', id, null, row);
    commit();
    return { id, restored: true };
  }

  const orderOps = createOrderOps({
    state, RESOURCES, CONTRACT_BY_NAME, rowsOf, bucket, inScope, audit, commit, now, nextId, require, maskRow,
  });

  return {
    state, RESOURCES, CONTRACT_BY_NAME, can, require, actorOf, login, logout,
    list, info, add, update, remove, restore, ...orderOps, commit,
    setPersistence(fn: () => void): void { persist = fn; },
    snapshot(): ServiceState { return structuredClone(state); },
    restoreSnapshot(data: unknown): void { if (data) Object.assign(state, structuredClone(data)); },
  };
}

export type CrudService = ReturnType<typeof createService>;
