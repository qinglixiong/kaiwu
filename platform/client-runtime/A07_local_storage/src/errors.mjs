// A07 端侧存储层 · 错误类型（与 D08 data-source 契约口径一致）
// 口径同 A06：比较写失败 409；查询参数/字段/游标不合法 400。

/** 比较写失败（409）：别人先改了，绝不静默覆盖 */
export class ConflictError extends Error {
  constructor(message = '记录已被他人修改（版本不匹配）') {
    super(message);
    this.name = 'ConflictError';
    this.status = 409;
  }
}

/** 查询参数/字段/游标不合法（400） */
export class QueryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'QueryError';
    this.status = 400;
  }
}
