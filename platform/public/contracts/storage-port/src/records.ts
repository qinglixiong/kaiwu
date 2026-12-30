/**
 * 各存储适配器共享的纯记录规则（零 Node / 宿主依赖，Node 与浏览器均可直接加载）。
 * 依赖方向为适配器 → 契约 port：适配器之间不横向 import，删掉任一适配器不影响本模块与其他适配器。
 */
const SAFE_COLLECTION_NAME = /^[a-z0-9][a-z0-9_-]*$/;

/** 集合名只允许小写字母、数字、下划线、连字符（须以小写字母或数字开头），保证文件名与存储 key 安全。 */
export function assertCollection(collection: string): void {
  if (typeof collection !== 'string' || !SAFE_COLLECTION_NAME.test(collection)) {
    throw new Error('非法集合名：' + String(collection) + '（只允许小写字母、数字、下划线、连字符）');
  }
}

/** 记录缺省主键：Node 与浏览器通用的 Web Crypto UUID v4，不依赖 node:crypto。 */
export function createRecordId(): string {
  return globalThis.crypto.randomUUID();
}
