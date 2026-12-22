/**
 * C01 应用服务层 · 轻量多级审批（S29）
 * 声明来自 B07 资源契约 approvals：多级、或签/会签、转办、撤回、催办、超时、待办中心。
 * 不依赖具体用户/角色/部门存储：审批人目录与通知/审计/Outbox 端口注入；每次状态迁移写审计与事件。
 */
import { assertVersion } from '#d06';
import { runResourceGuards, assertGuardMap } from '#d01';
import { NotFoundError, UnauthorizedError, ForbiddenError, ValidationError, RuleViolationError } from './errors.mjs';

function actionError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

/** 从用户列表（{id, role, deptId}）构造审批人目录；角色/部门匹配为并集。 */
export function createApprovalDirectory({ users = [] } = {}) {
  const list = Array.isArray(users) ? users : [];
  const byId = new Map(list.map((u) => [String(u.id), u]));
  return Object.freeze({
    getUser: (id) => byId.get(String(id)) ?? null,
    getUsersByRole: (role) => list.filter((u) => u.role === role).map((u) => u.id),
    getUsersByDept: (deptId) => list.filter((u) => u.deptId === deptId).map((u) => u.id),
  });
}

/**
 * @param {{
 *   contracts: object[],
 *   source: object,
 *   ids: { newId: () => string },
 *   clock?: { now: () => number },
 *   policy: { can: Function },
 *   directory: ReturnType<typeof createApprovalDirectory>,
 *   guards?: Record<string, Function>,
 *   audit?: Function | { record: Function },
 *   outbox?: { append: Function },
 *   notify?: Function,
 * }} options
 */
export function createApprovalService(options = {}) {
  const { contracts = [], source, ids, clock = { now: Date.now }, policy, directory, guards = {}, audit, outbox, notify } = options;
  if (!source || typeof source.get !== 'function' || typeof source.save !== 'function' || typeof source.list !== 'function') {
    throw new TypeError('createApprovalService 需要 DataSource');
  }
  if (!ids || typeof ids.newId !== 'function') throw new TypeError('需要 ids.newId');
  if (!clock || typeof clock.now !== 'function') throw new TypeError('需要 clock.now');
  if (!policy || typeof policy.can !== 'function') throw new TypeError('需要 policy.can');
  if (!directory || typeof directory.getUser !== 'function' || typeof directory.getUsersByRole !== 'function' || typeof directory.getUsersByDept !== 'function') {
    throw new TypeError('需要 directory（getUser/getUsersByRole/getUsersByDept）');
  }
  const definitions = new Map();
  const guardNames = new Set();
  for (const contract of contracts) {
    for (const ap of contract.approvals ?? []) {
      const key = `${contract.name}.${ap.name}`;
      if (definitions.has(key)) throw new TypeError(`审批流重复：${key}`);
      definitions.set(key, { contract, def: ap });
      definitions.set(`name:${ap.name}`, definitions.get(key));
      for (const g of ap.guards ?? []) guardNames.add(g);
    }
  }
  assertGuardMap(guards, [...guardNames]);
  const nowMs = () => clock.now();
  const clone = (v) => (v === undefined ? undefined : structuredClone(v));

  async function recordAudit(entry) {
    if (!audit) return;
    if (typeof audit === 'function') await audit(entry);
    else await audit.record(entry);
  }
  async function emit(type, data, row) {
    if (!outbox || typeof outbox.append !== 'function') return;
    await outbox.append({
      event: {
        id: ids.newId(), specversion: '1.0', source: `approval:${row.resource}`,
        type, subject: `approval/${row.id}`, data: clone(data),
      },
      key: `approval:${row.tenantId ?? ''}:${row.id}`,
    });
  }
  async function checkPermission(actor, permission) {
    if (!actor || !actor.id) throw new UnauthorizedError();
    let ok = false;
    try { ok = (await policy.can(actor, permission)) === true; } catch { ok = false; }
    if (!ok) throw new ForbiddenError(`没有审批权限：${permission}`);
  }
  function findDef(resource, approval) {
    const found = definitions.get(`${resource}.${approval}`) ?? definitions.get(`name:${approval}`);
    if (!found) throw actionError(404, 'APPROVAL_UNKNOWN', `未声明的审批流：${resource}.${approval}`);
    return found;
  }
  function resolveApprovers(level) {
    const set = new Set();
    for (const id of level.users ?? []) if (directory.getUser(id)) set.add(String(id));
    for (const role of level.roles ?? []) for (const id of directory.getUsersByRole(role) ?? []) set.add(String(id));
    for (const dept of level.depts ?? []) for (const id of directory.getUsersByDept(dept) ?? []) set.add(String(id));
    return [...set];
  }
  function startLevel(row, index) {
    const level = row.levels[index];
    const approvers = resolveApprovers(level);
    if (approvers.length === 0) throw new ValidationError(`审批级别「${level.name}」没有可用审批人`);
    level.status = 'pending';
    level.approvers = approvers;
    level.decisions = [];
    level.startedAt = nowMs();
    if (level.timeoutMs) level.dueAt = nowMs() + level.timeoutMs;
    row.currentLevel = index;
  }
  function currentLevelOf(row) { return row.levels[row.currentLevel]; }
  function isEligible(actorId, level) { return level.approvers.includes(String(actorId)); }
  function touch(row) { row.updatedAt = nowMs(); }

  async function persist(row, expectVersion) {
    const current = await source.get(row.id);
    if (current && expectVersion !== undefined) assertVersion(current.version, expectVersion, '审批单');
    await source.save(row, current && current.version !== undefined ? { expectVersion: current.version } : {});
    return (await source.get(row.id)) ?? row;
  }

  async function load(id, tenant) {
    if (typeof id !== 'string' || !id) throw new ValidationError('缺少审批单 id');
    const row = await source.get(id);
    if (!row || (tenant !== undefined && row.tenantId !== tenant)) throw new NotFoundError('审批单', id);
    return row;
  }

  function snapshotLevels(def) {
    return def.levels.map((l) => ({
      name: l.name, mode: l.mode,
      roles: [...l.roles], users: [...l.users], depts: [...l.depts],
      ...(l.timeoutMs !== undefined ? { timeoutMs: l.timeoutMs, timeoutAction: l.timeoutAction } : {}),
      status: 'waiting', approvers: [], decisions: [], startedAt: null, ...(l.timeoutMs ? { dueAt: null } : {}),
    }));
  }

  async function submit({ resource, approval, actor, applicant, tenant, resourceId, data = {}, version } = {}) {
    const found = findDef(resource, approval);
    const { contract, def } = found;
    const who = actor ?? applicant;
    await checkPermission(who, def.permission);
    const levels = snapshotLevels(def);
    const row = {
      id: ids.newId(), resource: contract.name, approval: def.name, title: def.title,
      resourceId: resourceId ?? null, tenantId: tenant ?? null,
      applicantId: String(who.id), status: 'pending', currentLevel: 0,
      levels, history: [], data: clone(data ?? {}), createdAt: nowMs(), updatedAt: nowMs(),
    };
    if (def.guards?.length) {
      const result = runResourceGuards(guards, def.guards, { action: 'submit', contract, input: data ?? {}, current: null, user: who, tenant, approval: def });
      if (!result.ok) throw new RuleViolationError(result.message, result.guard);
    }
    startLevel(row, 0);
    row.history.push({ action: 'submit', level: 0, actorId: String(who.id), at: nowMs() });
    const saved = await persist(row, version);
    await recordAudit({ resource: contract.name, action: 'approval.submit', id: saved.id, user: who.id, tenant: saved.tenantId, at: nowMs(), before: null, after: clone(saved) });
    await emit('approval.submitted', { id: saved.id, resource: contract.name, approval: def.name, resourceId: saved.resourceId, applicantId: saved.applicantId }, saved);
    return clone(saved);
  }

  async function approve({ id, actor, tenant, comment = '', version } = {}) {
    if (!actor?.id) throw new UnauthorizedError();
    const row = await load(id, tenant);
    if (row.status !== 'pending') throw actionError(409, 'APPROVAL_NOT_PENDING', `审批单状态为 ${row.status}，不能审批`);
    const level = currentLevelOf(row);
    if (!isEligible(actor.id, level)) throw new ForbiddenError('当前级别无权审批');
    if (level.decisions.some((d) => String(d.actorId) === String(actor.id))) throw actionError(409, 'ALREADY_DECIDED', '已审批过当前级别');
    const before = clone(row);
    level.decisions.push({ actorId: String(actor.id), action: 'approve', comment, at: nowMs() });
    row.history.push({ action: 'approve', level: row.currentLevel, actorId: String(actor.id), at: nowMs() });
    const allDone = level.mode === 'any' || level.approvers.every((uid) => level.decisions.some((d) => String(d.actorId) === uid && d.action === 'approve'));
    if (allDone) {
      level.status = 'approved'; level.finishedAt = nowMs();
      if (row.currentLevel + 1 < row.levels.length) {
        startLevel(row, row.currentLevel + 1);
      } else {
        row.status = 'approved'; row.finishedAt = nowMs();
      }
    }
    touch(row);
    const saved = await persist(row, version ?? before.version);
    await recordAudit({ resource: saved.resource, action: 'approval.approve', id: saved.id, user: actor.id, tenant: saved.tenantId, at: nowMs(), before, after: clone(saved) });
    await emit(saved.status === 'approved' ? 'approval.approved' : 'approval.level-approved', { id: saved.id, resource: saved.resource, status: saved.status, currentLevel: saved.currentLevel, actorId: actor.id }, saved);
    return clone(saved);
  }

  async function reject({ id, actor, tenant, comment = '', version } = {}) {
    if (!actor?.id) throw new UnauthorizedError();
    const row = await load(id, tenant);
    if (row.status !== 'pending') throw actionError(409, 'APPROVAL_NOT_PENDING', `审批单状态为 ${row.status}，不能驳回`);
    const level = currentLevelOf(row);
    if (!isEligible(actor.id, level)) throw new ForbiddenError('当前级别无权审批');
    if (level.decisions.some((d) => String(d.actorId) === String(actor.id))) throw actionError(409, 'ALREADY_DECIDED', '已审批过当前级别');
    const before = clone(row);
    level.decisions.push({ actorId: String(actor.id), action: 'reject', comment, at: nowMs() });
    level.status = 'rejected'; level.finishedAt = nowMs();
    row.status = 'rejected'; row.finishedAt = nowMs();
    row.history.push({ action: 'reject', level: row.currentLevel, actorId: String(actor.id), at: nowMs(), comment });
    touch(row);
    const saved = await persist(row, version ?? before.version);
    await recordAudit({ resource: saved.resource, action: 'approval.reject', id: saved.id, user: actor.id, tenant: saved.tenantId, at: nowMs(), before, after: clone(saved) });
    await emit('approval.rejected', { id: saved.id, resource: saved.resource, actorId: actor.id }, saved);
    return clone(saved);
  }

  async function transfer({ id, actor, tenant, toUserId, comment = '', version } = {}) {
    if (!actor?.id) throw new UnauthorizedError();
    const row = await load(id, tenant);
    if (row.status !== 'pending') throw actionError(409, 'APPROVAL_NOT_PENDING', '仅待审批单可转办');
    const level = currentLevelOf(row);
    if (!isEligible(actor.id, level)) throw new ForbiddenError('不是当前级别审批人，不能转办');
    if (level.decisions.some((d) => String(d.actorId) === String(actor.id))) throw actionError(409, 'ALREADY_DECIDED', '已审批过，不能再转办');
    const target = toUserId === undefined || toUserId === null ? '' : String(toUserId);
    if (!target || !directory.getUser(target)) throw new ValidationError('转办目标用户不存在', { toUserId: '用户不存在' });
    if (target === String(actor.id)) throw new ValidationError('不能转办给自己');
    const before = clone(row);
    level.approvers = [...new Set(level.approvers.map((uid) => (String(uid) === String(actor.id) ? target : String(uid))))];
    level.transfers = [...(level.transfers ?? []), { from: String(actor.id), to: target, at: nowMs(), comment }];
    row.history.push({ action: 'transfer', level: row.currentLevel, actorId: String(actor.id), to: target, at: nowMs(), comment });
    touch(row);
    const saved = await persist(row, version ?? before.version);
    await recordAudit({ resource: saved.resource, action: 'approval.transfer', id: saved.id, user: actor.id, tenant: saved.tenantId, at: nowMs(), before, after: clone(saved) });
    return clone(saved);
  }

  async function withdraw({ id, actor, tenant, comment = '', version } = {}) {
    if (!actor?.id) throw new UnauthorizedError();
    const row = await load(id, tenant);
    if (row.status !== 'pending') throw actionError(409, 'APPROVAL_NOT_PENDING', '仅待审批单可撤回');
    if (String(row.applicantId) !== String(actor.id)) throw new ForbiddenError('只有申请人可以撤回');
    const before = clone(row);
    row.status = 'withdrawn'; row.withdrawnAt = nowMs();
    row.history.push({ action: 'withdraw', level: row.currentLevel, actorId: String(actor.id), at: nowMs(), comment });
    touch(row);
    const saved = await persist(row, version ?? before.version);
    await recordAudit({ resource: saved.resource, action: 'approval.withdraw', id: saved.id, user: actor.id, tenant: saved.tenantId, at: nowMs(), before, after: clone(saved) });
    return clone(saved);
  }

  async function urge({ id, actor, tenant } = {}) {
    if (!actor?.id) throw new UnauthorizedError();
    const row = await load(id, tenant);
    if (row.status !== 'pending') throw actionError(409, 'APPROVAL_NOT_PENDING', '仅待审批单可催办');
    const level = currentLevelOf(row);
    const isApplicant = String(row.applicantId) === String(actor.id);
    const isApprover = isEligible(actor.id, level);
    if (!isApplicant && !isApprover) throw new ForbiddenError('只有申请人或当前审批人可以催办');
    const pendingApprovers = level.approvers.filter((uid) => !level.decisions.some((d) => String(d.actorId) === uid && d.action === 'approve'));
    const before = clone(row);
    row.history.push({ action: 'urge', level: row.currentLevel, actorId: String(actor.id), at: nowMs(), targets: pendingApprovers });
    touch(row);
    const saved = await persist(row, before.version);
    await recordAudit({ resource: saved.resource, action: 'approval.urge', id: saved.id, user: actor.id, tenant: saved.tenantId, at: nowMs(), before, after: clone(saved) });
    if (typeof notify === 'function') {
      for (const uid of pendingApprovers) await notify({ type: 'approval.urge', to: uid, id: saved.id, resource: saved.resource, title: saved.title });
    }
    await emit('approval.urged', { id: saved.id, resource: saved.resource, targets: pendingApprovers, actorId: actor.id }, saved);
    return { ...clone(saved), urged: pendingApprovers };
  }

  /** 超时扫描：当前级别到 dueAt 后按声明执行 autoApprove/autoReject。 */
  async function sweepTimeouts({ tenant, now } = {}) {
    const currentNow = now ?? nowMs();
    const all = (await source.list({})).rows ?? [];
    const changed = [];
    for (const row of all) {
      if (row.status !== 'pending') continue;
      if (tenant !== undefined && row.tenantId !== tenant) continue;
      const level = currentLevelOf(row);
      if (!level?.dueAt || currentNow < level.dueAt) continue;
      const before = clone(row);
      const timeoutAction = level.timeoutAction ?? 'autoReject';
      level.decisions.push({ actorId: 'system', action: timeoutAction, at: currentNow });
      row.history.push({ action: 'timeout', level: row.currentLevel, at: currentNow, timeoutAction });
      if (timeoutAction === 'autoApprove') {
        level.status = 'approved'; level.finishedAt = currentNow;
        if (row.currentLevel + 1 < row.levels.length) startLevel(row, row.currentLevel + 1);
        else { row.status = 'approved'; row.finishedAt = currentNow; }
      } else {
        level.status = 'rejected'; level.finishedAt = currentNow;
        row.status = 'rejected'; row.finishedAt = currentNow;
      }
      row.updatedAt = currentNow;
      const saved = await persist(row, before.version);
      await recordAudit({ resource: saved.resource, action: 'approval.timeout', id: saved.id, user: 'system', tenant: saved.tenantId, at: currentNow, before, after: clone(saved) });
      await emit(saved.status === 'approved' ? 'approval.approved' : 'approval.rejected', { id: saved.id, resource: saved.resource, timeout: true, status: saved.status }, saved);
      changed.push(clone(saved));
    }
    return changed;
  }

  /** 待办中心：某操作者当前可审批的单据。 */
  async function todos({ actor, tenant } = {}) {
    if (!actor?.id) throw new UnauthorizedError();
    const all = (await source.list({})).rows ?? [];
    return all.filter((row) => {
      if (row.status !== 'pending') return false;
      if (tenant !== undefined && row.tenantId !== tenant) return false;
      const level = currentLevelOf(row);
      if (!level || !isEligible(actor.id, level)) return false;
      return !level.decisions.some((d) => String(d.actorId) === String(actor.id) && d.action === 'approve');
    }).map((row) => ({
      id: row.id, resource: row.resource, approval: row.approval, title: row.title,
      resourceId: row.resourceId, tenantId: row.tenantId, applicantId: row.applicantId,
      level: row.currentLevel, levelName: currentLevelOf(row).name, mode: currentLevelOf(row).mode,
      dueAt: currentLevelOf(row).dueAt ?? null, createdAt: row.createdAt,
    }));
  }

  async function get(id, { tenant } = {}) { return clone(await load(id, tenant)); }

  return Object.freeze({
    submit, approve, reject, transfer, withdraw, urge, sweepTimeouts, todos, get,
    listDefinitions: () => [...new Set([...definitions.values()])].map(({ contract, def }) => ({ resource: contract.name, name: def.name, title: def.title, levels: def.levels.length })),
  });
}
