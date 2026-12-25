/**
 * F04 认证授权 · 共享口径与政策（唯一事实源）。
 * 所有数值来自冻结契约 contracts/D08_port/contracts/auth.md，两档适配器与测试只引用这里。
 *
 * 权限判定有两套可装配实现（多套并存、配置选择，S17）：
 *   - createRolePolicy：旧实现（直接查表），保留兼容；
 *   - createD09RolePolicy：内化 Casbin 的 D09 内核实现（模型即配置、策略即数据）。
 * 两者同签名、同行为，双跑测试证明等价（tests/policy-parity.test.mjs）。
 */
import { createEnforcer, createPolicySet } from '#d09';

/** 契约数值口径（限制条款） */
export const AUTH_LIMITS = Object.freeze({
  /** 会话有效期：7 天 */
  SESSION_TTL_MS: 7 * 24 * 60 * 60 * 1000,
  /** 密码重置一次性 token 有效期：30 分钟 */
  RESET_TOKEN_TTL_MS: 30 * 60 * 1000,
  /** 登录失败限流：同账号 + IP 15 分钟内失败 5 次 → 锁 15 分钟 */
  LOGIN_MAX_FAILURES: 5,
  LOGIN_WINDOW_MS: 15 * 60 * 1000,
  LOGIN_LOCK_MS: 15 * 60 * 1000,
  /** 密码最小长度：6 位 */
  MIN_PASSWORD_LENGTH: 6,
  /** 密码最大长度（防哈希 DoS 的工程上限） */
  MAX_PASSWORD_LENGTH: 256,
});

/** Better Auth 约定会话 Cookie 名（http 场景无 __Secure- 前缀，沿用旧地基口径） */
export const AUTH_COOKIE = 'better-auth.session_token';

/** 默认角色 → 权限点（RBAC）；admin 为通配符 '*' */
export const DEFAULT_ROLE_PERMISSIONS = Object.freeze({
  admin: Object.freeze(['*']),
  user: Object.freeze(['self:read', 'self:write']),
  member: Object.freeze(['self:read', 'self:write']),
  viewer: Object.freeze(['self:read']),
});

/** 密码策略校验（最小 6 位；空白口令同样拒绝） */
export function assertPasswordPolicy(password) {
  if (typeof password !== 'string' || password.length === 0) throw new Error('密码不能为空');
  if (password.length < AUTH_LIMITS.MIN_PASSWORD_LENGTH) {
    throw new Error(`密码长度至少 ${AUTH_LIMITS.MIN_PASSWORD_LENGTH} 位`);
  }
  if (password.length > AUTH_LIMITS.MAX_PASSWORD_LENGTH) {
    throw new Error(`密码长度不得超过 ${AUTH_LIMITS.MAX_PASSWORD_LENGTH} 位`);
  }
  return password;
}

/** 账号归一（用户名规则对齐 Better Auth username 插件：小写字母/数字/下划线，字母开头，≤24 字符） */
export function safeUsername(raw) {
  let u = String(raw ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  if (!u) u = 'user';
  if (!/^[a-z]/.test(u)) u = `u_${u}`;
  return u.slice(0, 24);
}

/**
 * 账号 = 用户名或邮箱；不强制邮箱。
 * 非邮箱账号用内部占位邮箱 `<username>@users.local`（仅登录映射，不发信）。
 */
export function splitAccount(account) {
  const raw = String(account ?? '').trim();
  if (!raw) throw new Error('账号不能为空');
  if (raw.length > 254) throw new Error('账号过长');
  if (raw.includes('@')) {
    const email = raw.toLowerCase();
    return { username: safeUsername(email.split('@')[0]), email, account: email };
  }
  const username = safeUsername(raw);
  return { username, email: `${username}@users.local`, account: username };
}

/** 登录标识归一：trim + 小写 */
export function normalizeIdentifier(raw) {
  return String(raw ?? '').trim().toLowerCase();
}

/** 解析 Cookie 头里的指定 Cookie 值（解码一次；非法编码保留原值） */
export function readCookie(cookieHeader, name = AUTH_COOKIE) {
  if (typeof cookieHeader !== 'string' || !cookieHeader) return null;
  const prefix = `${name}=`;
  for (const part of cookieHeader.split(';')) {
    const s = part.trim();
    if (!s.startsWith(prefix)) continue;
    const raw = s.slice(prefix.length);
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
}

/** 构造会话 Cookie 头（调用方写回浏览器） */
export function buildSessionCookie(token, name = AUTH_COOKIE) {
  return `${name}=${encodeURIComponent(token)}`;
}

/** 从 Cookie 头或原始 token 中取会话 token（AuthService/logout 两种入参兼容） */
export function extractSessionToken(input, name = AUTH_COOKIE) {
  if (typeof input !== 'string' || !input) return null;
  const fromCookie = input.includes('=') ? readCookie(input, name) : null;
  if (fromCookie) return fromCookie;
  if (input.includes('=')) return null;
  return input.trim() || null;
}

/**
 * 登录失败限流器：同账号 + IP 15 分钟窗口内失败 5 次 → 锁 15 分钟。
 * 窗口用 LOGIN_WINDOW_MS 实现：窗口过期后失败次数从 1 重新累计，避免跨窗口的零散失败误锁账号。
 * 纯内存（与旧地基口径一致，部署多实例时由入口网关/共享存储兜底，属演进项）。
 */
export function createLoginLockout({
  clock,
  maxFailures = AUTH_LIMITS.LOGIN_MAX_FAILURES,
  windowMs = AUTH_LIMITS.LOGIN_WINDOW_MS,
  lockMs = AUTH_LIMITS.LOGIN_LOCK_MS,
} = {}) {
  const now = () => (clock && typeof clock.now === 'function' ? clock.now() : Date.now());
  /** @type {Map<string, {failures: number, windowStart: number, lockedUntil: number}>} */
  const table = new Map();

  function prune(key) {
    const rec = table.get(key);
    if (!rec) return null;
    if (rec.lockedUntil) {
      if (now() >= rec.lockedUntil) {
        table.delete(key);
        return null;
      }
      return rec;
    }
    if (now() - rec.windowStart >= windowMs) {
      table.delete(key);
      return null;
    }
    return rec;
  }

  return {
    lockKey(identifier, ip) {
      return `${normalizeIdentifier(identifier)}|${String(ip || 'local')}`;
    },
    /** 返回剩余锁定毫秒；未锁返回 0 */
    lockedFor(key) {
      const rec = prune(key);
      if (!rec || !rec.lockedUntil) return 0;
      return Math.max(0, rec.lockedUntil - now());
    },
    recordFailure(key) {
      const rec = prune(key);
      const cur = rec || { failures: 0, windowStart: now(), lockedUntil: 0 };
      cur.failures += 1;
      if (cur.failures >= maxFailures) cur.lockedUntil = now() + lockMs;
      table.set(key, cur);
      return Boolean(cur.lockedUntil);
    },
    reset(key) {
      table.delete(key);
    },
  };
}

/** RBAC 权限判定：角色权限表可注入；admin 的 '*' 为通配 */
export function createRolePolicy(rolePermissions = DEFAULT_ROLE_PERMISSIONS) {
  const map = new Map();
  for (const [role, perms] of Object.entries(rolePermissions)) map.set(role, [...perms]);
  return {
    can(role, permission) {
      if (typeof role !== 'string' || typeof permission !== 'string' || !permission) return false;
      const perms = map.get(role);
      if (!perms) return false;
      return perms.includes('*') || perms.includes(permission);
    },
    permissionsOf(role) {
      return [...(map.get(role) || [])];
    },
  };
}

/**
 * D09 内核版角色策略（S17 内化 Casbin）。与 createRolePolicy 同签名、同行为。
 * 把「角色→权限点数组」翻译为 D09 策略行（p,role,permission,act 用占位资源），
 * 通配 '*' 沿用内核 WILDCARD 语义。内核只认配置与数据，不认框架。
 */
export function createD09RolePolicy(rolePermissions = DEFAULT_ROLE_PERMISSIONS) {
  const RES = '__role_permission__'; // 占位资源：本契约只判权限点，不判对象
  const ps = createPolicySet();
  for (const [role, perms] of Object.entries(rolePermissions)) {
    for (const perm of perms) ps.addPolicy(role, RES, perm);
  }
  const enforcer = createEnforcer('rbac', ps);
  const roles = Object.keys(rolePermissions);
  return {
    can(role, permission) {
      if (typeof role !== 'string' || typeof permission !== 'string' || !permission) return false;
      if (!roles.includes(role)) return false; // 未登记角色拒绝（对齐旧实现）
      return enforcer.enforce(role, RES, permission);
    },
    permissionsOf(role) {
      if (!roles.includes(role)) return [];
      return enforcer.permissionsOf(role, RES);
    },
  };
}

/** 账号视图裁剪（只暴露契约字段，绝不带口令哈希/盐） */
export function toAccountView(user) {
  const view = {
    id: user.id,
    account: user.account || user.username || user.email,
    email: user.email,
    name: user.name,
    role: user.role,
    banned: Boolean(user.banned),
  };
  if (user.banned && user.banReason === 'pending') view.pending = true;
  if (user.mustChangePassword) view.mustChangePassword = true;
  return view;
}

/** 会话视图（AuthSession） */
export function toAuthSession(user) {
  return {
    userId: user.id,
    email: user.email,
    ...(user.username ? { username: user.username } : {}),
    role: user.role,
    ...(user.mustChangePassword ? { mustChangePassword: true } : {}),
    twoFactorEnabled: Boolean(user.mfaEnabled),
  };
}

/** 审计回调安全发射：失败吞掉，不影响认证主流程；标签绝不带凭据 */
export async function emitAudit(onAudit, action, label) {
  if (typeof onAudit !== 'function') return;
  try {
    await onAudit(action, label);
  } catch {
    /* 审计尽力而为 */
  }
}
