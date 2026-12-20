/**
 * C01 应用服务层 · 编排错误（非业务规则；业务规则错误在 D06/D_domain）。
 */

/** 目标聚合不存在（HTTP 404 语义）。 */
export class NotFoundError extends Error {
  constructor(resource, id) {
    super(`${resource}不存在：${id}`);
    this.name = 'NotFoundError';
    this.status = 404;
    this.resource = resource;
    this.id = id;
  }
}

export function isNotFound(error) {
  return error instanceof NotFoundError;
}