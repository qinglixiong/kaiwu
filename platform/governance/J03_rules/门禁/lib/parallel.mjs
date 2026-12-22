// 并行施工公共工具（R-GOV-22~25）：claim / 锁 / 片段 schema 与路径 glob 匹配
// 单一事实源：并行 claim 目录 `.local/parallel/claims/`、锁目录 `.local/parallel/locks/`、
// 运行片段 `.local/parallel/runs/<batch-id>/agents/<agent-id>/fragment.json`（均在 .local/，不入库）。
import fs from 'node:fs';

export const CLAIM_SCHEMA = 'parallel-claim/1';
export const LOCK_SCHEMA = 'parallel-lock/1';
export const FRAGMENT_SCHEMA = 'parallel-fragment/1';

export const CLAIM_REQUIRED = ['claim_id', 'agent_id', 'branch', 'worktree', 'base_sha', 'allowed_paths'];
export const LOCK_REQUIRED = ['schema', 'lock_id', 'owner', 'branch', 'worktree', 'paths', 'acquired_at', 'heartbeat_at', 'expires_at'];
export const FRAGMENT_REQUIRED = ['schema', 'agent_id', 'claim_id', 'status', 'summary', 'files'];

export function globToRegExp(glob) {
  let s = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        s += '.*';
        i++;
        if (glob[i + 1] === '/') i++;
      } else s += '[^/]*';
    } else if (c === '?') s += '[^/]';
    else if ('\\^$.|+()[]{}'.includes(c)) s += '\\' + c;
    else s += c;
  }
  return new RegExp('^' + s + '$');
}

export function normRel(p) {
  return String(p).replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

/** 支持 `dir/**`、`**`、普通前缀路径（视为目录全树）与单文件通配。 */
export function pathMatches(rel, pattern) {
  const norm = normRel(rel);
  const pat = normRel(pattern);
  if (pat === '**' || pat === '*') return true;
  if (pat.endsWith('/**')) {
    const base = pat.slice(0, -3);
    if (!base.includes('*') && !base.includes('?')) return norm === base || norm.startsWith(base + '/');
    return globToRegExp(pat).test(norm);
  }
  if (!pat.includes('*') && !pat.includes('?')) {
    return norm === pat || norm.startsWith(pat + '/');
  }
  return globToRegExp(pat).test(norm);
}

export function matchesAny(rel, patterns) {
  return (patterns || []).some((p) => pathMatches(rel, p));
}

/** 两个路径模式是否有交叠（用于 claim 间重叠提醒）。保守判定：前缀包含或通配正则双向试探代表样例。 */
export function patternsOverlap(a, b) {
  const pa = normRel(a);
  const pb = normRel(b);
  if (pa === pb || pa === '**' || pb === '**') return true;
  const strip = (s) => s.replace(/\/\*\*$/, '').replace(/\*+$/, '');
  const ba = strip(pa);
  const bb = strip(pb);
  if (!ba || !bb) return true;
  if (ba === bb || ba.startsWith(bb + '/') || bb.startsWith(ba + '/')) return true;
  // 通配模式：把 a 的正则拿去匹配 b 去掉通配后的路径前缀
  if (/[*?]/.test(pa)) {
    try { if (globToRegExp(pa).test(bb) || globToRegExp(pa).test(bb + '/x')) return true; } catch { /* ignore */ }
  }
  if (/[*?]/.test(pb)) {
    try { if (globToRegExp(pb).test(ba) || globToRegExp(pb).test(ba + '/x')) return true; } catch { /* ignore */ }
  }
  return false;
}

export function validateClaim(obj, file = '') {
  const errs = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [`${file}: claim 不是对象`];
  for (const k of CLAIM_REQUIRED) {
    if (obj[k] === undefined || obj[k] === null || obj[k] === '') errs.push(`${file}: 缺字段 ${k}`);
  }
  if (obj.allowed_paths && (!Array.isArray(obj.allowed_paths) || !obj.allowed_paths.length || obj.allowed_paths.some((p) => typeof p !== 'string' || !p))) {
    errs.push(`${file}: allowed_paths 必须是非空字符串数组`);
  }
  if (obj.base_sha && !/^[0-9a-f]{7,40}$/.test(String(obj.base_sha))) errs.push(`${file}: base_sha 必须是 7-40 位十六进制`);
  return errs;
}

export function validateLock(obj, nowMs = Date.now(), file = '') {
  const errs = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [`${file}: lock 不是对象`];
  if (obj.schema !== LOCK_SCHEMA) errs.push(`${file}: schema 必须是 ${LOCK_SCHEMA}`);
  for (const k of LOCK_REQUIRED) {
    if (k === 'schema') continue;
    if (obj[k] === undefined || obj[k] === null || obj[k] === '') errs.push(`${file}: 缺字段 ${k}`);
  }
  if (obj.owner && typeof obj.owner !== 'object') errs.push(`${file}: owner 必须是对象`);
  if (obj.paths && !Array.isArray(obj.paths)) errs.push(`${file}: paths 必须是数组`);
  const exp = Date.parse(obj.expires_at);
  const hb = Date.parse(obj.heartbeat_at);
  if (Number.isNaN(exp) || Number.isNaN(hb)) errs.push(`${file}: heartbeat_at/expires_at 必须是 ISO 时间`);
  else if (exp <= hb) errs.push(`${file}: expires_at 必须晚于 heartbeat_at`);
  else if (exp <= nowMs) errs.push(`${file}: LOCK_EXPIRED（租约已过期，须回收或续约）`);
  return errs;
}

export function validateFragment(obj, file = '') {
  const errs = [];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [`${file}: fragment 不是对象`];
  if (obj.schema !== FRAGMENT_SCHEMA) errs.push(`${file}: schema 必须是 ${FRAGMENT_SCHEMA}`);
  for (const k of FRAGMENT_REQUIRED) {
    if (k === 'schema') continue;
    if (obj[k] === undefined || obj[k] === null || obj[k] === '') errs.push(`${file}: 缺字段 ${k}`);
  }
  if (obj.status && !['done', 'failed', 'running'].includes(obj.status)) errs.push(`${file}: status 只能是 done|failed|running`);
  if (obj.summary !== undefined && typeof obj.summary !== 'string') errs.push(`${file}: summary 必须是字符串`);
  if (obj.files !== undefined && (!Array.isArray(obj.files) || obj.files.some((f) => typeof f !== 'string'))) errs.push(`${file}: files 必须是字符串数组`);
  if (obj.checks !== undefined && !Array.isArray(obj.checks)) errs.push(`${file}: checks 必须是数组`);
  return errs;
}

export function listJsonFiles(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [];
  return fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort().map((n) => `${dir}/${n}`);
}

export function readJsonSafe(file) {
  try { return { ok: true, value: JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { return { ok: false, error: e.message }; }
}