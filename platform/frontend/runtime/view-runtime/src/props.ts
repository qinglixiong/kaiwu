// 标准组件声明式入口的共用属性校验：未知属性直接拒绝、枚举越界抛 RangeError、布尔/函数类型显式校验，
// 防止页面私加暗参数绕过组件契约。属性白名单与资产清单登记一一对应。
export function assertProps(
  name: string,
  props: unknown,
  allowed: readonly string[],
  { allowDataAria = false }: { allowDataAria?: boolean } = {},
): void {
  if (props === null || typeof props !== 'object' || Array.isArray(props)) {
    throw new TypeError(`${name} 第一个参数必须是属性对象`);
  }
  for (const key of Object.keys(props)) {
    if (allowed.includes(key)) continue;
    if (allowDataAria && /^(data|aria)-[a-z][a-z0-9-]*$/.test(key)) continue;
    throw new TypeError(`${name} 未登记属性：${key}`);
  }
}

/** 提取 data-* / aria-* 透传属性（与 Button 同一约定；组件自身已声明的属性优先）。 */
export function pickDataAriaProps(props: unknown, allowed: readonly string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const source: Record<string, unknown> = props && typeof props === 'object' ? (props as Record<string, unknown>) : {};
  for (const [key, value] of Object.entries(source)) {
    if (allowed.includes(key)) continue;
    if (/^(data|aria)-[a-z][a-z0-9-]*$/.test(key) && value !== undefined) out[key] = value;
  }
  return out;
}

export function pickEnum<T extends string>(
  name: string,
  prop: string,
  value: unknown,
  list: readonly T[],
  fallback: T,
): T {
  const v: unknown = value === undefined ? fallback : value;
  const allowed: readonly string[] = list;
  if (typeof v !== 'string' || !allowed.includes(v)) {
    throw new RangeError(`${name} 属性 ${prop} 不在标准取值内：${String(v)}（允许：${list.join(' / ')}）`);
  }
  return v as T;
}

export function pickBool(name: string, prop: string, value: unknown): boolean {
  if (value !== undefined && typeof value !== 'boolean') {
    throw new TypeError(`${name} 属性 ${prop} 必须是布尔值`);
  }
  return Boolean(value);
}

export function pickFn<T>(name: string, prop: string, value: unknown): T | undefined {
  if (value !== undefined && typeof value !== 'function') {
    throw new TypeError(`${name} 属性 ${prop} 必须是函数`);
  }
  return value as T | undefined;
}
