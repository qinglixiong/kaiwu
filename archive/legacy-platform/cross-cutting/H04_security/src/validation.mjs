/**
 * H04 安全 · 声明式输入校验与净化（零依赖，纯函数）。
 * 对标：OWASP Input Validation Cheat Sheet / JSON Schema 2020-12 语义子集。
 * 规则：白名单优先；对象默认拒绝未声明字段；错误消息点名路径，不回显值。
 */

export class ValidationError extends Error {
  /**
   * @param {{path: string, message: string}[]} issues
   * @param {string} [label]
   */
  constructor(issues, label = '输入') {
    const first = issues[0];
    super(`${label}校验失败：${issues.length} 项（${first ? `${first.path} ${first.message}` : '未知'}）`);
    this.name = 'ValidationError';
    this.issues = issues;
  }
}

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);

const FORMATS = {
  email: (s) => s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s),
  url: (s) => {
    try {
      const u = new URL(s);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  },
  uuid: (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(s),
  'date-time': (s) => !Number.isNaN(Date.parse(s)),
  // 账号 = 用户名或邮箱：不强制邮箱，只挡控制字符与明显非法字符
  account: (s) => /^[A-Za-z0-9_.@-]{1,64}$/.test(s),
};

/**
 * @param {unknown} value
 * @param {Record<string, any>} schema
 * @param {string} [path]
 * @returns {{ok: boolean, value?: any, errors: {path: string, message: string}[]}}
 */
export function validate(value, schema, path = '$') {
  /** @type {{path: string, message: string}[]} */
  const errors = [];
  const out = validateNode(value, schema, path, errors);
  return errors.length ? { ok: false, errors } : { ok: true, value: out, errors };
}

/**
 * 校验失败直接抛 ValidationError，成功返回净化后的值。
 * @param {unknown} value
 * @param {Record<string, any>} schema
 * @param {string} [label]
 */
export function assertValid(value, schema, label) {
  const r = validate(value, schema, '$');
  if (!r.ok) throw new ValidationError(r.errors, label);
  return r.value;
}

function validateStringNode(value, schema, path, errors) {
  let s = value;
  if (schema.trim) s = s.trim();
  if (schema.stripControl) s = stripControlChars(s);
  if (schema.lowercase) s = s.toLowerCase();
  if (hasOwn(schema, 'min') && s.length < schema.min) errors.push({ path, message: `长度不足 ${schema.min}` });
  if (hasOwn(schema, 'max') && s.length > schema.max) errors.push({ path, message: `长度超过 ${schema.max}` });
  if (schema.pattern instanceof RegExp && !schema.pattern.test(s)) errors.push({ path, message: `格式不符合 ${schema.pattern}` });
  if (schema.format) {
    const fn = FORMATS[schema.format];
    if (!fn) errors.push({ path, message: `未知格式 ${schema.format}` });
    else if (!fn(s)) errors.push({ path, message: `不是合法 ${schema.format}` });
  }
  return errors.some((e) => e.path === path) ? undefined : s;
}

function validateArrayNode(value, schema, path, errors) {
  if (hasOwn(schema, 'min') && value.length < schema.min) errors.push({ path, message: `至少 ${schema.min} 项` });
  if (hasOwn(schema, 'max') && value.length > schema.max) errors.push({ path, message: `至多 ${schema.max} 项` });
  const items = [];
  value.forEach((item, i) => {
    const r = validateNode(item, schema.items || { type: 'any' }, `${path}[${i}]`, errors);
    items.push(r);
  });
  if (schema.unique && new Set(items.map((x) => JSON.stringify(x))).size !== items.length) {
    errors.push({ path, message: '存在重复项' });
  }
  return items;
}

function checkNodeType(value, t, actual, path, errors) {
  if (t === 'integer') {
    if (actual !== 'number' || !Number.isInteger(value)) {
      errors.push({ path, message: `应为整数，实际 ${actual}` });
      return false;
    }
  } else if (t === 'number') {
    if (actual !== 'number' || !Number.isFinite(value)) {
      errors.push({ path, message: `应为有限数字，实际 ${actual}` });
      return false;
    }
  } else if (actual !== t) {
    errors.push({ path, message: `应为 ${t}，实际 ${actual}` });
    return false;
  }
  return true;
}

function validateNode(value, schema, path, errors) {
  if (!schema || typeof schema !== 'object') return value;
  const nullable = schema.nullable === true;
  if (value === null || value === undefined) {
    if (hasOwn(schema, 'default') && value === undefined) return clone(schema.default);
    if (nullable) return null;
    if (schema.required === false || schema.optional === true) return undefined;
    errors.push({ path, message: '必填' });
    return undefined;
  }

  const t = schema.type || 'any';
  const actual = typeOf(value);

  if (t !== 'any' && !checkNodeType(value, t, actual, path, errors)) return undefined;

  if (hasOwn(schema, 'enum') && !schema.enum.includes(value)) {
    errors.push({ path, message: `不在允许取值内` });
    return undefined;
  }

  if (t === 'any' && !schema.fields) return value;

  if (t === 'string') return validateStringNode(value, schema, path, errors);

  if (t === 'number' || t === 'integer') {
    if (hasOwn(schema, 'min') && value < schema.min) errors.push({ path, message: `不得小于 ${schema.min}` });
    if (hasOwn(schema, 'max') && value > schema.max) errors.push({ path, message: `不得大于 ${schema.max}` });
    return value;
  }

  if (t === 'boolean') return value;

  if (t === 'array') return validateArrayNode(value, schema, path, errors);

  if (t === 'object' || t === 'any') {
    if (actual !== 'object') return value;
    if (!isPlainObject(value)) {
      errors.push({ path, message: '应为普通对象' });
      return undefined;
    }
    const fields = schema.fields || {};
    const out = {};
    for (const [key, fieldSpec] of Object.entries(fields)) {
      const has = hasOwn(value, key) && value[key] !== undefined;
      if (!has) {
        if (fieldSpec && hasOwn(fieldSpec, 'default')) out[key] = clone(fieldSpec.default);
        else if (fieldSpec && (fieldSpec.required === true || fieldSpec.optional === false)) {
          errors.push({ path: keyPath(path, key), message: '必填' });
        }
        continue;
      }
      const r = validateNode(value[key], fieldSpec, keyPath(path, key), errors);
      if (r !== undefined) out[key] = r;
    }
    if (schema.additionalProperties !== true) {
      for (const key of Object.keys(value)) {
        if (!hasOwn(fields, key)) errors.push({ path: keyPath(path, key), message: '未声明字段' });
      }
    } else {
      for (const key of Object.keys(value)) if (!hasOwn(fields, key)) out[key] = value[key];
    }
    const cleaned = errors.some((e) => e.path === path || e.path.startsWith(`${path}.`) || e.path.startsWith(`${path}[`));
    return cleaned ? undefined : out;
  }

  return value;
}

function keyPath(path, key) {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
}

function clone(v) {
  if (Array.isArray(v)) return v.map(clone);
  if (isPlainObject(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]));
  return v;
}

/** 去掉 C0/C1 控制字符（保留 \t \n \r），防终端/日志注入与响应拆分 */
export function stripControlChars(text) {
  // eslint-disable-next-line no-control-regex
  return String(text).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, '');
}

/** HTML 转义（输出编码，防 XSS）：& < > " ' */
export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 响应头值安全：禁止 CR/LF，防头注入 */
export function assertHeaderSafe(value, label = 'header value') {
  if (/[\r\n\u0000]/.test(String(value))) throw new ValidationError([{ path: label, message: '含非法换行/空字节' }], label);
  return String(value);
}

export function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

/** 只保留白名单字段；常用于日志/响应裁剪 */
export function pick(obj, keys) {
  const out = {};
  if (!isPlainObject(obj)) return out;
  for (const k of keys) if (hasOwn(obj, k)) out[k] = obj[k];
  return out;
}

export const formats = Object.freeze({ ...FORMATS });
