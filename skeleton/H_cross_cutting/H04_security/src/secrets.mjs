/**
 * H04 安全 · 密钥位清单与脱敏（零依赖）。
 * 口径（唯一事实源见 J_governance/J02_docs/密钥与运行态.md）：
 *   密钥值只存三处：GitHub 仓库 Secrets、本机 .local/env.local、发布平台后台。
 *   仓库只存密钥位清单（contracts/密钥位清单.json）：名字 / 去向 / 用途，永不写值。
 *   CI 里 GitHub Secrets 以同名环境变量注入（ci_env）；本机从 .local/env.local 读取（local_key）。
 */
import fs from 'node:fs';

const MANIFEST_URL = new URL('../contracts/密钥位清单.json', import.meta.url);

/** 加载密钥位清单（只含名字/去向/用途，不含值） */
export function loadSecretSlots() {
  const raw = JSON.parse(fs.readFileSync(MANIFEST_URL, 'utf8'));
  return Object.freeze({
    schema: raw.schema,
    storagePlaces: Object.freeze(raw.storagePlaces.map((p) => Object.freeze({ ...p }))),
    slots: Object.freeze(raw.slots.map((s) => Object.freeze({ ...s, where: Object.freeze([...s.where]) }))),
  });
}

export class SecretMissingError extends Error {
  constructor(name) {
    super(`密钥位未配置：${name}（只存三处：GitHub Secrets / 本机 .local/env.local / 平台后台）`);
    this.name = 'SecretMissingError';
    this.slotName = name;
  }
}

/**
 * 解析 .local/env.local 文本（dotenv 语义子集）：KEY=值、export KEY=值、引号、注释、空行。
 * 纯函数：不读文件、不展开变量、不打印值。
 * @param {string} text
 * @returns {Record<string, string>}
 */
export function parseEnvFile(text) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else {
      const hash = val.indexOf(' #');
      if (hash >= 0) val = val.slice(0, hash).trim();
    }
    out[key] = val;
  }
  return out;
}

/** 读取本机 .local/env.local（不存在返回 null）；只返回解析结果，不写日志 */
export function readLocalEnvFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return null;
    return { values: parseEnvFile(fs.readFileSync(filePath, 'utf8')), mtime: stat.mtimeMs };
  } catch {
    return null;
  }
}

/**
 * 只报状态，不返回值：供验收台/健康检查说「已配/未配」。
 * @param {ReturnType<typeof loadSecretSlots>['slots'][number]} slot
 * @param {{env?: Record<string, string|undefined>, envText?: string, platformConfigured?: boolean}} ctx
 */
export function secretStatus(slot, ctx = {}) {
  const env = ctx.env || {};
  const localVals = ctx.envText ? parseEnvFile(ctx.envText) : {};
  const ci = !!(slot.ci_env && env[slot.ci_env]);
  const local = !!(slot.local_key && localVals[slot.local_key]);
  const platform = slot.where.includes('platform-console') && ctx.platformConfigured === true;
  return {
    name: slot.name,
    where: [...slot.where],
    purpose: slot.purpose,
    ci,
    local,
    platform,
    configured: ci || local || platform,
  };
}

/**
 * 取密钥值（仅装配根调用；调用方不得写入日志/响应/异常消息）。
 * 只从 CI 注入的环境变量或 .local/env.local 读取；平台后台密钥不经代码读取。
 * @param {ReturnType<typeof loadSecretSlots>['slots'][number]} slot
 * @param {{env?: Record<string, string|undefined>, envText?: string}} ctx
 */
export function readSecretValue(slot, ctx = {}) {
  const env = ctx.env || {};
  if (slot.ci_env && env[slot.ci_env]) return env[slot.ci_env];
  if (slot.local_key && ctx.envText) {
    const vals = parseEnvFile(ctx.envText);
    if (vals[slot.local_key]) return vals[slot.local_key];
  }
  throw new SecretMissingError(slot.name);
}

/** 读取全部已配槽位（只返回已配的，缺必填槽位时抛第一个缺失名，不返回值） */
export function assertRequiredSecrets(manifest, ctx = {}) {
  const statuses = manifest.slots.map((s) => secretStatus(s, ctx));
  const missing = statuses.filter((s, i) => manifest.slots[i].required && !s.configured);
  if (missing.length) throw new SecretMissingError(missing.map((m) => m.name).join('、'));
  return statuses;
}

const SENSITIVE_KEY = /(pass(word|wd)?|pwd|secret|token|cookie|authorization|api[-_]?key|credential|private[-_]?key|session[-_]?id)/i;

/**
 * 递归脱敏对象：敏感键名整体替换，其余字符串里出现已知密钥值也会被抹掉。
 * 用于日志/审计/错误上报；默认开启，不提供"原样输出"快捷方式。
 * @param {unknown} value
 * @param {{secrets?: Iterable<string>, maxDepth?: number}} [opts]
 */
export function redactObject(value, opts = {}) {
  const secrets = [...(opts.secrets || [])].filter((s) => typeof s === 'string' && s.length >= 4);
  const maxDepth = opts.maxDepth ?? 8;
  // 只记录当前递归路径上的祖先：共享引用（非循环）正常展开两次，真循环才是 [Circular]
  const ancestors = new Set();

  const scrubString = (s) => {
    let out = s;
    for (const secret of secrets) out = out.split(secret).join('[REDACTED]');
    return out;
  };

  const walk = (v, depth) => {
    if (v === null || v === undefined) return v;
    if (typeof v === 'string') return scrubString(v);
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') return v;
    if (typeof v === 'function' || typeof v === 'symbol') return '[Unserializable]';
    if (depth >= maxDepth) return '[MaxDepth]';
    if (v instanceof Error) {
      return { name: v.name, message: scrubString(v.message) };
    }
    if (typeof v === 'object') {
      if (ancestors.has(v)) return '[Circular]';
      ancestors.add(v);
      try {
        if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
        const out = {};
        for (const [k, x] of Object.entries(v)) {
          out[k] = SENSITIVE_KEY.test(k) ? '[REDACTED]' : walk(x, depth + 1);
        }
        return out;
      } finally {
        ancestors.delete(v);
      }
    }
    return '[Unserializable]';
  };

  return walk(value, 0);
}

const TEXT_SECRET_PATTERNS = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [REDACTED]'],
  [/\b(cookie|set-cookie|authorization)\s*:\s*[^\r\n]+/gi, '$1: [REDACTED]'],
  [
    /\b([A-Za-z0-9_.-]*(?:password|passwd|pwd|secret|token|cookie|authorization|api[-_]?key|credential|private[-_]?key|session[-_]?id))\s*[=:]\s*[^\s;,&"']+/gi,
    '$1=[REDACTED]',
  ],
];

/** 文本脱敏：已知密钥值 + 常见凭据形状（Authorization/Cookie/query 参数） */
export function redactText(text, secrets = []) {
  let out = String(text ?? '');
  for (const s of secrets) if (typeof s === 'string' && s.length >= 4) out = out.split(s).join('[REDACTED]');
  for (const [re, rep] of TEXT_SECRET_PATTERNS) out = out.replace(re, rep);
  return out;
}
