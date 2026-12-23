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
  latestRelease(site) {
    const releases = this.listReleases(site);
    return releases.length ? structuredClone(releases[releases.length - 1]) : undefined;
  }

  /**
   * 登记一次发布。
   * @param {{site: string, env: string, commit: string, digest: string, segments?: string[], verify?: 'unverified'|'verified'}} input
   * @returns {object} 写入的发布记录
   */
  recordRelease({ site, env, commit, digest, segments = [], verify = 'unverified' }) {
    if (!site || !env || !commit || !digest) {
      throw new ReleaseLogError('RELEASE_REQUIRED', 'recordRelease 需要 site/env/commit/digest');
    }
    if (!VERIFY_STATES.includes(verify)) throw new ReleaseLogError('RELEASE_VERIFY', `verify 非法：${String(verify)}`);
    const entry = {
      schema: RELEASE_LOG_SCHEMA,
      kind: 'release',
      site,
      env,
      commit,
      digest,
      segments: [...segments],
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
  recordRollback({ site, reason, revertTo }) {
    if (!site || !reason || !revertTo) {
      throw new ReleaseLogError('ROLLBACK_REQUIRED', 'recordRollback 需要 site/reason/revertTo');
    }
    const prior = this._entries.find((e) => e.kind === 'release' && e.site === site && e.digest === revertTo);
    if (!prior) {
      throw new ReleaseLogError('RELEASE_LOG_UNKNOWN_REVERT', `回滚目标 ${revertTo} 不在站点 ${site} 的发布记录内`);
    }
    const entry = {
      schema: RELEASE_LOG_SCHEMA,
      kind: 'rollback',
      site,
      reason,
      revertTo,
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
