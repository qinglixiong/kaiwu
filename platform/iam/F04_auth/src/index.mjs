/**
 * F04 认证授权 · 统一出口。
 * 契约：contracts/D08_port/contracts/auth.md
 */
export {
  AUTH_LIMITS, AUTH_COOKIE, DEFAULT_ROLE_PERMISSIONS,
  assertPasswordPolicy, safeUsername, splitAccount, normalizeIdentifier,
  readCookie, buildSessionCookie, extractSessionToken,
  createLoginLockout, createRolePolicy, toAccountView, toAuthSession,
} from './policy.mjs';
export { createAuthService } from './service.mjs';
export { createBetterAuthFacade, createMemoryAuthStore } from './betterauth.mjs';
export { createMemoryAuth } from './memory.mjs';
export { createBetterAuthFacade as createBetterAuthAdapter } from './betterauth.mjs';
export { createMemoryAuth as createMemoryAuthFacade } from './memory.mjs';
