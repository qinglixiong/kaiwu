/**
 * D01 领域服务层 · AI 操作审计与补偿纯规则（S31）。
 * 差异预览、输入指纹、可撤销/补偿决策；不碰 IO、不调用模型。
 */
function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}

/** 稳定文本指纹（FNV-1a 双 32 位，仅用于幂等/匹配，不作安全签名）。 */
export function fingerprintOf(value) {
  const text = typeof value === 'string' ? value : canonical(value);
  let h1 = 0x811c9dc5; let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ text.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return `f-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/** 计算更新/删除前后的字段级差异；只展示调用者有权看到的字段。 */
export function diffFields(before, after, { fields = null } = {}) {
  const b = before && typeof before === 'object' ? before : {};
  const a = after && typeof after === 'object' ? after : {};
  const names = fields ?? [...new Set([...Object.keys(b), ...Object.keys(a)])];
  const changes = [];
  for (const name of names) {
    if (canonical(b[name]) !== canonical(a[name])) changes.push({ field: name, before: b[name] ?? null, after: a[name] ?? null });
  }
  return changes;
}

/** 根据工具/用例是否提供回滚或逆动作，决定立即回滚、排队补偿或不可撤销。 */
export function planRollback({ tool, undoProvided = false, inverseAction = null, resource, recordId, result = null } = {}) {
  if (!tool) throw new TypeError('planRollback 需要 tool');
  if (undoProvided) return { mode: 'undo', tool, resource, recordId, result };
  if (inverseAction) return { mode: 'inverse', tool, inverseAction, resource, recordId, result };
  return {
    mode: 'compensation',
    tool,
    task: {
      kind: 'compensation', tool, resource: resource ?? null, recordId: recordId ?? null,
      reason: 'AI 写动作无同步回滚能力，需人工/后台补偿',
      resultSummary: result && typeof result === 'object' ? { status: result.status ?? null, code: result.code ?? null } : null,
    },
  };
}
