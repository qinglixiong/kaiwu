/**
 * RFC 8785 (JCS) canonical JSON serialization for the value domain used by Kaiwu contracts.
 * Object keys are sorted by UTF-16 code units, strings use JSON escaping, numbers use the
 * ECMAScript shortest round-trip representation, arrays keep order and no insignificant
 * whitespace is emitted. Non-JSON values (undefined, NaN, Infinity, bigint, functions) are rejected.
 */
export function canonicalJson(value: unknown): string {
  return serialize(value, '$');
}

function serialize(value: unknown, path: string): string {
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(`canonicalJson: non-finite number at ${path}`);
    if (Object.is(value, -0)) return '0';
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return '[' + value.map((item, index) => serialize(item, `${path}[${index}]`)).join(',') + ']';
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return '{' + keys.map((key) => JSON.stringify(key) + ':' + serialize(record[key], `${path}.${key}`)).join(',') + '}';
  }
  throw new TypeError(`canonicalJson: unsupported value at ${path}`);
}