/**
 * 端侧日志视图（admin-scaffold）：分页规范化＋CSV 序列化。
 * 这两件是表现/导出职责，不属领域内核——统计/过滤/热力/泳道在 D01/log-stats.mjs。
 * 纯函数，零 IO；CSV 表头与转义逐字保持源规格。
 */

import type { LoginLog, OperLog } from './types.d.ts';

export interface PageQuery {
  pageNum?: unknown;
  pageSize?: unknown;
}

/* ── 分页 ── */
export function normalizePage(query?: PageQuery | null): { pageNum: number; pageSize: number; offset: number } {
  const pageNum = Math.max(1, Number(query?.pageNum) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query?.pageSize) || 10));
  return { pageNum, pageSize, offset: (pageNum - 1) * pageSize };
}
export function paginate<T>(rows: readonly T[], query?: PageQuery | null): { rows: T[]; total: number; pageNum: number; pageSize: number } {
  const { pageNum, pageSize, offset } = normalizePage(query);
  return { rows: rows.slice(offset, offset + pageSize), total: rows.length, pageNum, pageSize };
}

/* ── CSV 导出 ── */
const esc = (v: unknown): string => `"${String(v ?? '').replace(/"/g, '""')}"`;
export function operLogsCsv(logs: readonly OperLog[]): string {
  const head = ['ID', '模块', '操作', '请求方法', '请求地址', '操作人', '部门', 'IP', '地点', '耗时ms', '结果', '错误信息', '操作时间'];
  const lines = [head.join(',')];
  for (const l of logs) lines.push([l.id, l.module, l.action, l.requestMethod, l.requestUrl, l.operName, l.deptName, l.ip, l.location, l.cost, Number(l.result) === 1 ? '成功' : '失败', l.errorMsg, l.operTime].map(esc).join(','));
  return lines.join('\n');
}
export function loginLogsCsv(logs: readonly LoginLog[]): string {
  const head = ['ID', '账号', 'IP', '地点', '浏览器', '操作系统', '状态', '提示消息', '登录时间'];
  const lines = [head.join(',')];
  for (const l of logs) lines.push([l.id, l.username, l.ip, l.location, l.browser, l.os, Number(l.status) === 1 ? '成功' : '失败', l.msg, l.loginTime].map(esc).join(','));
  return lines.join('\n');
}
