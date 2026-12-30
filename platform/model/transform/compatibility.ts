/**
 * 轻量 Schema 兼容性分级（纯函数、零 node:*）：
 * 只判断可直接判定的结构差异，不试图求解完整 JSON Schema 证明器；
 * 遇到 `oneOf`/`anyOf`/`allOf`/`if`/`not`/`$ref` 交叉等复杂组合一律诚实返回 `unknown`。
 *
 * 汇总优先级：`unknown` > `breaking` > `potentially-breaking` > `compatible`
 * （存在未判明的复杂结构时，不用局部差异冒充确定结论）。
 */
export type CompatibilityLevel = 'compatible' | 'potentially-breaking' | 'breaking' | 'unknown';

export interface SchemaCompatibilityAssessment {
  readonly level: CompatibilityLevel;
  readonly reasons: readonly string[];
}

const COMPLEX_KEYS = ['oneOf', 'anyOf', 'allOf', 'if', 'not'] as const;
const MAX_DEPTH = 24;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}

/** 比较 `previous` Schema 到 `next` Schema 的兼容性等级与理由。 */
export function assessSchemaCompatibility(previous: unknown, next: unknown): SchemaCompatibilityAssessment {
  const reasons: string[] = [];
  let sawBreaking = false;
  let sawPotential = false;
  let sawUnknown = false;

  const markUnknown = (reason: string): void => {
    sawUnknown = true;
    reasons.push(reason);
  };
  const markBreaking = (reason: string): void => {
    sawBreaking = true;
    reasons.push(reason);
  };
  const markPotential = (reason: string): void => {
    sawPotential = true;
    reasons.push(reason);
  };

  const walk = (prev: unknown, nextValue: unknown, path: string, depth: number): void => {
    if (depth > MAX_DEPTH) {
      markUnknown(`${path}: schema nesting exceeds depth ${MAX_DEPTH}; not evaluated`);
      return;
    }
    if (!isPlainRecord(prev) || !isPlainRecord(nextValue)) {
      markUnknown(`${path}: schema node is not an object`);
      return;
    }
    for (const key of COMPLEX_KEYS) {
      if (key in prev || key in nextValue) {
        markUnknown(`${path}: complex JSON Schema keyword "${key}" present; cannot statically decide compatibility`);
      }
    }
    if (sawUnknown && reasons.length > 20) return; // 避免巨型复杂 schema 刷爆理由列表

    const prevRef = prev.$ref;
    const nextRef = nextValue.$ref;
    if (typeof prevRef === 'string' || typeof nextRef === 'string') {
      if (prevRef !== nextRef) markPotential(`${path}: $ref changed (${String(prevRef)} -> ${String(nextRef)}); target reference impact needs resolution`);
      return;
    }

    const prevType = prev.type;
    const nextType = nextValue.type;
    if (prevType !== nextType) {
      if (prevType !== undefined && nextType !== undefined) markBreaking(`${path}: type changed from ${JSON.stringify(prevType)} to ${JSON.stringify(nextType)}`);
      else if (nextType !== undefined) markPotential(`${path}: previously unconstrained type now restricted to ${JSON.stringify(nextType)}`);
    }

    // enum：删除已有允许值是破坏性的；新增枚举值或新增枚举约束可能破坏穷举分支
    if (Array.isArray(prev.enum) || Array.isArray(nextValue.enum)) {
      const p = new Set(Array.isArray(prev.enum) ? prev.enum.map((v) => JSON.stringify(v)) : []);
      const n = new Set(Array.isArray(nextValue.enum) ? nextValue.enum.map((v) => JSON.stringify(v)) : []);
      for (const v of p) if (!n.has(v)) markBreaking(`${path}.enum: value ${v} removed`);
      for (const v of n) if (!p.has(v)) markPotential(`${path}.enum: value ${v} added`);
    }

    // 数值/字符串/数组约束收紧或放宽：收紧可能拒绝旧数据（potential-breaking）
    const numericConstraints: Array<[string, 'up' | 'down']> = [
      ['minLength', 'up'], ['maxLength', 'down'],
      ['minItems', 'up'], ['maxItems', 'down'],
      ['minimum', 'up'], ['maximum', 'down'],
    ];
    for (const [key, tightenDir] of numericConstraints) {
      const a = prev[key];
      const b = nextValue[key];
      if (typeof b !== 'number') continue;
      if (typeof a !== 'number') {
        markPotential(`${path}.${key}: newly constrained to ${b}`);
        continue;
      }
      if (a !== b && ((tightenDir === 'up' && b > a) || (tightenDir === 'down' && b < a))) {
        markPotential(`${path}.${key}: constraint tightened from ${a} to ${b}`);
      }
    }
    if (nextValue.pattern !== prev.pattern && typeof nextValue.pattern === 'string') {
      markPotential(`${path}.pattern: pattern ${prev.pattern === undefined ? 'added' : 'changed'}`);
    }

    const prevProps = isPlainRecord(prev.properties) ? prev.properties : {};
    const nextProps = isPlainRecord(nextValue.properties) ? nextValue.properties : {};
    if (Object.keys(prevProps).length > 0 || Object.keys(nextProps).length > 0) {
      const prevRequired = new Set(asStringArray(prev.required));
      const nextRequired = new Set(asStringArray(nextValue.required));
      for (const key of Object.keys(prevProps)) {
        if (!(key in nextProps)) markBreaking(`${path}.properties: property "${key}" was removed`);
      }
      for (const key of Object.keys(nextProps)) {
        const propPath = `${path}.${key}`;
        if (!(key in prevProps)) {
          if (nextRequired.has(key)) markPotential(`${propPath}: new required property added`);
          continue; // 新增可选属性是兼容扩展
        }
        if (!prevRequired.has(key) && nextRequired.has(key)) {
          markPotential(`${propPath}: previously optional property became required`);
        }
        walk(prevProps[key], nextProps[key], propPath, depth + 1);
      }
      if ((prev.additionalProperties === undefined || prev.additionalProperties === true) && nextValue.additionalProperties === false) {
        markPotential(`${path}: additionalProperties tightened from allowed to false`);
      }
    }

    if ('items' in prev || 'items' in nextValue) {
      walk(prev.items, nextValue.items, `${path}[]`, depth + 1);
    }
  };

  walk(previous, next, 'schema', 0);
  const level: CompatibilityLevel = sawUnknown
    ? 'unknown'
    : sawBreaking
      ? 'breaking'
      : sawPotential
        ? 'potentially-breaking'
        : 'compatible';
  return { level, reasons: reasons.length > 0 ? [...new Set(reasons)] : ['schema structure unchanged in checked constraints'] };
}
