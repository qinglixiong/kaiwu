/**
 * 驾驶舱业务服务（自包含 TS）：保留原 server.ts 的 21 个业务动作、权限分区守卫与审计。
 * 数据来自本目录 seed.ts 与 data/seed.json，持久化走本地 JSON 文件，零平台依赖。
 */
import { createHash, randomBytes } from 'node:crypto';
import type { ArtifactStatus, AuditEntry, Project, ProjectStatus, Role, Settings } from '../contracts/types.d.ts';
import { seedDatabase } from './seed.ts';
import type { AccountRecord, CockpitDatabase, CollectionKey } from './types.d.ts';

const trim = (v: unknown): string => String(v ?? '').trim();
const num = (v: unknown, fallback = 0): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** 落盘行记录：所有集合的行都带可选 id，其余字段按集合自解释。 */
type RowRecord = { id?: string } & Record<string, unknown>;

function rowIdOf(row: unknown): string | undefined {
  if (typeof row !== 'object' || row === null) return undefined;
  const id = (row as { id?: unknown }).id;
  return typeof id === 'string' ? id : undefined;
}

/** 角色只接受契约词表内的三个取值。 */
function parseRole(value: unknown): Role | null {
  const role = trim(value);
  return role === 'admin' || role === 'operator' || role === 'viewer' ? role : null;
}

/** 业务动作签名：入参来自 HTTP 请求体，用户为已登录账号（分区权限由动作内部校验）。 */
type ActionHandler = (input: Record<string, unknown>, user: AccountRecord) => unknown;

/** 收敛动作表的键类型：保留各动作的字面量键与返回类型，同时约束每个处理函数的签名。 */
function defineActions<T extends Record<string, ActionHandler>>(table: T): T {
  return table;
}

class ActionError extends Error {
  status: number;
  code: string;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const validationError = (message: string) => new ActionError('VALIDATION_FAILED', message, 422);
const notFoundError = (message: string) => new ActionError('NOT_FOUND', message, 404);
const forbiddenError = (message: string) => new ActionError('FORBIDDEN', message, 403);

function hashPassword(password: string, salt = randomBytes(8).toString('hex')): string {
  return `${salt}:${createHash('sha256').update(`${salt}:${password}`).digest('hex')}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, digest] = String(stored).split(':');
  if (!salt || !digest) return false;
  return createHash('sha256').update(`${salt}:${password}`).digest('hex') === digest;
}

export function createService(database: CockpitDatabase = seedDatabase()) {
  const db = database;
  const sessions = new Map<string, string>();
  let auditSeq = db.audit.length;
  let persist: (() => void) | null = null;
  const commit = () => { if (persist) persist(); };

  function audit(actor: string, action: string, detail: string): void {
    db.audit.push({ id: ++auditSeq, action, detail, actor, at: new Date().toISOString() });
    commit();
  }

  /** 内部按集合名取行数组；元素统一按 RowRecord 读写，对外的 list/get 仍返回领域类型。 */
  const rowsOf = (collection: CollectionKey): RowRecord[] => db[collection] as unknown as RowRecord[];
  const list = <K extends CollectionKey>(collection: K): CockpitDatabase[K] => db[collection];
  const get = <K extends CollectionKey>(collection: K, id: string): CockpitDatabase[K][number] | null => {
    const rows = rowsOf(collection);
    return (rows.find((item) => rowIdOf(item) === id) ?? null) as CockpitDatabase[K][number] | null;
  };
  const save = <K extends CollectionKey>(collection: K, row: Partial<CockpitDatabase[K][number]>): CockpitDatabase[K][number] => {
    const rows = rowsOf(collection);
    const id = rowIdOf(row) || `new-${randomBytes(6).toString('hex')}`;
    const record: RowRecord = { ...row, id };
    const idx = rows.findIndex((item) => item.id === id);
    if (idx >= 0) rows[idx] = { ...rows[idx], ...record };
    else rows.push(record);
    commit();
    return record as unknown as CockpitDatabase[K][number];
  };
  const remove = (collection: CollectionKey, id: string | undefined): void => {
    const rows = rowsOf(collection);
    const idx = rows.findIndex((item) => item.id === id);
    if (idx >= 0) { rows.splice(idx, 1); commit(); }
  };

  function currentUser(token: string): AccountRecord | null {
    const id = sessions.get(token);
    return id ? (db.accounts.find((a) => a.id === id && a.active) ?? null) : null;
  }
  function can(user: AccountRecord | null, access: 'view' | 'write', section: 'business' | 'manage'): boolean {
    if (!user) return false;
    const perms: string[] = (db.roles.find((r) => r.id === user.role)?.permissions ?? []);
    if (perms.includes('*')) return true;
    return perms.includes(`${section}:${access}`);
  }
  function require(user: AccountRecord | null, access: 'view' | 'write', section: 'business' | 'manage'): void {
    if (!can(user, access, section)) throw forbiddenError(`无权${access === 'write' ? '写入' : '查看'} ${section} 分区`);
  }

  function login(username: unknown, password: unknown) {
    const user = db.accounts.find((a) => a.username === trim(username) && a.active);
    if (!user || !verifyPassword(String(password ?? ''), user.passwordHash)) {
      audit(trim(username) || 'anonymous', 'auth.login.failed', '登录失败');
      return null;
    }
    const token = randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    audit(user.username, 'auth.login', '登录成功');
    return { token, user: { id: user.id, username: user.username, name: user.name, role: user.role } };
  }

  function logout(token: string): void {
    const user = currentUser(token);
    if (user) audit(user.username, 'auth.logout', '退出登录');
    sessions.delete(token);
  }

  const actions = defineActions({
    'projects.list': (_input, user) => { require(user, 'view', 'business'); return { rows: list('projects') }; },
    'ledger.list': (_input, user) => { require(user, 'view', 'business'); return { rows: list('ledger') }; },
    'categories.list': (_input, user) => { require(user, 'view', 'business'); return { rows: list('categories') }; },
    'artifacts.list': (_input, user) => { require(user, 'view', 'business'); return { rows: list('artifacts') }; },
    'design-assets.list': (_input, user) => { require(user, 'view', 'business'); return { rows: list('design-assets') }; },
    'help.list': (_input, user) => { require(user, 'view', 'business'); return { rows: list('help') }; },
    'services.list': (_input, user) => { require(user, 'view', 'manage'); return { rows: list('services') }; },
    'accounts.list': (_input, user) => { require(user, 'view', 'manage'); return { rows: db.accounts.map(({ passwordHash, ...rest }) => rest) }; },
    'roles.list': (_input, user) => { require(user, 'view', 'manage'); return { rows: list('roles') }; },
    'settings.get': (_input, user) => { require(user, 'view', 'manage'); return { row: list('settings')[0] as Settings }; },
    'audit.list': (_input, user) => { require(user, 'view', 'manage'); return { rows: db.audit }; },

    'projects.save': (input, user) => {
      require(user, 'write', 'business');
      const name = trim(input.name);
      if (!name) throw validationError('项目名称必填');
      const id = trim(input.id);
      const progress = clamp(num(input.progress, 0), 0, 100);
      const existing = id ? get('projects', id) : null;
      const row = save('projects', {
        ...(existing ?? {}),
        id,
        name,
        code: trim(input.code) || `PRJ-${Date.now().toString(36).toUpperCase()}`,
        owner: trim(input.owner),
        // 状态枚举由界面约束，未命中词表时回落默认值（与原实现一致）
        status: (trim(input.status) || '规划中') as ProjectStatus,
        progress,
        summary: trim(input.summary),
        repo: trim(input.repo),
      });
      audit(user.username, 'projects.save', `${row.name}（${row.id}）`);
      return { message: `项目「${row.name}」已保存`, row };
    },
    'projects.archive': (input, user) => {
      require(user, 'write', 'business');
      const row = get('projects', trim(input.id));
      if (!row) throw notFoundError('项目不存在');
      save('projects', { ...row, archived: true });
      audit(user.username, 'projects.archive', `${row.name}（${row.id}）`);
      return { message: `项目「${row.name}」已归档` };
    },
    'projects.restore': (input, user) => {
      require(user, 'write', 'business');
      const row = get('projects', trim(input.id));
      if (!row) throw notFoundError('项目不存在');
      save('projects', { ...row, archived: false });
      audit(user.username, 'projects.restore', `${row.name}（${row.id}）`);
      return { message: `已解除归档：${row.name}` };
    },
    'projects.remove': (input, user) => {
      require(user, 'write', 'business');
      const row = get('projects', trim(input.id));
      if (!row) throw notFoundError('项目不存在');
      remove('projects', row.id);
      audit(user.username, 'projects.remove', `${row.name}（${row.id}）`);
      return { message: `项目「${row.name}」已删除` };
    },
    'ledger.save': (input, user) => {
      require(user, 'write', 'business');
      const title = trim(input.title);
      if (!title) throw validationError('摘要必填');
      const amount = num(input.amount, NaN);
      if (!Number.isFinite(amount) || amount <= 0) throw validationError('金额需为大于 0 的数字');
      const projectId = trim(input.projectId);
      if (!projectId || !get('projects', projectId)) throw validationError('请选择有效项目');
      const row = save('ledger', {
        id: trim(input.id),
        date: trim(input.date) || new Date().toISOString().slice(0, 10),
        projectId,
        categoryId: trim(input.categoryId),
        direction: input.direction === '支出' ? '支出' : '收入',
        amount: Math.round(amount * 100) / 100,
        title,
        note: trim(input.note),
      });
      audit(user.username, 'ledger.save', `${row.direction} ${row.amount} ${title}`);
      return { message: `流水「${row.title}」已保存`, row };
    },
    'ledger.remove': (input, user) => {
      require(user, 'write', 'business');
      const row = get('ledger', trim(input.id));
      if (!row) throw notFoundError('流水不存在');
      remove('ledger', row.id);
      audit(user.username, 'ledger.remove', row.title);
      return { message: `流水「${row.title}」已删除` };
    },
    'categories.save': (input, user) => {
      require(user, 'write', 'business');
      const name = trim(input.name);
      if (!name) throw validationError('类别名称必填');
      const old = get('categories', trim(input.id));
      const row = save('categories', {
        id: trim(input.id), name,
        description: trim(input.description) || old?.description || '',
        rule: trim(input.rule) || old?.rule || '',
        tone: trim(input.tone) || 'neutral',
        order: num(input.order, 100),
      });
      audit(user.username, 'categories.save', row.name);
      return { message: `类别「${row.name}」已保存`, row };
    },
    'categories.remove': (input, user) => {
      require(user, 'write', 'business');
      const id = trim(input.id);
      if (list('ledger').some((l) => l.categoryId === id)) throw new ActionError('CONFLICT', '该类别仍被流水引用，不能删除', 409);
      const row = get('categories', id);
      if (!row) throw notFoundError('类别不存在');
      remove('categories', id);
      audit(user.username, 'categories.remove', row.name);
      return { message: `类别「${row.name}」已删除` };
    },
    'artifacts.save': (input, user) => {
      require(user, 'write', 'business');
      const name = trim(input.name);
      if (!name) throw validationError('交付物名称必填');
      const projectId = trim(input.projectId);
      if (!projectId || !get('projects', projectId)) throw validationError('请选择有效项目');
      const row = save('artifacts', {
        id: trim(input.id), name, projectId,
        version: trim(input.version) || 'v0.1.0',
        kind: trim(input.kind) || '交付包',
        status: (trim(input.status) || '草稿') as ArtifactStatus,
        path: trim(input.path), note: trim(input.note),
      });
      audit(user.username, 'artifacts.save', `${row.name} ${row.version}`);
      return { message: `交付物「${row.name}」已保存`, row };
    },
    'artifacts.remove': (input, user) => {
      require(user, 'write', 'business');
      const row = get('artifacts', trim(input.id));
      if (!row) throw notFoundError('交付物不存在');
      remove('artifacts', row.id);
      audit(user.username, 'artifacts.remove', row.name);
      return { message: `交付物「${row.name}」已删除` };
    },
    'accounts.create': (input, user) => {
      require(user, 'write', 'manage');
      const username = trim(input.username);
      if (!username || db.accounts.some((a) => a.username === username)) throw validationError('账号为空或已存在');
      const role = parseRole(input.role);
      if (!role) throw validationError('角色非法');
      const account: AccountRecord = {
        id: `acc-${randomBytes(5).toString('hex')}`,
        username, name: trim(input.name) || username,
        role, active: true,
        passwordHash: hashPassword(String(input.password ?? '')),
      };
      db.accounts.push(account);
      commit();
      audit(user.username, 'accounts.create', `${username}（${account.role}）`);
      return { message: `账号「${username}」已创建` };
    },
    'accounts.toggle': (input, user) => {
      require(user, 'write', 'manage');
      const account = db.accounts.find((a) => a.id === trim(input.id));
      if (!account) throw notFoundError('账号不存在');
      if (account.username === 'admin') throw validationError('内置管理员不可停用');
      account.active = !account.active;
      commit();
      audit(user.username, 'accounts.toggle', `${account.username} → ${account.active ? '启用' : '停用'}`);
      return { message: `账号「${account.username}」已${account.active ? '启用' : '停用'}` };
    },
    'accounts.role': (input, user) => {
      require(user, 'write', 'manage');
      const account = db.accounts.find((a) => a.id === trim(input.id));
      if (!account) throw notFoundError('账号不存在');
      const role = parseRole(input.role);
      if (!role) throw validationError('角色非法');
      account.role = role;
      commit();
      audit(user.username, 'accounts.role', `${account.username} → ${account.role}`);
      return { message: `账号「${account.username}」角色已更新` };
    },
    'accounts.password': (input, user) => {
      const account = db.accounts.find((a) => a.id === user.id);
      if (!account || !verifyPassword(String(input.current ?? ''), account.passwordHash)) throw validationError('当前口令不正确');
      if (String(input.next ?? '').length < 6) throw validationError('新口令至少 6 位');
      account.passwordHash = hashPassword(String(input.next));
      commit();
      audit(user.username, 'accounts.password', '修改本人密码');
      return { message: '本人密码已修改' };
    },
    'accounts.reset': (input, user) => {
      require(user, 'write', 'manage');
      const account = db.accounts.find((a) => a.id === trim(input.userId));
      if (!account) throw notFoundError('账号不存在');
      if (String(input.next ?? '').length < 6) throw validationError('新口令至少 6 位');
      account.passwordHash = hashPassword(String(input.next));
      commit();
      audit(user.username, 'accounts.reset', `重置 ${account.username} 密码`);
      return { message: '账号密码已重置' };
    },
    'roles.save': (input, user) => {
      require(user, 'write', 'manage');
      const id = trim(input.id);
      if (!id) throw validationError('角色 ID 必填');
      const permissions: string[] = Array.isArray(input.permissions) ? input.permissions : String(input.permissions ?? '').split(',').map((x) => x.trim()).filter(Boolean);
      const row = save('roles', { id, name: trim(input.name) || id, permissions });
      audit(user.username, 'roles.save', id);
      return { message: `角色「${row.name}」已保存`, row };
    },
    'roles.remove': (input, user) => {
      require(user, 'write', 'manage');
      const id = trim(input.id);
      if (!get('roles', id)) throw notFoundError('角色不存在');
      if (db.accounts.some((a) => a.role === id)) throw new ActionError('CONFLICT', '角色仍被账号使用，不能删除', 409);
      remove('roles', id);
      audit(user.username, 'roles.remove', id);
      return { message: '角色已删除' };
    },
    'settings.save': (input, user) => {
      require(user, 'write', 'manage');
      const row = save('settings', {
        id: 'site',
        siteName: trim(input.siteName) || '开物 · 驾驶舱',
        brand: trim(input.brand) || 'cockpit',
        locale: trim(input.locale) || 'zh-CN',
        announcement: trim(input.announcement),
        maintenance: input.maintenance === '1' || input.maintenance === true,
      });
      audit(user.username, 'settings.save', '更新系统设置');
      return { message: '系统设置已保存', row };
    },
  });

  /** 按动作名取处理函数（动态分发；未声明动作返回 undefined）。 */
  function actionOf(name: string): ActionHandler | undefined {
    return (actions as Record<string, ActionHandler | undefined>)[name];
  }

  return {
    db, sessions, login, logout, currentUser, can, require, audit, list, get, save, remove, actions, actionOf,
    setPersistence(fn: () => void) { persist = fn; },
    snapshot() { return structuredClone(db); },
    restore(data: unknown) {
      if (!data || typeof data !== 'object') return;
      const snapshot = data as Record<string, unknown>;
      const target = db as unknown as Record<string, unknown>;
      for (const key of Object.keys(target)) {
        const incoming = snapshot[key];
        if (Array.isArray(target[key]) && Array.isArray(incoming)) target[key] = structuredClone(incoming);
      }
      auditSeq = db.audit.length;
    },
  };
}

export type CockpitService = ReturnType<typeof createService>;
