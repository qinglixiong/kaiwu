/**
 * 微型 JSON Schema 校验器（零依赖，够用即可）
 * 支持：type / const / enum / required / properties / additionalProperties / items /
 *       minItems / minLength / minProperties / pattern / $ref(#/$defs/x)
 * 目的：让契约本身可机器校验，又不给仓库引入 npm 依赖（门禁要能离线、可复现地跑）。
 */
const typeOf = (v) => {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
};

export function validate(data, schema, root = schema, at = '$') {
  const errs = [];
  if (!schema || typeof schema !== 'object') return errs;

  if (schema.$ref) {
    const path = schema.$ref.replace(/^#\//, '').split('/');
    let s = root;
    for (const k of path) s = s && s[k];
    if (!s) return [`${at}: 引用的 schema 不存在（${schema.$ref}）`];
    return validate(data, s, root, at);
  }

  if (schema.const !== undefined && data !== schema.const) errs.push(`${at}: 必须是 ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(data)) errs.push(`${at}: 不在允许取值内（${schema.enum.join(' / ')}）`);

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.includes(typeOf(data))) errs.push(`${at}: 类型应为 ${types.join('|')}，实际 ${typeOf(data)}`);
  }

  if (typeOf(data) === 'string') {
    if (schema.minLength && data.length < schema.minLength) errs.push(`${at}: 长度不足 ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern).test(data)) errs.push(`${at}: 不匹配 ${schema.pattern}`);
  }

  if (typeOf(data) === 'array') {
    if (schema.minItems && data.length < schema.minItems) errs.push(`${at}: 至少 ${schema.minItems} 项`);
    if (schema.items) data.forEach((v, i) => errs.push(...validate(v, schema.items, root, `${at}[${i}]`)));
  }

  if (typeOf(data) === 'object') {
    const keys = Object.keys(data);
    if (schema.minProperties && keys.length < schema.minProperties) errs.push(`${at}: 至少 ${schema.minProperties} 个键`);
    for (const k of schema.required || []) if (!(k in data)) errs.push(`${at}: 缺少必填键 ${k}`);
    for (const k of keys) {
      const sub = (schema.properties || {})[k];
      if (sub) errs.push(...validate(data[k], sub, root, `${at}.${k}`));
      else if (schema.additionalProperties === false) errs.push(`${at}: 不允许的键 ${k}`);
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        errs.push(...validate(data[k], schema.additionalProperties, root, `${at}.${k}`));
      }
    }
  }
  return errs;
}
