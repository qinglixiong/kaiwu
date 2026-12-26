/**
 * cooladmin · 服务端共享内核（从 server.ts 按职责拆出）。
 * 持有模块级单例状态（sessions/captchas/logKeep）与跨路由复用的 HTTP/集合/审计工具；
 * server.ts 与各路由域 helper 共同 import 本模块，保证状态在同一模块图内唯一。
 * 行为与原 server.ts 内联实现逐行等价（json 的 code 是业务码，HTTP 状态恒为 200）。
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import { USERS, LOGS, LOG_KEEP_DAYS, RECYCLE } from './data.ts';
import type { AdminUser } from './types.d.ts';

const sessions = new Map<string, number>(); // token -> userId
const captchas = new Map<string, string>(); // captchaId -> code
let logKeep = LOG_KEEP_DAYS;

function json(res: ServerResponse, code: number, message: string, data: unknown): void {
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ code, message, data }));
}
const ok = (res: ServerResponse, data: unknown = null): void => json(res, 1000, 'success', data);
const fail = (res: ServerResponse, message = '操作失败'): void => json(res, 1001, message, null);

function authUser(req: IncomingMessage): AdminUser | null {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return null;
  const userId = sessions.get(token);
  if (!userId) return null;
  return USERS.find((u) => u.id === userId) || null;
}

function newCaptcha(): { captchaId: string; code: string } {
  const id = randomBytes(8).toString('hex');
  const code = String(Math.floor(1000 + Math.random() * 9000));
  captchas.set(id, code);
  return { captchaId: id, code };
}

/** 请求体 JSON 是外部动态数据：入口统一按对象读取，字段类型由各路由按契约归一化。 */
async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

/** 按字段白名单把请求体里的非 undefined 值写回数据行（numericKeys 中的字段按数值转换）。 */
function assignFields(target: object, body: Record<string, unknown>, keys: readonly string[], numericKeys: readonly string[] = []): void {
  const record = target as Record<string, unknown>;
  for (const key of keys) {
    const value = body[key];
    if (value === undefined) continue;
    record[key] = numericKeys.includes(key) ? Number(value) : value;
  }
}

/** 请求体文本字段归一化（非字符串按原值字符串化，缺失时回退）。 */
const asText = (value: unknown, fallback = ''): string =>
  (typeof value === 'string' ? value : value == null ? fallback : String(value));

/** 请求体编号数组归一化（缺失或非数组时回退默认值）。 */
const asNumberList = (value: unknown, fallback: number[]): number[] =>
  (Array.isArray(value) ? value.map(Number) : fallback);

const now = (): string => {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().replace('T', ' ').slice(0, 19);
};
const nextId = (list: ReadonlyArray<{ id: number | string }>): number =>
  Math.max(0, ...list.map((x) => Number(x.id) || 0)) + 1;
const asIds = (body: unknown): unknown[] => {
  const record = (body ?? {}) as Record<string, unknown>;
  return Array.isArray(record.ids) ? record.ids : record.id != null ? [record.id] : [];
};
const sortByOrder = <T extends { id: number; orderNum?: number }>(list: readonly T[]): T[] =>
  [...list].sort((a, b) => (a.orderNum || 0) - (b.orderNum || 0) || a.id - b.id);

function addLog(user: AdminUser, action: string, params: unknown): void {
  LOGS.unshift({ id: nextId(LOGS), userId: user.id, name: user.nickName || user.username, action, params: JSON.stringify(params || {}), ip: '127.0.0.1', createTime: now() });
  if (LOGS.length > 200) LOGS.length = 200;
}
function recycle(user: AdminUser, action: string, data: unknown, params: unknown): void {
  RECYCLE.unshift({ id: nextId(RECYCLE), userId: user.id, name: user.nickName || user.username, data: JSON.stringify(data), url: action, params: JSON.stringify(params || {}), count: asIds(params).length || 1, createTime: now() });
}

const getLogKeep = (): number => logKeep;
const setLogKeep = (value: number): void => { logKeep = value; };

export {
  sessions,
  captchas,
  json,
  ok,
  fail,
  authUser,
  newCaptcha,
  readBody,
  assignFields,
  asText,
  asNumberList,
  now,
  nextId,
  asIds,
  sortByOrder,
  addLog,
  recycle,
  getLogKeep,
  setLogKeep,
};
