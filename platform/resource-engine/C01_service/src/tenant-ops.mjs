/**
 * C01 应用服务层 · 跨租户运营台（S31，仅平台管理员）。
 * 只管租户元数据/套餐/配额/功能开关/审计导出；不返回租户业务行，不绕过租户业务权限。
 */
import { createFlagStore } from '#h03';

export class TenantOpsError extends Error {
  constructor(code, message, status = 403, details) {
    super(message);
    this.name = 'TenantOpsError';
    this.code = code;
    this.status = status;
    if (details !== undefined) this.details = details;
  }
}

const PLANS = Object.freeze({
  free: { title: '免费版', quotas: { maxRows: 5000, maxReports: 100, maxImportRows: 2000, maxStorageBytes: 5 * 1024 * 1024 } },
  pro: { title: '专业版', quotas: { maxRows: 50000, maxReports: 1000, maxImportRows: 20000, maxStorageBytes: 50 * 1024 * 1024 } },
  enterprise: { title: '企业版', quotas: { maxRows: 1000000, maxReports: 10000, maxImportRows: 200000, maxStorageBytes: 500 * 1024 * 1024 } },
});

function csvCell(v) {
  const s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) return `'${s.replace(/"/g, '""')}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function redact(entry) {
  const out = {};
  for (const [k, v] of Object.entries(entry ?? {})) {
    if (/password|secret|token|phone|mobile|idcard|bankcard|payload|input/i.test(k)) continue;
    if (v && typeof v === 'object') { out[k] = Array.isArray(v) ? `[${v.length} items]` : '[object]'; continue; }
    out[k] = v;
  }
  return out;
}

/**
 * @param {{tenants?: object[], quotas?: object, flags?: object, audit?: object, clock?: object, platformPermission?: string, quotaManager?: object, featureFlags?: object}} options
 */
function createTenantRecord(t, flags) {
  if (!t?.id) throw new TenantOpsError('TENANT_INVALID', '租户需要 id', 500);
  const plan = t.plan && PLANS[t.plan] ? t.plan : 'free';
  return {
    id: t.id, name: t.name ?? t.id, plan, status: t.status ?? 'active',
    quotas: { ...PLANS[plan].quotas, ...(t.quotas ?? {}) },
    flags: { ...(flags[t.id] ?? {}), ...(t.flags ?? {}) },
    note: t.note ?? '',
  };
}

function collectAuditEntries(audit, tenantId) {
  if (typeof audit?.list === 'function') return audit.list({ tenant: tenantId });
  if (Array.isArray(audit?.entries)) return audit.entries;
  return Array.isArray(audit) ? audit : [];
}

function buildAuditCsv(entries, tenantId) {
  const rows = entries.filter((e) => !tenantId || e.tenant === tenantId || e.tenantId === tenantId).map(redact);
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const body = rows.map((r) => columns.map((c) => csvCell(r[c])).join(',')).join('\n');
  return { columns, count: rows.length, csv: [columns.join(','), body].filter(Boolean).join('\n') };
}

export function createTenantOperations({ tenants = [], quotas = null, flags = {}, audit = null, clock = { now: () => 1700000000000 }, platformPermission = 'platform:admin', quotaManager = null } = {}) {
  const registry = new Map(); for (const t of tenants) registry.set(t.id, createTenantRecord(t, flags));
  function buildFlags() {
    const merged = {};
    for (const t of registry.values()) merged[`tenant.${t.id}`] = { default: true };
    for (const [id, t] of registry) for (const [k, v] of Object.entries(t.flags)) merged[`tenant.${id}.${k}`] = { default: v === true };
    return merged;
  }
  let flagStore = createFlagStore(buildFlags());
  function rebuildFlags() { flagStore = createFlagStore(buildFlags()); }
  async function requirePlatformAdmin(user) {
    if (!user || !user.id) throw new TenantOpsError('UNAUTHORIZED', '未登录', 401);
    const perms = user.perms;
    const ok = Array.isArray(perms) ? perms.includes(platformPermission) : perms && typeof perms.has === 'function' ? perms.has(platformPermission) : false;
    if (!ok) throw new TenantOpsError('TENANT_OPS_FORBIDDEN', `跨租户运营台仅限平台管理员（需要 ${platformPermission}）`, 403);
  }
  function tenantOf(id) {
    const t = registry.get(id);
    if (!t) throw new TenantOpsError('TENANT_NOT_FOUND', `租户不存在：${String(id)}`, 404);
    return t;
  }
  async function listTenants({ user, status } = {}) {
    await requirePlatformAdmin(user);
    return [...registry.values()].filter((t) => !status || t.status === status).map((t) => ({ id: t.id, name: t.name, plan: t.plan, status: t.status, quotas: { ...t.quotas }, flags: { ...t.flags } }));
  }
  async function getTenant({ user, tenantId } = {}) {
    await requirePlatformAdmin(user);
    const t = tenantOf(tenantId);
    return { id: t.id, name: t.name, plan: t.plan, status: t.status, quotas: { ...t.quotas }, flags: { ...t.flags } };
  }
  async function setPlan({ user, tenantId, plan } = {}) {
    await requirePlatformAdmin(user);
    const t = tenantOf(tenantId);
    if (!PLANS[plan]) throw new TenantOpsError('TENANT_PLAN_INVALID', `未知套餐：${String(plan)}`, 400);
    t.plan = plan;
    t.quotas = { ...PLANS[plan].quotas, ...(quotas?.[tenantId] ?? {}) };
    await audit?.record?.({ kind: 'tenant.ops', action: 'set_plan', tenantId, actorId: user.id, plan, at: clock.now() });
    return { id: t.id, plan: t.plan, quotas: { ...t.quotas } };
  }
  async function setFeatureFlag({ user, tenantId, key, value } = {}) {
    await requirePlatformAdmin(user);
    const t = tenantOf(tenantId);
    if (typeof key !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_.-]*$/.test(key)) throw new TenantOpsError('TENANT_FLAG_INVALID', `功能开关名非法：${String(key)}`, 400);
    if (typeof value !== 'boolean') throw new TenantOpsError('TENANT_FLAG_INVALID', '功能开关值必须是布尔', 400);
    t.flags[key] = value;
    rebuildFlags();
    await audit?.record?.({ kind: 'tenant.ops', action: 'set_flag', tenantId, actorId: user.id, key, value, at: clock.now() });
    return { id: t.id, key, value };
  }
  async function evaluateFlag({ user, tenantId, key, subjectId } = {}) {
    await requirePlatformAdmin(user);
    tenantOf(tenantId);
    return flagStore.evaluate(`tenant.${tenantId}.${key}`, { subjectId });
  }
  async function getUsage({ user, tenantId } = {}) {
    await requirePlatformAdmin(user);
    const t = tenantOf(tenantId);
    const usage = {};
    for (const kind of ['importRows', 'exportRows', 'rows', 'storageBytes', 'reports']) usage[kind] = quotaManager?.used ? quotaManager.used(tenantId, kind) : 0;
    return { tenantId, plan: t.plan, quotas: { ...t.quotas }, usage };
  }
  async function exportAudit({ user, tenantId = null } = {}) {
    await requirePlatformAdmin(user);
    if (tenantId) tenantOf(tenantId);
    const entries = await collectAuditEntries(audit, tenantId);
    const { columns, count, csv } = buildAuditCsv(entries, tenantId);
    await audit?.record?.({ kind: 'tenant.ops', action: 'audit_export', tenantId, actorId: user.id, count, at: clock.now() });
    return { format: 'csv', columns, count, csv };
  }
  async function setTenantStatus({ user, tenantId, status } = {}) {
    await requirePlatformAdmin(user);
    const t = tenantOf(tenantId);
    if (!['active', 'suspended'].includes(status)) throw new TenantOpsError('TENANT_STATUS_INVALID', '状态只支持 active/suspended', 400);
    t.status = status;
    await audit?.record?.({ kind: 'tenant.ops', action: 'set_status', tenantId, actorId: user.id, status, at: clock.now() });
    return { id: t.id, status: t.status };
  }
  rebuildFlags();
  return Object.freeze({ listTenants, getTenant, setPlan, setFeatureFlag, evaluateFlag, getUsage, exportAudit, setTenantStatus, plans: () => Object.keys(PLANS) });
}
