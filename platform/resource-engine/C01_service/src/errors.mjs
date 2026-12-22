/**
 * C01 应用服务层 · 编排错误（非业务规则；业务规则错误在 D06/D_domain）。
 */

/** 目标聚合不存在（HTTP 404 语义）。 */
export class NotFoundError extends Error {
  constructor(resource, id) {
    super(`${resource}不存在：${id}`);
    this.name = 'NotFoundError';
    this.status = 404;
    this.code = 'NOT_FOUND';
    this.resource = resource;
    this.id = id;
  }
}

export function isNotFound(error) {
  return error instanceof NotFoundError;
}

/** 未解析出操作者（HTTP 401）。 */
export class UnauthorizedError extends Error {
  constructor(message = '未登录或会话已失效') {
    super(message);
    this.name = 'UnauthorizedError';
    this.status = 401;
    this.code = 'UNAUTHORIZED';
  }
}

/** 权限不足或记录超出数据范围（HTTP 403）。 */
export class ForbiddenError extends Error {
  constructor(message = '没有操作权限') {
    super(message);
    this.name = 'ForbiddenError';
    this.status = 403;
    this.code = 'FORBIDDEN';
  }
}

/** 字段校验失败（HTTP 400，附字段级文案）。 */
export class ValidationError extends Error {
  constructor(message, fields = undefined) {
    super(message);
    this.name = 'ValidationError';
    this.status = 400;
    this.code = 'VALIDATION_FAILED';
    if (fields && typeof fields === 'object') this.fields = fields;
  }
}

/** 业务守卫违规（HTTP 422，规则来自 D01 纯函数）。 */
export class RuleViolationError extends Error {
  constructor(message, guard = undefined) {
    super(message);
    this.name = 'RuleViolationError';
    this.status = 422;
    this.code = 'RULE_VIOLATION';
    if (guard) this.guard = guard;
  }
}
