/**
 * H02 配置层 · 多环境 + 外置 + 启动期校验（零依赖，纯函数为主）。
 * 对标：12-Factor App III Config；OWASP Secrets Management（错误不回显值）。
 * 取值优先级（低→高）：字段默认值 → 当前环境 profile → .local/env.local（非生产）→ 进程环境变量。
 */
import fs from 'node:fs';
import { validate, parseEnvFile } from '../../H04_security/src/index.mjs';

export class ConfigError extends Error {
  /**
   * @param {{path: string, message: string}[]} issues
   * @param {string} [configName]
   */
  constructor(issues, configName = '配置') {
    const first = issues[0];
    super(`${configName}校验失败：${issues.length} 项（${first ? `${first.path} ${first.message}` : '未知'}）`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

const FIELD_TYPES = new Set(['string', 'number', 'integer', 'boolean', 'json', 'list', 'any']);
const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;
const DEFAULT_ENVS = Object.freeze(['development', 'test', 'production']);

/**
 * 声明配置 schema（冻结、可复用）。
 * @param {{
 *   name?: string,
 *   envVar?: string,
 *   environments?: string[],
 *   defaultEnv?: string,
 *   fields: Record<string, {
 *     type: 'string'|'number'|'integer'|'boolean'|'json'|'list'|'any',
 *     env?: string, required?: boolean, default?: unknown, secret?: boolean,
 *     min?: number, max?: number, pattern?: RegExp, enum?: unknown[], format?: string,
 *     itemSchema?: Record<string, any>, trim?: boolean, lowercase?: boolean,
 *   }>,
 *   profiles?: Record<string, Record<string, unknown>>,
 * }} def
 */
export function defineConfig(def) {
  if (!def || typeof def !== 'object') throw new TypeError('defineConfig 需要定义对象');
  const environments = Object.freeze([...(def.environments || DEFAULT_ENVS)]);
  if (!environments.length) throw new TypeError('environments 不能为空');
  const defaultEnv = def.defaultEnv || 'development';
  if (!environments.includes(defaultEnv)) throw new TypeError(`defaultEnv=${defaultEnv} 不在 environments 内`);
  const envVar = def.envVar || 'APP_ENV';
  if (!ENV_NAME.test(envVar)) throw new TypeError(`非法环境变量名：${envVar}`);
  if (!def.fields || typeof def.fields !== 'object' || !Object.keys(def.fields).length) throw new TypeError('fields 不能为空');

  const fields = {};
  for (const [key, spec] of Object.entries(def.fields)) {
    if (!spec || typeof spec !== 'object') throw new TypeError(`字段 ${key} 缺少定义`);
    if (!FIELD_TYPES.has(spec.type)) throw new TypeError(`字段 ${key} 类型不支持：${spec.type}`);
    if (spec.env && !ENV_NAME.test(spec.env)) throw new TypeError(`字段 ${key} 的环境变量名非法：${spec.env}`);
    if (spec.secret && spec.default !== undefined && spec.default !== '') {
      throw new TypeError(`密钥字段 ${key} 不得在 schema 写默认值（密钥值只存 GitHub Secrets / 本机 .local/env.local / 平台后台）`);
    }
    fields[key] = Object.freeze({ ...spec, ...(spec.enum ? { enum: Object.freeze([...spec.enum]) } : {}) });
  }

  const profiles = {};
  for (const [envName, profile] of Object.entries(def.profiles || {})) {
    if (!environments.includes(envName)) throw new TypeError(`profile 环境未登记：${envName}`);
    if (!profile || typeof profile !== 'object') throw new TypeError(`profile ${envName} 必须是对象`);
    for (const [key, val] of Object.entries(profile)) {
      if (!Object.prototype.hasOwnProperty.call(fields, key)) throw new TypeError(`profile ${envName} 出现未声明字段：${key}`);
      if (fields[key].secret && val !== undefined && val !== '') {
        throw new TypeError(`profile ${envName} 不得包含密钥字段 ${key} 的值（密钥值只存三处，不进仓库）`);
      }
    }
    profiles[envName] = Object.freeze({ ...profile });
  }

  return Object.freeze({
    kind: 'kaiwu-config-schema',
    name: def.name || '配置',
    envVar,
    environments,
    defaultEnv,
    fields: Object.freeze(fields),
    profiles: Object.freeze(profiles),
  });
}

function coerce(fieldKey, spec, raw) {
  if (raw === undefined || raw === null) return undefined;
  switch (spec.type) {
    case 'string': {
      if (typeof raw !== 'string') throw new Error('应为字符串');
      let s = raw;
      if (spec.trim !== false) s = s.trim();
      if (spec.lowercase) s = s.toLowerCase();
      return s;
    }
    case 'number':
    case 'integer': {
      let n;
      if (typeof raw === 'number') n = raw;
      else if (typeof raw === 'string' && raw.trim() !== '') n = Number(raw.trim());
      else throw new Error('应为数字字符串');
      if (!Number.isFinite(n)) throw new Error('不是有限数字');
      if (spec.type === 'integer' && !Number.isInteger(n)) throw new Error('应为整数');
      return n;
    }
    case 'boolean': {
      if (typeof raw === 'boolean') return raw;
      if (typeof raw === 'string') {
        const s = raw.trim().toLowerCase();
        if (['true', '1', 'yes', 'on'].includes(s)) return true;
        if (['false', '0', 'no', 'off'].includes(s)) return false;
      }
      throw new Error('应为布尔值（true/false/1/0/yes/no/on/off）');
    }
    case 'json': {
      if (typeof raw !== 'string') return raw;
      try {
        return JSON.parse(raw);
      } catch {
        throw new Error('不是合法 JSON');
      }
    }
    case 'list': {
      if (Array.isArray(raw)) return raw;
      if (typeof raw === 'string') return raw.split(',').map((s) => s.trim()).filter(Boolean);
      throw new Error('应为逗号分隔列表或数组');
    }
    default:
      return raw;
  }
}

function toValidationSchema(spec) {
  if (spec.type === 'json') {
    return { type: 'any', ...(spec.required ? { required: true } : {}) };
  }
  if (spec.type === 'list') {
    const { type: _t, ...rest } = spec;
    if (spec.itemSchema) return { ...rest, type: 'array', items: spec.itemSchema };
    return { ...rest, type: 'any' };
  }
  return { ...spec, ...(spec.required ? { required: true } : {}) };
}

function deepFreeze(obj) {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const v of Object.values(obj)) deepFreeze(v);
  }
  return obj;
}

function clone(v) {
  if (Array.isArray(v)) return v.map(clone);
  if (v && typeof v === 'object' && !(v instanceof RegExp)) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)]));
  }
  return v;
}

/**
 * 纯函数解析配置。不读文件、不读 process.env（由调用方传入）。
 * @param {ReturnType<typeof defineConfig>} schema
 * @param {{env?: Record<string, string|undefined>, envText?: string, envName?: string, allowLocalInProduction?: boolean}} [opts]
 * @returns {{values: Record<string, unknown>, env: string, sources: Record<string, string>}}
 */
export function resolveConfig(schema, opts = {}) {
  const env = opts.env || {};
  const envFileValues = opts.envText ? parseEnvFile(opts.envText) : {};
  const envName = String(opts.envName || env[schema.envVar] || schema.defaultEnv);
  if (!schema.environments.includes(envName)) {
    throw new ConfigError([{ path: schema.envVar, message: `未知环境（允许：${schema.environments.join('/')}）` }], schema.name);
  }
  const profile = schema.profiles[envName] || {};
  const useLocalFile = envName !== 'production' || opts.allowLocalInProduction === true;

  const issues = [];
  const coerced = {};
  const sources = {};

  for (const [key, spec] of Object.entries(schema.fields)) {
    let raw;
    let source = 'default';
    if (spec.env && Object.prototype.hasOwnProperty.call(env, spec.env) && env[spec.env] !== undefined && env[spec.env] !== '') {
      raw = env[spec.env];
      source = 'env';
    } else if (useLocalFile && spec.env && Object.prototype.hasOwnProperty.call(envFileValues, spec.env) && envFileValues[spec.env] !== '') {
      raw = envFileValues[spec.env];
      source = 'local-env-file';
    } else if (Object.prototype.hasOwnProperty.call(profile, key)) {
      raw = profile[key];
      source = `profile:${envName}`;
    } else if (Object.prototype.hasOwnProperty.call(spec, 'default')) {
      raw = spec.default;
      source = 'default';
    }

    if (raw === undefined) {
      if (spec.required) {
        issues.push({ path: key, message: `缺少必填配置${spec.env ? `（环境变量 ${spec.env}）` : ''}` });
      }
      continue;
    }
    try {
      coerced[key] = coerce(key, spec, raw);
      sources[key] = source;
    } catch (err) {
      issues.push({ path: key, message: `${spec.env ? `环境变量 ${spec.env} ` : ''}${err.message}` });
    }
  }

  if (issues.length) throw new ConfigError(issues, schema.name);

  const validationSchema = {
    type: 'object',
    fields: Object.fromEntries(Object.entries(schema.fields).map(([k, s]) => [k, toValidationSchema(s)])),
    additionalProperties: false,
  };
  const result = validate(coerced, validationSchema);
  if (!result.ok) throw new ConfigError(result.errors, schema.name);

  const values = deepFreeze(result.value);
  return { values, env: envName, sources: Object.freeze(sources) };
}

/**
 * IO 包装：读进程环境与（非生产）本机 .local/env.local，再走纯函数解析。
 * @param {ReturnType<typeof defineConfig>} schema
 * @param {{env?: Record<string, string|undefined>, envFilePath?: string, envName?: string, allowLocalInProduction?: boolean}} [opts]
 */
export function loadConfigFromEnvironment(schema, opts = {}) {
  const env = opts.env || process.env;
  const envName = String(opts.envName || env[schema.envVar] || schema.defaultEnv);
  if (!schema.environments.includes(envName)) {
    throw new ConfigError([{ path: schema.envVar, message: `未知环境（允许：${schema.environments.join('/')}）` }], schema.name);
  }
  let envText = '';
  const useLocalFile = envName !== 'production' || opts.allowLocalInProduction === true;
  if (useLocalFile && opts.envFilePath) {
    try {
      envText = fs.readFileSync(opts.envFilePath, 'utf8');
    } catch {
      envText = '';
    }
  }
  return resolveConfig(schema, { env, envText, envName, allowLocalInProduction: opts.allowLocalInProduction });
}

/** 可安全展示的配置快照：secret 字段一律 [REDACTED]（用于验收台/健康检查） */
export function describeConfig(schema, resolved) {
  const values = {};
  for (const [key, spec] of Object.entries(schema.fields)) {
    if (!(key in resolved.values)) continue;
    values[key] = spec.secret ? '[REDACTED]' : resolved.values[key];
  }
  return Object.freeze({
    name: schema.name,
    env: resolved.env,
    values: Object.freeze(values),
    sources: Object.freeze({ ...resolved.sources }),
  });
}