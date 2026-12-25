// C05 应用宿主 · 项目数据后端选择（由 server.mjs 拆分）
// 按 shell.config.mjs 的 backends.data 选择 E04 适配器（同形状同步接口）；只做选择，不写业务规则。
import { createJsonFileStore, createSqliteFileStore } from '#e04';

export function createProjectStore(backend, options) {
  const kind = backend ?? 'file';
  if (kind === 'file') return createJsonFileStore(options);
  if (kind === 'sqlite') return createSqliteFileStore(options);
  throw new Error(`不支持的数据后端：${String(kind)}（可选 file / sqlite）`);
}
