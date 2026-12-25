/**
 * I07 发布与回滚层 · 发布记录 / 回滚记录（追加式 JSON 台账）。
 *
 * 职责：在不依赖真实云账号与远端平台的前提下，为「发布记录 → 发布后验证 → 回滚记录」
 * 提供可测试的本地台账模型。每条记录不可变、追加写入；回滚必须引用本站点已有发布记录，
 * 不存在无来源的回滚条目。
 *
 * 与运行态的边界：本模块是交付期记录模型，不调用部署 API；远端发布回执由 I05/I08 适配器接入。
 */
import fs from 'node:fs';
import path from 'node:path';

export const RELEASE_LOG_SCHEMA = 'kaiwu.release-log/1';

const VERIFY_STATES = Object.freeze(['unverified', 'verified']);
const SECRET_KEY_RE = /(secret|password|passwd|token|credential|api[_-]?key|private[_-]?key|access[_-]?key)/i;
const ENV_REF_KEYS = new Set(['configRef', 'environment']);

/** 递归拒绝密钥/凭据字段：发布台账只允许环境配置引用，不允许密钥或内联配置值入库。 */
export function assertNoSecrets(value, trail = '$') {
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoSecrets(v, `${trail}[${i}]`));
    return;
  }
  if (!value || typeof value !== 'object') return;
  for (const [key, val] of Object.entries(value)) {
    if (SECRET_KEY_RE.test(key)) {
      throw new ReleaseLogError('RELEASE_SECRET_FORBIDDEN', `发布台账禁止写入密钥/凭据字段：${trail}.${key}`);
    }
    assertNoSecrets(val, `${trail}.${key}`);
  }
}

function normalizeEnvRef(envRef) {
  if (envRef === null || envRef === undefined) return null;
  if (typeof envRef === 'string') {
    if (!envRef.trim()) throw new ReleaseLogError('RELEASE_ENV_REF', 'envRef 引用不能为空字符串');
    return envRef;
  }
  if (typeof envRef !== 'object' || Array.isArray(envRef)) throw new ReleaseLogError('RELEASE_ENV_REF', 'envRef 必须是字符串或配置引用对象');
  assertNoSecrets(envRef, 'envRef');
  if (typeof envRef.configRef !== 'string' || !envRef.configRef.trim()) {
    throw new ReleaseLogError('RELEASE_ENV_REF', 'envRef 对象必须包含非空 configRef（环境配置引用）');
  }
  for (const key of Object.keys(envRef)) {
    if (!ENV_REF_KEYS.has(key)) throw new ReleaseLogError('RELEASE_ENV_INLINE', `envRef 只允许配置引用字段 configRef/environment，禁止内联：${key}`);
  }
  const out = { configRef: envRef.configRef.trim() };
  if (envRef.environment !== undefined) out.environment = String(envRef.environment);
  return out;
}

/** 台账错误码。 */
export class ReleaseLogError extends Error {
  /**
   * @param {string} code 错误码
   * @param {string} message 人类可读说明
   */
  constructor(code, message) {
    super(message);
    this.name = 'ReleaseLogError';
    this.code = code;
  }
}

/**
 * 追加式发布台账。
 */
export class ReleaseLog {
  /**
   * @param {{file: string, now?: () => number}} opts file 台账路径；now 时钟注入（测试确定性）
   */
  constructor({ file, now = Date.now } = {}) {
    if (!file) throw new ReleaseLogError('RELEASE_LOG_PATH', 'ReleaseLog 需要 file 路径');
    this.file = file;
    this._now = now;
    this._entries = [];
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!parsed || parsed.schema !== RELEASE_LOG_SCHEMA) {
        throw new ReleaseLogError('RELEASE_LOG_SCHEMA', `台账 schema 不符：${file}`);
      }
      this._entries = parsed.entries || [];
    }
  }

  /** 全部条目（只读副本）。 */
  entries() {
    return this._entries.map((e) => structuredClone(e));
  }

  /**
   * 列出某站点发布记录（未传 site 则全部）。
   * @param {string} [site]
   * @returns {object[]}
   */
  listReleases(site) {
    return this._entries.filter((e) => e.kind === 'release' && (!site || e.site === site));
  }

  /**
   * 站点最近一条发布记录。
   * @param {string} site
   * @returns {object|undefined}
   */
  latestRelease(site, env) {
    const releases = this._entries.filter((e) => e.kind === 'release' && (!site || e.site === site) && (!env || e.env === env));
    return releases.length ? structuredClone(releases[releases.length - 1]) : undefined;
  }

  /**
   * 某 (site, env) 当前生效的发布指针：发布/晋升写入 release 条目，回滚写入带 env 的 rollback 条目；
   * 按追加顺序归并出该环境当前生效制品，并返回对应的发布记录（附 currentDigest / rolledBackBy）。
   * @param {string} site
   * @param {string} env
   * @returns {object|undefined}
   */
  currentRelease(site, env) {
    if (!site || !env) throw new ReleaseLogError('CURRENT_RELEASE_REQUIRED', 'currentRelease 需要 site 与 env');
    let digest = null;
    let rollback = null;
    for (const e of this._entries) {
      if (e.kind === 'release' && e.site === site && e.env === env) {
        digest = e.artifactFingerprint ?? e.digest;
        rollback = null;
      } else if (e.kind === 'rollback' && e.site === site && e.env === env) {
        digest = e.revertTo;
        rollback = e;
      }
    }
    if (!digest) return undefined;
    let release = null;
    for (const e of this._entries) {
      if (e.kind === 'release' && e.site === site && e.env === env && (e.artifactFingerprint ?? e.digest) === digest) release = e;
    }
    if (!release) {
      for (const e of this._entries) if (e.kind === 'release' && e.site === site && e.digest === digest) release = e;
    }
    if (!release) return undefined;
    return { ...structuredClone(release), currentDigest: digest, rolledBackBy: rollback ? structuredClone(rollback) : null };
  }

  /**
   * 登记一次发布。
   * @param {{site: string, env: string, commit: string, digest: string, segments?: string[], verify?: 'unverified'|'verified'}} input
   * @returns {object} 写入的发布记录
   */
  recordRelease({ site, env, commit, digest, segments = [], verify = 'unverified', envRef = null, artifactFingerprint = null }) {
    if (!site || !env || !commit || !digest) {
      throw new ReleaseLogError('RELEASE_REQUIRED', 'recordRelease 需要 site/env/commit/digest');
    }
    if (!VERIFY_STATES.includes(verify)) throw new ReleaseLogError('RELEASE_VERIFY', `verify 非法：${String(verify)}`);
    const ref = normalizeEnvRef(envRef);
    assertNoSecrets(segments, 'segments');
    const entry = {
      schema: RELEASE_LOG_SCHEMA,
      kind: 'release',
      site,
      env,
      commit,
      digest,
      artifactFingerprint: artifactFingerprint ?? digest,
      segments: structuredClone([...segments]),
      envRef: ref,
      verify,
      recordedAt: this._now(),
    };
    this._push(entry);
    return structuredClone(entry);
  }

  /**
   * 晋升：把某环境已发布制品的同一指纹直接登记到目标环境（不重打包、不换指纹），只追加环境配置引用。
   * @param {{site: string, digest: string, fromEnv: string, toEnv: string, envRef: object|string, verify?: 'unverified'|'verified'}} input
   * @returns {object} 目标环境的新发布记录
   */
  promoteRelease({ site, digest, fromEnv, toEnv, envRef, verify = 'unverified' }) {
    if (!site || !digest || !fromEnv || !toEnv) {
      throw new ReleaseLogError('PROMOTE_REQUIRED', 'promoteRelease 需要 site/digest/fromEnv/toEnv');
    }
    if (fromEnv === toEnv) throw new ReleaseLogError('PROMOTE_SAME_ENV', '晋升的源环境与目标环境不能相同');
    if (!VERIFY_STATES.includes(verify)) throw new ReleaseLogError('RELEASE_VERIFY', `verify 非法：${String(verify)}`);
    const ref = normalizeEnvRef(envRef);
    if (!ref) throw new ReleaseLogError('PROMOTE_ENV_REF', '晋升必须提供目标环境配置引用 envRef');
    const source = this._entries.find((e) => e.kind === 'release' && e.site === site && e.env === fromEnv
      && (e.artifactFingerprint ?? e.digest) === digest);
    if (!source) throw new ReleaseLogError('RELEASE_NOT_FOUND', `未找到源环境发布记录：${site}/${fromEnv}/${digest}`);
    const entry = {
      schema: RELEASE_LOG_SCHEMA,
      kind: 'release',
      site,
      env: toEnv,
      commit: source.commit,
      digest,
      artifactFingerprint: digest,
      segments: structuredClone(source.segments ?? []),
      envRef: ref,
      promotedFrom: { env: fromEnv, recordedAt: source.recordedAt },
      verify,
      recordedAt: this._now(),
    };
    this._push(entry);
    return structuredClone(entry);
  }

  /**
   * 把某站点某指纹的发布记录标记为已验证。
   * @param {string} site
   * @param {string} digest
   */
  verifyRelease(site, digest) {
    const entry = this._entries.find((e) => e.kind === 'release' && e.site === site && e.digest === digest);
    if (!entry) throw new ReleaseLogError('RELEASE_NOT_FOUND', `未找到发布记录：${site} ${digest}`);
    entry.verify = 'verified';
    this._persist();
  }

  /**
   * 登记一次回滚：必须引用本站点已有发布记录的指纹。
   * @param {{site: string, reason: string, revertTo: string}} input revertTo 回滚到的发布指纹
   * @returns {object} 写入的回滚记录
   */
  recordRollback({ site, reason, revertTo, env }) {
    if (!site || !reason || !revertTo) {
      throw new ReleaseLogError('ROLLBACK_REQUIRED', 'recordRollback 需要 site/reason/revertTo');
    }
    const candidates = this._entries.filter((e) => e.kind === 'release' && e.site === site && (e.artifactFingerprint ?? e.digest) === revertTo);
    const prior = env
      ? candidates.find((e) => e.env === env)
      : candidates[candidates.length - 1];
    if (!prior) {
      throw new ReleaseLogError('RELEASE_LOG_UNKNOWN_REVERT', `回滚目标 ${revertTo} 不在站点 ${site}${env ? `/${env}` : ''} 的发布记录内`);
    }
    const targetEnv = env ?? prior.env;
    const before = this.currentRelease(site, targetEnv);
    const entry = {
      schema: RELEASE_LOG_SCHEMA,
      kind: 'rollback',
      site,
      env: targetEnv,
      reason,
      revertTo,
      fromDigest: before?.currentDigest ?? null,
      revertToCommit: prior.commit,
      recordedAt: this._now(),
    };
    this._push(entry);
    return structuredClone(entry);
  }

  _push(entry) {
    this._entries.push(entry);
    this._persist();
  }

  _persist() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const payload = JSON.stringify({ schema: RELEASE_LOG_SCHEMA, entries: this._entries }, null, 2) + '\n';
    fs.writeFileSync(this.file, payload);
  }
}
