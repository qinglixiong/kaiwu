/**
 * D01 领域服务 · 资源字段规则（S26，纯函数、零 IO）。
 * 输入是资源契约里的 fields 形状（由 B07 defineResourceContract 归一化后的普通对象），
 * 输出是清洗后的可写值或字段级错误；不绑定 B07/C01，也不写任何 HTTP/存储逻辑。
 */
const EMPTY = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 纯历法校验（不调用 Date，保持 D01 零 IO）：闰年 + 每月天数。 */
function isValidDateText(raw) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1];
}

/** ISO 日期时间：YYYY-MM-DDTHH:mm[:ss[.SSS]][Z|±HH:mm]，逐段范围校验（零 IO）。 */
function isValidDateTimeText(raw) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?$/.exec(raw);
  if (!m || !isValidDateText(m[1])) return false;
  if (Number(m[2]) > 23 || Number(m[3]) > 59) return false;
  if (m[4] !== undefined && Number(m[4]) > 59) return false;
  if (m[6] && m[6] !== 'Z') {
    const zh = Number(m[6].slice(1, 3));
    const zm = Number(m[6].slice(4, 6));
    if (zh > 23 || zm > 59) return false;
  }
  return true;
}

function coerce(field, raw) {
  const label = field.label || field.name;
  switch (field.type) {
    case 'string':
    case 'text':
      if (typeof raw !== 'string') return { error: `${label}必须是文本` };
      return { value: raw };
    case 'number': {
      if (typeof raw === 'string' && raw.trim() === '') return { error: `${label}必须是数字` };
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isFinite(n)) return { error: `${label}必须是数字` };
      return { value: n };
    }
    case 'integer': {
      if (typeof raw === 'string' && raw.trim() === '') return { error: `${label}必须是整数` };
      const n = typeof raw === 'number' ? raw : Number(raw);
      if (!Number.isInteger(n)) return { error: `${label}必须是整数` };
      return { value: n };
    }
    case 'boolean':
      if (raw === true || raw === 1 || raw === '1' || raw === 'true') return { value: true };
      if (raw === false || raw === 0 || raw === '0' || raw === 'false') return { value: false };
      return { error: `${label}必须是布尔值` };
    case 'enum': {
      const values = Array.isArray(field.enum) ? field.enum : [];
      const text = typeof raw === 'string' ? raw : String(raw);
      if (!values.includes(text)) return { error: `${label}必须是指定选项之一` };
      return { value: text };
    }
    case 'date': {
      if (typeof raw !== 'string' || !isValidDateText(raw)) return { error: `${label}必须是 YYYY-MM-DD 有效日期` };
      return { value: raw };
    }
    case 'datetime': {
      if (typeof raw !== 'string' || !isValidDateTimeText(raw)) return { error: `${label}必须是 ISO 日期时间` };
      return { value: raw };
    }
    case 'json': {
      let parsed = raw;
      if (typeof raw === 'string') {
        try { parsed = JSON.parse(raw); } catch { return { error: `${label}必须是对象或数组（或合法 JSON 字符串）` }; }
      }
      if (!isPlainObject(parsed) && !Array.isArray(parsed)) return { error: `${label}必须是对象或数组` };
      try { JSON.stringify(parsed); } catch { return { error: `${label}不是合法 JSON 值` }; }
      return { value: parsed };
    }
    case 'file': {
      if (typeof raw === 'string') {
        if (raw.trim() === '') return { error: `${label}必须是文件引用` };
        return { value: raw };
      }
      if (!isPlainObject(raw)) return { error: `${label}必须是文件 key 字符串或文件引用对象` };
      const key = typeof raw.key === 'string' ? raw.key.trim() : '';
      if (!key) return { error: `${label}的文件引用缺少 key` };
      const out = { key };
      for (const k of ['url', 'name', 'mime', 'etag']) {
        if (raw[k] !== undefined) {
          if (typeof raw[k] !== 'string') return { error: `${label}.${k} 必须是字符串` };
          out[k] = raw[k];
        }
      }
      if (raw.size !== undefined) {
        if (!Number.isInteger(raw.size) || raw.size < 0) return { error: `${label}.size 必须是非负整数` };
        out.size = raw.size;
      }
      return { value: out };
    }
    default:
      return { error: `${label}的字段类型不受支持` };
  }
}

/** 校验单个已归一化值；返回错误文案或 null。 */
export function validateFieldValue(field, value) {
  const label = field.label || field.name;
  if (EMPTY(value)) return field.required ? `${label}必填` : null;
  if (field.type === 'string' || field.type === 'text') {
    const len = value.length;
    if (typeof field.minLength === 'number' && len < field.minLength) return `${label}至少 ${field.minLength} 个字符`;
    if (typeof field.maxLength === 'number' && len > field.maxLength) return `${label}不能超过 ${field.maxLength} 个字符`;
    if (typeof field.pattern === 'string') {
      let re;
      try { re = new RegExp(field.pattern); } catch { return `${label}的校验表达式配置无效`; }
      if (!re.test(value)) return `${label}格式不正确`;
    }
  }
  if (field.type === 'number' || field.type === 'integer') {
    if (typeof field.min === 'number' && value < field.min) return `${label}不能小于 ${field.min}`;
    if (typeof field.max === 'number' && value > field.max) return `${label}不能大于 ${field.max}`;
  }
  return null;
}

/**
 * 校验并清洗资源输入。
 * @param {Array<object>} fields 契约字段（普通对象）
 * @param {object} rawInput 端侧输入
 * @param {{ partial?: boolean }} [options] partial=true 用于更新（只校验传入字段）
 * @returns {{ values: object, errors: Record<string,string> }}
 */
export function validateResourceInput(fields, rawInput, { partial = false } = {}) {
  const errors = {};
  const values = {};
  if (!isPlainObject(rawInput)) return { values, errors: { _: '输入必须是对象' } };
  const byName = new Map(fields.map((f) => [f.name, f]));

  for (const key of Object.keys(rawInput)) {
    const field = byName.get(key);
    if (!field) { errors[key] = `不支持的字段：${key}`; continue; }
    if (field.readonly) { errors[key] = `${field.label || key}不可修改`; continue; }
    const raw = rawInput[key];
    if (EMPTY(raw)) {
      if (field.required) errors[key] = `${field.label || key}必填`;
      else { /* 允许清空可选字段 */ values[key] = raw === undefined ? null : raw; }
      continue;
    }
    const c = coerce(field, raw);
    if (c.error) { errors[key] = c.error; continue; }
    const msg = validateFieldValue(field, c.value);
    if (msg) { errors[key] = msg; continue; }
    values[key] = c.value;
  }

  if (!partial) {
    for (const field of fields) {
      if (Object.prototype.hasOwnProperty.call(rawInput, field.name)) continue;
      if (field.readonly) continue;
      if (field.default !== undefined) {
        const c = coerce(field, field.default);
        if (c.error) errors[field.name] = c.error;
        else {
          const msg = validateFieldValue(field, c.value);
          if (msg) errors[field.name] = msg;
          else values[field.name] = c.value;
        }
      } else if (field.required) {
        errors[field.name] = `${field.label || field.name}必填`;
      }
    }
  }
  return { values, errors };
}

/** 校验守卫名单与实现表匹配；缺失/非函数直接报错（装配期 fail-fast）。 */
export function assertGuardMap(guards, names = []) {
  if (!isPlainObject(guards) && typeof guards !== 'object') throw new TypeError('guards 必须是守卫函数映射');
  for (const name of names) {
    if (typeof guards[name] !== 'function') throw new Error(`缺少守卫实现：${name}`);
  }
  return true;
}

/**
 * 顺序运行纯函数守卫；首错返回 { ok:false, guard, message }，全过返回 { ok:true }。
 * 守卫必须同步；返回 Promise 视为违规（业务规则不得在 D01 内做 IO）。
 */
export function runResourceGuards(guards, names, context) {
  for (const name of names) {
    const fn = guards[name];
    if (typeof fn !== 'function') throw new Error(`缺少守卫实现：${name}`);
    const result = fn(context);
    if (result && typeof result.then === 'function') {
      throw new TypeError(`守卫「${name}」必须是同步纯函数，不得返回 Promise`);
    }
    if (typeof result === 'string' && result.trim()) return { ok: false, guard: name, message: result };
    if (result === false) return { ok: false, guard: name, message: '业务规则校验未通过' };
  }
  return { ok: true };
}
