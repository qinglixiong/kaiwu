// 意图分发器：行为层唯一的出口。
// 只做三件事：查契约、校验载荷、交给订阅者；不碰 DOM、不碰状态存储、不碰业务规则。

export function validatePayload(def, payload = {}) {
  const errors = [];
  const spec = def.payload || {};
  for (const [name, field] of Object.entries(spec)) {
    const value = payload[name];
    if (value === undefined || value === null) {
      if (field.required) errors.push(`缺必填字段 ${name}`);
      continue;
    }
    switch (field.type) {
      case 'string':
        if (typeof value !== 'string') errors.push(`${name} 应为字符串`);
        break;
      case 'number':
        if (typeof value !== 'number' || Number.isNaN(value)) errors.push(`${name} 应为数字`);
        break;
      case 'boolean':
        if (typeof value !== 'boolean') errors.push(`${name} 应为布尔`);
        break;
      case 'enum':
        if (!field.values.includes(value)) errors.push(`${name} 取值不在枚举内（${value}）`);
        break;
      default:
        errors.push(`${name} 类型未登记（${field.type}）`);
    }
  }
  for (const name of Object.keys(payload)) {
    if (!spec[name]) errors.push(`契约未声明字段 ${name}`);
  }
  return errors;
}

export function createDispatcher(contracts, sink, { onError = null } = {}) {
  const index = new Map(contracts.intents.map((it) => [it.id, it]));
  const log = [];

  function fail(message) {
    if (onError) {
      onError(message);
      return null;
    }
    throw new Error(message);
  }

  function dispatch(id, payload = {}) {
    const def = index.get(id);
    if (!def) return fail(`未登记意图：${id}`);
    const errors = validatePayload(def, payload);
    if (errors.length) return fail(`意图 ${id} 载荷不合法：${errors.join('；')}`);
    const record = { id, payload: { ...payload }, feedback: def.feedback, owner: def.owner };
    log.push(record);
    if (sink) sink(record);
    return record;
  }

  return {
    dispatch,
    emits: () => log.map((r) => r.id),
    last: () => log[log.length - 1] || null,
    reset: () => log.splice(0, log.length),
  };
}
