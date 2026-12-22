/**
 * F02 RPC 层 · 远程调用客户端（Deadline + 重试退避 + 幂等键 + 错误归一）
 * 层内标准：J_governance/J02_docs/层内结构/F02_服务间通信层层内结构标准.md
 * 契约锚：D_domain/D08_port/contracts/runtime.md（RemoteService：方法一律异步返回 Promise；参数与返回值可 JSON 序列化；不支持流式/二进制/取消语义）。
 * 权威来源：gRPC Deadlines（必须设 deadline，超时 DEADLINE_EXCEEDED）、gRPC Retry（maxAttempts/initialBackoff/maxBackoff/backoffMultiplier/retryableStatusCodes）。
 *
 * 传输契约（可替换 IO）：transport({ url, method, headers, body, requestId }) → { status, body, headers? }
 * 请求体：{ method, params }；成功响应体：{ result }；失败响应体：RFC 9457 problem（见 problem.mjs）。
 */
import { RpcError, RPC_STATUS, httpStatusToCode, isRetryableCode } from './errors.mjs';
import { fromProblem } from './problem.mjs';

const METHOD_NAME = /^[A-Za-z0-9_.-]+$/;
const MAX_IDEMPOTENCY_KEY_LENGTH = 255;

function parseBody(body) {
  if (typeof body !== 'string') return body;
  if (body.trim() === '') return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return { __unparsable: body };
  }
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withDeadline(promise, ms, timers) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = timers.setTimeout(() => {
      reject(new RpcError('DEADLINE_EXCEEDED', `调用超过 deadline ${ms}ms`, { httpStatus: 504 }));
    }, ms);
  });
  // 防止超时后底层 Promise 迟到拒绝触发 unhandledRejection
  promise.catch(() => {});
  return Promise.race([promise, timeout]).finally(() => timers.clearTimeout(timer));
}

/**
 * @param {{
 *   baseUrl: string,
 *   transport: (req: { url: string, method: string, headers: Record<string,string>, body: string, requestId: string }) => Promise<{ status: number, body?: unknown, headers?: Record<string,string> }>,
 *   deadlineMs?: number,
 *   maxAttempts?: number,
 *   backoff?: { initialMs?: number, maxMs?: number, multiplier?: number },
 *   now?: () => number,
 *   sleep?: (ms: number) => Promise<void>,
 *   timers?: { setTimeout: Function, clearTimeout: Function },
 *   requestIdPrefix?: string,
 *   defaultHeaders?: () => Record<string, string>,
 * }} config
 */
export function createRemoteClient(config) {
  const {
    baseUrl,
    transport,
    deadlineMs = 10000,
    maxAttempts = 1,
    backoff = {},
    now = Date.now,
    sleep = defaultSleep,
    timers = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout },
    requestIdPrefix = 'rpc',
    defaultHeaders,
  } = config ?? {};
  if (typeof baseUrl !== 'string' || !/^https?:\/\//.test(baseUrl)) {
    throw new RpcError('INVALID_ARGUMENT', `baseUrl 必须是 http(s) 地址：${String(baseUrl)}`);
  }
  if (typeof transport !== 'function') throw new RpcError('INVALID_ARGUMENT', 'transport 必须是函数');
  if (!Number.isFinite(deadlineMs) || deadlineMs <= 0) throw new RpcError('INVALID_ARGUMENT', `deadlineMs 必须是正数：${String(deadlineMs)}`);
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) throw new RpcError('INVALID_ARGUMENT', `maxAttempts 必须是正整数：${String(maxAttempts)}`);
  const initialMs = backoff.initialMs ?? 100;
  const maxMs = backoff.maxMs ?? 2000;
  const multiplier = backoff.multiplier ?? 2;
  if (!(initialMs >= 0) || !(maxMs >= initialMs) || !(multiplier >= 1)) {
    throw new RpcError('INVALID_ARGUMENT', 'backoff 参数不合法（initialMs ≥ 0，maxMs ≥ initialMs，multiplier ≥ 1）');
  }
  if (typeof now !== 'function' || typeof sleep !== 'function') throw new RpcError('INVALID_ARGUMENT', 'now/sleep 必须是函数');

  let sequence = 0;
  const nextRequestId = () => `${requestIdPrefix}-${now().toString(36)}-${++sequence}`;
  const base = baseUrl.replace(/\/+$/, '');

  async function attemptOnce(method, body, { headers, deadline, requestId, idempotencyKey, attempt }) {
    const url = `${base}/${method}`;
    const reqHeaders = {
      'content-type': 'application/json',
      accept: 'application/json, application/problem+json',
      'x-request-id': requestId,
      'x-rpc-attempt': String(attempt),
      ...(defaultHeaders ? defaultHeaders() : {}),
      ...(idempotencyKey !== undefined ? { 'idempotency-key': idempotencyKey } : {}),
      ...headers,
    };
    let raw;
    try {
      raw = await withDeadline(
        Promise.resolve().then(() => transport({ url, method: 'POST', headers: reqHeaders, body, requestId })),
        deadline,
        timers,
      );
    } catch (err) {
      if (err instanceof RpcError) throw err;
      throw new RpcError('UNAVAILABLE', `传输层失败：${err?.message ?? String(err)}`, { requestId });
    }
    if (!raw || !Number.isInteger(raw.status)) {
      throw new RpcError('INTERNAL', '传输层返回缺少整数 status', { requestId });
    }
    const parsed = parseBody(raw.body);
    if (raw.status >= 200 && raw.status < 300) {
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || !('result' in parsed)) {
        throw new RpcError('INTERNAL', '成功响应缺少 { result } 信封或不是 JSON', { requestId });
      }
      return parsed.result;
    }
    if (parsed && typeof parsed === 'object' && !('__unparsable' in parsed) && (typeof parsed.title === 'string' || typeof parsed.code === 'string' || Number.isInteger(parsed.status))) {
      const err = fromProblem({ ...parsed, status: parsed.status ?? raw.status }, { requestId });
      throw err;
    }
    throw new RpcError(httpStatusToCode(raw.status), `HTTP ${raw.status}`, { httpStatus: raw.status, requestId });
  }

  /**
   * 调用远程方法。
   * @param {string} method 形如 orders.create
   * @param {unknown[]} args 参数列表（必须可 JSON 序列化）
   * @param {{ deadlineMs?: number, idempotencyKey?: string, headers?: Record<string,string>, maxAttempts?: number }} [options]
   */
  async function invoke(method, args = [], options = {}) {
    if (typeof method !== 'string' || !METHOD_NAME.test(method)) {
      throw new RpcError('INVALID_ARGUMENT', `方法名不合法：${String(method)}`);
    }
    if (!Array.isArray(args)) throw new RpcError('INVALID_ARGUMENT', 'args 必须是数组');
    const { idempotencyKey, headers, deadlineMs: callDeadline, maxAttempts: callAttempts } = options;
    if (idempotencyKey !== undefined) {
      if (typeof idempotencyKey !== 'string' || idempotencyKey.length === 0 || idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
        throw new RpcError('INVALID_ARGUMENT', `idempotencyKey 必须是 1..${MAX_IDEMPOTENCY_KEY_LENGTH} 字符的字符串`);
      }
    }
    const deadline = callDeadline ?? deadlineMs;
    if (!Number.isFinite(deadline) || deadline <= 0) throw new RpcError('INVALID_ARGUMENT', `deadlineMs 必须是正数：${String(deadline)}`);
    const attempts = callAttempts ?? maxAttempts;
    if (!Number.isInteger(attempts) || attempts < 1) throw new RpcError('INVALID_ARGUMENT', `maxAttempts 必须是正整数：${String(attempts)}`);
    let body;
    try {
      body = JSON.stringify({ method, params: args });
    } catch (err) {
      throw new RpcError('INVALID_ARGUMENT', `参数不可 JSON 序列化：${err?.message ?? String(err)}`);
    }
    const requestId = nextRequestId();
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        return await attemptOnce(method, body, { headers, deadline, requestId, idempotencyKey, attempt });
      } catch (err) {
        lastError = err;
        if (!(err instanceof RpcError) || !err.retryable || attempt >= attempts) throw err;
        const delay = Math.min(maxMs, initialMs * multiplier ** (attempt - 1));
        if (delay > 0) await sleep(delay);
      }
    }
    throw lastError;
  }

  return Object.freeze({ invoke, nextRequestId, get lastRequestId() { return `${requestIdPrefix}-${now().toString(36)}-${sequence}`; } });
}

/**
 * 把方法名列表包装成契约形状 RemoteService = Record<string, (...args) => Promise<unknown>>。
 * @param {{ invoke: Function }} client
 * @param {string[]|Record<string,string>} methods 数组（本地名=远程名）或 映射（本地名→远程名）
 */
export function createRemoteService(client, methods) {
  if (!client || typeof client.invoke !== 'function') throw new RpcError('INVALID_ARGUMENT', 'createRemoteService 需要 client.invoke');
  const map = Array.isArray(methods)
    ? Object.fromEntries(methods.map((name) => [name, name]))
    : { ...(methods ?? {}) };
  const service = {};
  for (const [localName, remoteName] of Object.entries(map)) {
    if (typeof remoteName !== 'string') throw new RpcError('INVALID_ARGUMENT', `方法 ${localName} 的远程名必须是字符串`);
    service[localName] = (...args) => client.invoke(remoteName, args);
  }
  return Object.freeze(service);
}

export { RpcError, RPC_STATUS, isRetryableCode };
