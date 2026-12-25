/**
 * F04 认证 · 可插拔认证 provider 端口（AuthProvider port）。
 *
 * 行业口径（六边形端口 / 适配器，对齐 OIDC 与主流身份平台抽象）：
 *   - 业务只依赖本端口描述符与工厂返回的 AuthFacade 表面；换身份提供者 = 换 provider 适配器，
 *     端口、数值口径与契约套件不变。
 *   - provider 描述符封闭词表：providerId / kind / status；status 取值
 *     `verified`（契约测试通过且能力已核实）/ `planned`（骨架在途，未接真实依赖）/ `unknown`（能力未核实）。
 *   - 本地口令 provider 已实现（包装既有 betterauth / memory / kv 三档引擎，同一 Auth 契约套件）；
 *     OIDC provider 为骨架：ID Token 校验器经注入端口，本模块不发起任何外网请求；未注入时 fail-closed。
 *
 * 注意：D08 auth 契约当前口径为「不做 OAuth / 短信登录」；本端口是可插拔扩展位，
 * OIDC 适配器真实落地需先回控制面更新契约与兼容性判定（见回报登记项）。
 */
import { createBetterAuthFacade } from './betterauth.mjs';
import { createMemoryAuth } from './memory.mjs';
import { createKvAuthFacade } from './kv-auth.mjs';

/** provider 类别封闭词表。 */
export const AUTH_PROVIDER_KINDS = Object.freeze({
  PASSWORD: 'password',
  OIDC: 'oidc',
});

/** provider 落地状态封闭词表。 */
export const AUTH_PROVIDER_STATUSES = Object.freeze({
  VERIFIED: 'verified',
  PLANNED: 'planned',
  UNKNOWN: 'unknown',
});

const VALID_KINDS = new Set(Object.values(AUTH_PROVIDER_KINDS));
const VALID_STATUSES = new Set(Object.values(AUTH_PROVIDER_STATUSES));

/** 本地口令 provider 可选引擎（同一 Auth 契约套件，换引擎业务零改动）。 */
const LOCAL_PASSWORD_ENGINES = Object.freeze({
  betterauth: (opts) => createBetterAuthFacade(opts),
  memory: (opts) => createMemoryAuth(opts),
  kv: (opts) => createKvAuthFacade(opts),
});

/** 非法 provider 描述符（fail-closed，登记阶段即拒绝）。 */
export class AuthProviderRegistryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthProviderRegistryError';
  }
}

/** OIDC 适配器未配置：校验器/交换器未注入（status=planned，不接真实 IdP 时拒绝放行）。 */
export class OidcProviderNotConfiguredError extends Error {
  constructor(message) {
    super(message);
    this.name = 'OidcProviderNotConfiguredError';
  }
}

function validateDescriptor(entry) {
  if (!entry || typeof entry !== 'object') throw new AuthProviderRegistryError('provider 描述符必须是对象');
  if (typeof entry.providerId !== 'string' || !/^[a-z][a-z0-9-]*$/.test(entry.providerId)) {
    throw new AuthProviderRegistryError(`providerId 非法：${String(entry.providerId)}`);
  }
  if (!VALID_KINDS.has(entry.kind)) throw new AuthProviderRegistryError(`provider ${entry.providerId} kind 非法：${String(entry.kind)}`);
  if (!VALID_STATUSES.has(entry.status)) throw new AuthProviderRegistryError(`provider ${entry.providerId} status 非法：${String(entry.status)}`);
  if (typeof entry.create !== 'function') throw new AuthProviderRegistryError(`provider ${entry.providerId} 缺少 create 工厂`);
}

/**
 * OIDC 门面骨架（Authorization Code + PKCE 流程占位）。
 * 校验/交换均经注入端口；未注入对应端口时 fail-closed，不做默认放行、不发外网请求。
 * @param {{verifier?: {verify: (input: object) => Promise<object>}, exchanger?: {exchangeCode: (input: object) => Promise<object>}}} [options]
 */
export function createOidcFacade(options = {}) {
  const verifier = options.verifier;
  const exchanger = options.exchanger;
  return {
    providerId: 'oidc',
    kind: AUTH_PROVIDER_KINDS.OIDC,
    status: AUTH_PROVIDER_STATUSES.PLANNED,
    supportsPasswordLogin: false,
    supportedFlows: Object.freeze(['authorization-code-pkce']),

    /**
     * 校验 ID Token（iss/aud/exp/nonce/签名）。校验器经注入；未注入拒绝。
     * @param {{idToken: string, nonce?: string, now?: number}} input
     */
    async verifyIdToken(input) {
      if (!verifier || typeof verifier.verify !== 'function') {
        throw new OidcProviderNotConfiguredError('OIDC verifier 未注入（status=planned：未接真实 IdP，ID Token 签名/声明校验待落地）');
      }
      return verifier.verify({ idToken: input?.idToken, nonce: input?.nonce, now: input?.now ?? Date.now() });
    },

    /**
     * 用授权码换会话令牌。交换器经注入；未注入拒绝。
     * @param {{code: string, codeVerifier?: string, redirectUri?: string}} input
     */
    async exchangeCode(input) {
      if (!exchanger || typeof exchanger.exchangeCode !== 'function') {
        throw new OidcProviderNotConfiguredError('OIDC exchanger 未注入（status=planned：回调会话签发与登出回调待落地）');
      }
      return exchanger.exchangeCode({
        code: input?.code,
        codeVerifier: input?.codeVerifier,
        redirectUri: input?.redirectUri,
      });
    },

    /** 缺口与能力快照（供装配/审计读取，不含凭据）。 */
    describe() {
      return Object.freeze({
        providerId: 'oidc',
        kind: this.kind,
        status: this.status,
        supportsPasswordLogin: this.supportsPasswordLogin,
        supportedFlows: [...this.supportedFlows],
        gaps: Object.freeze([
          '未接入 IdP 发现文档（.well-known/openid-configuration）',
          '未实现 ID Token 签名校验（JWKS / nonce / aud / iss / exp 校验器待注入）',
          '未实现回调会话签发与 RP-initiated logout 登出回调',
        ]),
      });
    },
  };
}

/**
 * 本地口令 provider（verified）：包装既有三档引擎，返回同一 AuthFacade 表面。
 * options.engine 选引擎：`betterauth`（默认）/ `memory` / `kv`；其余选项透传引擎工厂。
 */
export const localPasswordProvider = Object.freeze({
  providerId: 'local-password',
  kind: AUTH_PROVIDER_KINDS.PASSWORD,
  status: AUTH_PROVIDER_STATUSES.VERIFIED,
  description: '本地口令认证（口令哈希存储、会话、TOTP MFA+备份码、PAT/AI 令牌治理）；包装 betterauth 兼容门面，memory/kv 为同契约引擎。',
  engines: Object.freeze(Object.keys(LOCAL_PASSWORD_ENGINES)),
  create(options = {}) {
    const engine = options.engine || 'betterauth';
    const factory = LOCAL_PASSWORD_ENGINES[engine];
    if (!factory) throw new AuthProviderRegistryError(`本地口令引擎未登记：${String(engine)}`);
    return factory(options);
  },
});

/** OIDC provider 骨架（planned）。 */
export const oidcProvider = Object.freeze({
  providerId: 'oidc',
  kind: AUTH_PROVIDER_KINDS.OIDC,
  status: AUTH_PROVIDER_STATUSES.PLANNED,
  description: 'OIDC 身份提供者骨架；ID Token 校验与授权码交换经注入端口，不发起外网请求；真实 IdP 对接待落地。',
  create(options = {}) {
    return createOidcFacade(options);
  },
});

/**
 * 认证 provider 注册表（选择器）。
 * 登记阶段校验描述符封闭词表与工厂存在；取用未知 providerId 一律 fail-closed。
 * @param {Array<{providerId: string, kind: string, status: string, create: (options?: object) => object}>} entries
 */
export function createAuthProviderRegistry(entries = []) {
  /** @type {Map<string, object>} */
  const map = new Map();
  for (const entry of entries) {
    validateDescriptor(entry);
    if (map.has(entry.providerId)) throw new AuthProviderRegistryError(`providerId 重复登记：${entry.providerId}`);
    map.set(entry.providerId, Object.freeze({ ...entry }));
  }

  return {
    /** 已登记 provider 描述符快照（不含工厂实现）。 */
    list() {
      return [...map.values()].map((p) => Object.freeze({
        providerId: p.providerId,
        kind: p.kind,
        status: p.status,
        description: p.description ?? '',
      }));
    },
    has(providerId) {
      return map.has(providerId);
    },
    /** 取描述符；未登记拒绝（fail-closed）。 */
    get(providerId) {
      const entry = map.get(providerId);
      if (!entry) throw new AuthProviderRegistryError(`未登记的认证 provider：${String(providerId)}`);
      return entry;
    },
    /** 经工厂创建 provider 门面；options 透传注入依赖（含本地口令引擎选择）。 */
    createFacade(providerId, options = {}) {
      return this.get(providerId).create(options);
    },
  };
}

/** 默认注册表：本地口令（verified）+ OIDC 骨架（planned）。 */
export function createDefaultAuthProviderRegistry() {
  return createAuthProviderRegistry([localPasswordProvider, oidcProvider]);
}
