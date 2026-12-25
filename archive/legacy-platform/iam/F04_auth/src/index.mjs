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
export { createKvAuthFacade } from './kv-auth.mjs';
export { createKvAuthStore, createMapKvDb } from './kv-store.mjs';
export {
  buildMfaAuth, TWO_FACTOR_COOKIE, CHALLENGE_TTL_MS,
  generateTotpSecret, totpCode, verifyTotp, buildTotpURI,
  generateBackupCode, generateBackupCodes,
} from './mfa.mjs';
export {
  createBearerToken, hashToken, createTokenRecordStore, TOKEN_SCOPES, TOKEN_HASH_PREFIX, isValidScope,
} from './tokens.mjs';
export {
  AUTH_PROVIDER_KINDS, AUTH_PROVIDER_STATUSES,
  localPasswordProvider, oidcProvider,
  createOidcFacade, createAuthProviderRegistry, createDefaultAuthProviderRegistry,
  AuthProviderRegistryError, OidcProviderNotConfiguredError,
} from './providers.mjs';
export {
  SESSION_TRANSPORT_MODES,
  createSessionTransportPolicy, parseBearerToken, extractSessionCredential,
  buildSessionCookieHeader, requiresOriginCheck, describeSessionTransportPolicy,
  SessionTransportPolicyError,
} from './session-transport.mjs';
