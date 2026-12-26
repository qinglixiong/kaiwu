// DTCG 三层令牌解析器（零依赖纯函数），竖切自 design-system/A10_design_system/tokens/*
export interface DTCGToken { $value?: string; $type?: string; $description?: string; [key: string]: unknown; }
export type DTCGNode = DTCGToken | { [key: string]: DTCGNode };
export type TokenMap = Record<string, string>;

export function flattenDTCG(node: DTCGNode, prefix = ''): TokenMap {
  const out: TokenMap = {};
  for (const [key, value] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    const path = prefix ? prefix + '.' + key : key;
    if (value && typeof value === 'object' && '$value' in value) {
      out[path] = String((value as DTCGToken).$value);
    } else if (value && typeof value === 'object') {
      Object.assign(out, flattenDTCG(value as DTCGNode, path));
    }
  }
  return out;
}

/** 解析 DTCG {path} 引用；返回 resolved 与 unresolved（不静默写 undefined） */
export function resolveReferences(flat: TokenMap): { resolved: TokenMap; unresolved: string[] } {
  const resolved: TokenMap = {};
  const unresolved: string[] = [];
  for (const [key, raw] of Object.entries(flat)) {
    const ref = /^\{([^}]+)\}$/.exec(raw.trim());
    if (!ref) { resolved[key] = raw; continue; }
    const target = ref[1];
    if (!target) { unresolved.push(key); continue; }
    if (target in resolved) resolved[key] = resolved[target]!;
    else if (target in flat) {
      const resolvedTarget = resolveReferences({ [target]: flat[target]! }).resolved[target];
      if (resolvedTarget === undefined) unresolved.push(key + ' -> ' + target);
      else resolved[key] = resolvedTarget;
    }
    else { unresolved.push(key + ' -> ' + target); }
  }
  return { resolved, unresolved };
}

export function toCssVariables(tokens: TokenMap, prefix = '--'): string {
  return Object.entries(tokens).map(([k, v]) => '  ' + prefix + k.replace(/\./g, '-') + ': ' + v + ';').join('\n');
}
