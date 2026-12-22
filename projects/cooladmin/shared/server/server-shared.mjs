/**
 * cooladmin · 服务端共享内核（从 server.mjs 按职责拆出）。
 * 持有模块级单例状态（sessions/captchas/logKeep）与跨路由复用的 HTTP/集合/审计工具；
 * server.mjs 与各路由域 helper 共同 import 本模块，保证状态在同一模块图内唯一。
 * 行为与原 server.mjs 内联实现逐行等价（json 的 code 是业务码，HTTP 状态恒为 200）。
 */
import { randomBytes } from 'node:crypto';
import { USERS, LOGS, LOG_KEEP_DAYS, RECYCLE } from '../data.mjs';

const sessions = new Map(); // token -> userId
const captchas = new Map(); // captchaId -> code
let logKeep = LOG_KEEP_DAYS;

function json(res, code, message, data) {
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ code, message, data }));
}
const ok = (res, data = null) => json(res, 1000, 'success', data);
const fail = (res, message = '操作失败') => json(res, 1001, message, null);

function authUser(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return null;
  const userId = sessions.get(token);
  if (!userId) return null;
  return USERS.find((u) => u.id === userId) || null;
}

function newCaptcha() {
  const id = randomBytes(8).toString('hex');
  const code = String(Math.floor(1000 + Math.random() * 9000));
  captchas.set(id, code);
  return { captchaId: id, code };
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

const now = () => {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().replace('T', ' ').slice(0, 19);
};
const nextId = (list) => Math.max(0, ...list.map((x) => Number(x.id) || 0)) + 1;
const asIds = (body) => (Array.isArray(body.ids) ? body.ids : body.id != null ? [body.id] : []);
const sortByOrder = (list) => [...list].sort((a, b) => (a.orderNum || 0) - (b.orderNum || 0) || a.id - b.id);

function addLog(user, action, params) {
  LOGS.unshift({ id: nextId(LOGS), userId: user.id, name: user.nickName || user.username, action, params: JSON.stringify(params || {}), ip: '127.0.0.1', createTime: now() });
  if (LOGS.length > 200) LOGS.length = 200;
}
function recycle(user, action, data, params) {
  RECYCLE.unshift({ id: nextId(RECYCLE), userId: user.id, name: user.nickName || user.username, data: JSON.stringify(data), url: action, params: JSON.stringify(params || {}), count: asIds(params || {}).length || 1, createTime: now() });
}

const getLogKeep = () => logKeep;
const setLogKeep = (value) => { logKeep = value; };

export {
  sessions,
  captchas,
  json,
  ok,
  fail,
  authUser,
  newCaptcha,
  readBody,
  now,
  nextId,
  asIds,
  sortByOrder,
  addLog,
  recycle,
  getLogKeep,
  setLogKeep,
};
