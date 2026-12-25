/**
 * F04 认证 · 令牌治理（PAT / AI Bearer 令牌）。
 *
 * 标准口径（OWASP API Security Top 10 + 行业令牌实践）：
 *   - 明文只在签发时返回一次；库内只存 SHA-256 摘要（`sha256:<hex>`）；
 *   - 列表只展示前缀（前 N 位 + `…`），不回显明文或完整摘要；
 *   - 撤销按摘要/编号命中；过期令牌解析为 null；scope 仅 read / write；
 *   - 历史明文行首次使用后原地升级为摘要（懒升级，不重发明文）。
 *
 * 存储经注入的记录端口；本模块不直接访问数据库/网络。
 */
import { sha256Hex } from '#f07';

/** 允许的令牌范围（read 只读；write 读写）。 */
export const TOKEN_SCOPES = Object.freeze(['read', 'write']);

/** 摘要前缀标识（与库内 `token` 字段同格式）。 */
export const TOKEN_HASH_PREFIX = 'sha256';

/** 明文 Bearer 令牌前缀（AI 通道令牌，便于排障识别）。 */
export const TOKEN_PLAIN_PREFIX = 'kai-';

/** 计算令牌摘要；明文绝不落库。 */
export function hashToken(plaintext) {
  return `${TOKEN_HASH_PREFIX}:${sha256Hex(String(plaintext ?? ''))}`;
}

/** scope 合法性校验。 */
export function isValidScope(scope) {
  return TOKEN_SCOPES.includes(scope);
}

/**
 * 签发一枚 Bearer 令牌。
 * @param {{random: object, note?: string, scope?: string, userId?: string|null,
 *   createdAt?: number, expiresAt?: number|null, prefixLen?: number}} opts
 * @returns {{plaintext: string, record: object}} plaintext 仅本次返回
 */
export function createBearerToken({
  random, note = '', scope = 'write', userId = null,
  createdAt = Date.now(), expiresAt = null, prefixLen = 8,
} = {}) {
  if (!isValidScope(scope)) throw new Error('令牌范围非法（仅 read / write）');
  const plaintext = `${TOKEN_PLAIN_PREFIX}${random.base64Url(24)}`;
  const record = {
    id: random.hex(8),
    token: hashToken(plaintext),
    prefix: `${plaintext.slice(TOKEN_PLAIN_PREFIX.length, TOKEN_PLAIN_PREFIX.length + prefixLen)}…`,
    note: String(note ?? ''),
    scope,
    userId,
    createdAt,
    expiresAt: expiresAt ?? null,
    lastUsedAt: null,
    revoked: 0,
  };
  return { plaintext, record };
}

/** 记录视图（列表/解析返回面；不含明文，摘要标识可用于撤销）。 */
function toView(record) {
  return {
    id: record.id,
    token: record.token,
    prefix: record.prefix,
    note: record.note,
    scope: record.scope,
    userId: record.userId ?? null,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    lastUsedAt: record.lastUsedAt,
    revoked: Boolean(record.revoked),
  };
}

/**
 * 令牌记录内存仓储（测试/进程内默认件；换持久层时实现同接口即可）。
 * 接口：save / list / resolve / revoke / getByTokenHash。
 */
export function createTokenRecordStore() {
  /** @type {Map<string, object>} */
  const records = new Map();

  function upsert(record) {
    records.set(record.id, { ...record });
    return records.get(record.id);
  }

  function getByTokenHash(hash) {
    for (const row of records.values()) if (row.token === hash) return row;
    return null;
  }

  return {
    save(record) {
      return upsert(record);
    },

    list() {
      return [...records.values()].map(toView);
    },

    getByTokenHash(hash) {
      const row = getByTokenHash(hash);
      return row ? toView(row) : null;
    },

    /**
     * 凭明文解析令牌；过期/撤销返回 null；命中后懒升级历史明文行并更新 lastUsedAt。
     * @param {string} plaintext
     * @param {{now: () => number}} clock
     */
    resolve(plaintext, clock = { now: () => Date.now() }) {
      if (typeof plaintext !== 'string' || !plaintext) return null;
      const hash = hashToken(plaintext);
      let row = getByTokenHash(hash);
      // 历史明文行：首次使用原地升级为摘要
      if (!row) {
        for (const candidate of records.values()) {
          if (candidate.token === plaintext) {
            candidate.token = hash;
            row = candidate;
            break;
          }
        }
      }
      if (!row || row.revoked === 1) return null;
      if (row.expiresAt && clock.now() > row.expiresAt) return null;
      row.lastUsedAt = clock.now();
      records.set(row.id, { ...row });
      return toView(row);
    },

    /** 按编号或摘要撤销；返回是否命中。 */
    revoke(tokenIdOrHash) {
      const key = String(tokenIdOrHash ?? '');
      for (const row of records.values()) {
        if (row.id === key || row.token === key) {
          row.revoked = 1;
          records.set(row.id, { ...row });
          return true;
        }
      }
      return false;
    },
  };
}
