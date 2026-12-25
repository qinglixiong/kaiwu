/**
 * H04 安全 · SQL 参数化辅助（零依赖，纯函数）。
 * 对标：OWASP SQL Injection Prevention Cheat Sheet（参数化查询优先；标识符/排序走白名单）。
 * 价值观：值永远走占位符；必须拼进 SQL 的结构（表名/列名/排序方向）只接受白名单校验后的标识符。
 */

export class SqlIdentifierError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SqlIdentifierError';
  }
}

const SAFE_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;

/**
 * 参数化标签模板：
 *   sql`SELECT * FROM users WHERE id = ${id} AND role IN (${roles})`
 * → { text: 'SELECT * FROM users WHERE id = ? AND role IN (?, ?)', params: [id, ...roles] }
 * 数组参数自动展开为对应数量的占位符；空数组产出 NULL（永真/永假由调用方决定）。
 * @param {TemplateStringsArray} strings
 * @param {...unknown} values
 */
export function sql(strings, ...values) {
  if (!Array.isArray(strings) || !Array.isArray(strings.raw)) {
    throw new TypeError('sql 只能作为标签模板使用：sql`...${值}...`');
  }
  let text = strings[0] ?? '';
  /** @type {unknown[]} */
  const params = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (Array.isArray(v)) {
      if (v.length === 0) {
        text += 'NULL';
      } else {
        text += v.map(() => '?').join(', ');
        for (const item of v) params.push(normalizeParam(item));
      }
    } else {
      text += '?';
      params.push(normalizeParam(v));
    }
    text += strings[i + 1] ?? '';
  }
  return Object.freeze({ text: text.trim(), params: Object.freeze(params) });
}

function normalizeParam(v) {
  if (v === undefined) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object' && v !== null && !(v instanceof Uint8Array)) {
    throw new TypeError('sql 参数只接受标量/日期/字节，对象请先序列化并显式校验');
  }
  return v;
}

/**
 * 校验动态标识符（表名/列名）：默认只允许字母/下划线/数字且以字母或下划线开头；可叠加白名单。
 * @param {string} name
 * @param {{allowlist?: readonly string[]}} [opts]
 */
export function assertSafeIdentifier(name, opts = {}) {
  const s = String(name ?? '');
  if (opts.allowlist && !opts.allowlist.includes(s)) {
    throw new SqlIdentifierError(`标识符不在白名单：${JSON.stringify(s.slice(0, 40))}`);
  }
  if (!SAFE_IDENTIFIER.test(s)) {
    throw new SqlIdentifierError(`非法标识符：${JSON.stringify(s.slice(0, 40))}`);
  }
  return s;
}

/** SQL 标准双引号标识符转义（先过白名单校验，再按标准双写引号） */
export function quoteIdentifier(name, opts = {}) {
  const safe = assertSafeIdentifier(name, opts);
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * ORDER BY 白名单映射：外部只传逻辑名，物理列名与方向由白名单决定。
 * @param {string} requested
 * @param {Record<string, string>} allowed 逻辑名 → 物理列名
 * @param {'ASC'|'DESC'} [direction]
 */
export function orderBy(requested, allowed, direction = 'ASC') {
  if (!Object.prototype.hasOwnProperty.call(allowed, requested)) {
    throw new SqlIdentifierError(`排序字段不在白名单：${JSON.stringify(String(requested).slice(0, 40))}`);
  }
  const dir = String(direction).toUpperCase();
  if (dir !== 'ASC' && dir !== 'DESC') throw new SqlIdentifierError(`排序方向非法：${String(direction).slice(0, 10)}`);
  return `${quoteIdentifier(allowed[requested])} ${dir}`;
}

/**
 * 绑定自检：文本里的 ? 占位符数量必须与参数个数一致（防漏参/多参）。
 * @param {string} text
 * @param {readonly unknown[]} params
 */
export function assertParamCount(text, params) {
  let count = 0;
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'" && !inDouble) {
      if (inSingle && text[i + 1] === "'") i++;
      else inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      if (inDouble && text[i + 1] === '"') i++;
      else inDouble = !inDouble;
    } else if (ch === '?' && !inSingle && !inDouble) {
      count++;
    }
  }
  if (count !== params.length) {
    throw new SqlIdentifierError(`占位符数量(${count})与参数数量(${params.length})不一致`);
  }
  return true;
}
