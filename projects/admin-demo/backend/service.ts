/**
 * 管理后台演示 · 业务服务（零依赖、自包含）。
 * 保留旧 shared/core.mjs 的全部行为：演示账号登录、RBAC 判定、菜单剪枝、用户 CRUD 与角色变更。
 * 口令哈希为演示级 sha256+salt；用户数据落本地文件，会话在进程内。
 */
import { createHash, randomBytes } from 'node:crypto';
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import { can as policyCan, isRole, permissionsOf as policyPermissionsOf, ROLES, visibleNav as policyVisibleNav } from './policy.ts';
import type { StoredUser, UserInfo } from '../contracts/types.d.ts';
import { conflict, validationFailed } from './errors.ts';
import type { Store } from './types.d.ts';

const DEMO_ACCOUNTS = CONSTANTS.DEMO_ACCOUNTS as Record<string, { password: string; role: string; displayName: string }>;

function hashPassword(password: string, salt = randomBytes(8).toString('hex')): string {
  return `${salt}:${createHash('sha256').update(`${salt}:${password}`).digest('hex')}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, digest] = String(stored).split(':');
  if (!salt || !digest) return false;
  return createHash('sha256').update(`${salt}:${password}`).digest('hex') === digest;
}

function publicUser(user: StoredUser): UserInfo {
  return { id: user.id, username: user.username, displayName: user.displayName, role: user.role };
}

export async function createAppState(store: Store) {
  await store.init(
    Object.entries(DEMO_ACCOUNTS).map(([username, info], index) => ({
      id: `u${index + 1}`,
      username,
      displayName: info.displayName,
      role: info.role as UserInfo['role'],
      passwordHash: hashPassword(info.password),
    }))
  );
  const sessions = new Map<string, string>();

  function findUser(username: string): StoredUser | undefined {
    const normalized = String(username ?? '').trim().toLowerCase();
    return store.users.find((item) => item.username === normalized);
  }

  async function addUser(input: { username?: unknown; password?: unknown; role?: unknown; displayName?: unknown }): Promise<UserInfo> {
    const username = String(input.username ?? '').trim().toLowerCase();
    if (!username || username.length > CONSTANTS.MAX_USERNAME_LENGTH) throw validationFailed('用户名不能为空或过长');
    if (findUser(username)) throw conflict('用户已存在');
    if (!isRole(input.role)) throw validationFailed('角色非法');
    const role = input.role;
    const password = String(input.password ?? '');
    if (!password) throw validationFailed('口令不能为空');
    const displayName = String(input.displayName ?? '').trim() || username;
    if (displayName.length > CONSTANTS.MAX_DISPLAY_NAME_LENGTH) throw validationFailed('显示名过长');
    const rec: StoredUser = {
      id: `u${++store.seq}`,
      username,
      displayName,
      role,
      passwordHash: hashPassword(password),
    };
    store.users.push(rec);
    await store.save();
    return publicUser(rec);
  }

  function login(username: unknown, password: unknown): { token: string; user: UserInfo } | null {
    const user = findUser(String(username ?? ''));
    if (!user || !verifyPassword(String(password ?? ''), user.passwordHash)) return null;
    const token = randomBytes(24).toString('hex');
    sessions.set(token, user.id);
    return { token, user: publicUser(user) };
  }

  function logout(token: string): boolean {
    return sessions.delete(token);
  }

  function currentUser(token: string): UserInfo | null {
    const userId = sessions.get(token);
    if (!userId) return null;
    const found = store.users.find((item) => item.id === userId);
    return found ? publicUser(found) : null;
  }

  async function setUserRole(username: unknown, role: unknown): Promise<UserInfo> {
    const user = findUser(String(username ?? ''));
    if (!user) throw validationFailed('用户不存在');
    if (!isRole(role)) throw validationFailed('角色非法');
    user.role = role;
    await store.save();
    return publicUser(user);
  }

  async function removeUser(username: unknown): Promise<boolean> {
    const normalized = String(username ?? '').trim().toLowerCase();
    if (normalized === 'admin') throw validationFailed('不可删除内置管理员');
    const before = store.users.length;
    store.users = store.users.filter((item) => item.username !== normalized);
    if (store.users.length === before) return false;
    await store.save();
    return true;
  }

  return {
    store,
    sessions,
    addUser,
    login,
    logout,
    currentUser,
    can: (user: UserInfo | null, perm: string) => policyCan(user, perm),
    visibleNav: (user: UserInfo | null) => policyVisibleNav(user),
    permissionsOf: (user: UserInfo | null) => policyPermissionsOf(user),
    setUserRole,
    removeUser,
    listUsers: (): UserInfo[] => store.users.map(publicUser),
    roles: (): readonly string[] => ROLES,
  };
}

export type AppState = Awaited<ReturnType<typeof createAppState>>;
