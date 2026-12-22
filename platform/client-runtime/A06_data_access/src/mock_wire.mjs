// A06 端侧数据访问层 · B07 wire 的内存 mock 服务端（"先 mock 后接 remote"）
// 严格按 B07 remote-wire 冻结契约实现路由与错误形状 { error }：
//   GET/PUT/DELETE /:resource[/:id]
//   POST /:resource/query | /grouped | /keys | /aggregate
// 底层源能下推（select*）就下推；否则服务端用内存等价求值（engine='memory'）。
import { ConflictError, QueryError } from './errors.mjs';
import {
  handleCollectionGet,
  handleEntityMethod,
  handlePostQueryEndpoint,
  jsonResponse,
} from './mock_wire-helpers.mjs';

function statusOf(error) {
  if (error instanceof ConflictError || error?.status === 409) return 409;
  if (error instanceof QueryError || error?.status === 400) return 400;
  return 500;
}

/**
 * 构造 B07 wire mock：把 HTTP 形状映射到注入的 DataSource 集合。
 * @param {Record<string, object>} sources 资源名 → DataSource
 * @returns {{ handle: (url: string, init?: {method?: string, headers?: Record<string,string>, body?: string}) => Promise<Response> }}
 */
async function handleImpl(__ctx, url, init = {}) {
  const { sources } = __ctx;

  const method = String(init.method ?? 'GET').toUpperCase();
  let parsed;
  try {
    parsed = new URL(url, 'http://b07.mock');
  } catch {
    return jsonResponse(400, { error: '请求地址不合法' });
  }
  const parts = parsed.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const [resource, tail] = parts;
  const source = sources?.[resource];
  if (!source) return jsonResponse(404, { error: `未知资源：${resource ?? ''}` });

  try {
    // ---- 查询端点（POST /:resource/query|grouped|keys|aggregate）----
    if (method === 'POST') {
      return await handlePostQueryEndpoint({ source, tail, init });
    }
    // ---- 单实体：GET/PUT/DELETE /:resource/:id ----
    if (tail) {
      return await handleEntityMethod({ source, tail, method, init });
    }
    // ---- 集合：GET /:resource?... ----
    if (method === 'GET') {
      return await handleCollectionGet({ source, parsed });
    }
    return jsonResponse(405, { error: `不支持的方法：${method}` });
  } catch (error) {
    return jsonResponse(statusOf(error), { error: error?.message ?? '服务端错误' });
  }
}

export function createB07MockServer(sources) {
  const __ctx = {};
  const handle = (...args) => handleImpl(__ctx, ...args);

  Object.assign(__ctx, { sources, handle });
  return { handle };
}

/** 把 mock 服务端包装成 fetch 兼容函数，可直接注入 HttpDataSource({ fetchImpl }) */
export function createMockFetch(sources) {
  const server = createB07MockServer(sources);
  return async function mockFetch(url, init) {
    return server.handle(String(url), init ?? {});
  };
}
