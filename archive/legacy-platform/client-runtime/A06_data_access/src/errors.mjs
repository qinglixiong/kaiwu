// A06 端侧数据访问层 · 错误类型（与 D08 data-source / B07 remote-wire 口径一致）

/** 比较写失败（409）：别人先改了，绝不静默覆盖 */
export class ConflictError extends Error {
  constructor(message = '记录已被他人修改（版本不匹配）') {
    super(message);
    this.name = 'ConflictError';
    this.status = 409;
  }
}

/** 查询参数/字段/游标不合法（400）：wire 错误体 `{ error }` 的文案来源 */
export class QueryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'QueryError';
    this.status = 400;
  }
}

/** 传输层失败（离线/断网/CORS 拦截/DNS 失败等）：fetch 拒绝被归一为此类型，cause 保留原始错误。 */
export class TransportError extends Error {
  constructor(message, { cause } = {}) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'TransportError';
    this.code = 'TRANSPORT_ERROR';
    if (cause !== undefined) this.cause = cause;
  }
}
