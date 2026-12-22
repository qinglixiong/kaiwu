/** H08 隐私：路径级脱敏/目的同意门/最小化/审计（GDPR/OWASP/NIST 800-122 语义）。 */
import { createHash } from 'node:crypto';

export function sha256Hex(v) {
  return createHash('sha256').update(String(v)).digest('hex');
}

/** 中段掩码：保留头 keepHead 尾 keepTail，其余 *；短串全掩。 */
export function maskMiddle(v, keepHead = 3, keepTail = 4) {
  const s = String(v);
  if (s.length <= keepHead + keepTail) return '*'.repeat(s.length);
  return s.slice(0, keepHead) + '*'.repeat(s.length - keepHead - keepTail) + s.slice(-keepTail);
}

function maskSmart(v) {
  const s = String(v);
  if (s.includes('@')) {
    const [name, domain] = s.split('@');
    return `${name.slice(0, 1)}***@${domain}`;
  }
  return maskMiddle(s);
}

function setPath(obj, segs, fn) {
  if (segs.length === 0) return;
  const [head, ...rest] = segs;
  if (head === '*') {
    if (Array.isArray(obj)) for (const item of obj) setPath(item, rest, fn);
    else if (obj && typeof obj === 'object') for (const k of Object.keys(obj)) setPath(obj[k], rest, fn);
    return;
  }
  if (obj == null || typeof obj !== 'object') return;
  if (rest.length === 0) {
    if (head in obj) fn(obj, head);
    return;
  }
  setPath(obj[head], rest, fn);
}

/** 路径级脱敏：rules=[{path:'a.b'|"list[*].x", strategy:'mask'|'hash'|'drop'|'tokenize'}]；返回深拷贝。 */
export function redact(value, rules = []) {
  const out = structuredClone(value);
  const tokens = new Map();
  for (const r of rules) {
    const segs = String(r.path).replace(/\[\*\]/g, '.*').split('.');
    setPath(out, segs, (obj, key) => {
      const v = obj[key];
      if (v == null) return;
      switch (r.strategy) {
        case 'drop': delete obj[key]; break;
        case 'hash': obj[key] = sha256Hex(v).slice(0, 16); break;
        case 'tokenize': {
          const k = String(v);
          if (!tokens.has(k)) tokens.set(k, `tok_${sha256Hex(k).slice(0, 12)}`);
          obj[key] = tokens.get(k);
          break;
        }
        default: obj[key] = maskSmart(v);
      }
    });
  }
  return out;
}

/** 目的限制同意门：未同意抛错点名；同意则记审计。 */
export function createConsentGate({ consents = {}, audit = [] } = {}) {
  return {
    allow(purpose, fields = []) {
      if (!consents[purpose]) throw new Error(`purpose denied: ${purpose}`);
      audit.push({ purpose, fields, at: Date.now() });
      return true;
    },
    get audit() { return audit; },
  };
}

/** 最小化投影：只保留 allowed 顶层字段。 */
export function minimize(obj, allowed = []) {
  const out = {};
  for (const k of allowed) if (obj && k in obj) out[k] = obj[k];
  return out;
}
