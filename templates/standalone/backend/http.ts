/** 后端 HTTP 路由：纯函数路由表，零第三方依赖、零平台依赖。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { ApiResponse, HealthData } from '../contracts/types.d.ts';

export function routeApi(method: string, pathname: string): ApiResponse | null {
  if (!pathname.startsWith('/api/')) return null;
  if (method === 'GET' && pathname === CONSTANTS.HEALTH_PATH) {
    const data: HealthData = { status: 'ok', service: CONSTANTS.SERVICE_NAME };
    return { status: 200, body: { ok: true, data } };
  }
  return { status: 404, body: { ok: false, error: { code: 'NOT_FOUND', message: `未知接口：${pathname}` } } };
}