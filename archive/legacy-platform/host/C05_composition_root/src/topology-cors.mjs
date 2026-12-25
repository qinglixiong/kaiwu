/**
 * C05 装配根 · 拓扑 × CORS 策略（纯接线判定，不写业务规则）。
 *
 * 口径（与 deployment.md 第一段拓扑轴、D08 deployment 契约对齐）：
 *  - full-integrated（same-origin）：页面 + API + 认证同进程同端口同源，不发跨域头；
 *    刷新深链回退入口为站点根 `/`。
 *  - full-separated / function / edge-function（separate）：服务端只装 API，前端是独立产物、
 *    独立部署与域名；按 Origin 白名单放行跨域，允许携带凭证（Cookie/Authorization），
 *    回答 OPTIONS 预检；白名单外 Origin 一律拒绝（不回 ACAO 头，预检 403）。
 *
 * 本模块只产出策略与头/预检判定，不直接访问网络；HTTP 绑定由宿主请求处理器接入。
 */
import { CompositionError } from './errors.mjs';
import { TOPOLOGY_KINDS, topologyFor, resolveAssemblyTopology } from './deployment.mjs';

const PREFLIGHT_METHODS = Object.freeze(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const PREFLIGHT_HEADERS = Object.freeze(['Content-Type', 'Authorization', 'X-Request-Id', 'X-CSRF-Token']);

function resolveTopologyProfile(topology) {
  if (!topology) throw new CompositionError('TOPOLOGY_UNKNOWN', 'CORS 策略缺少拓扑');
  if (typeof topology === 'string') {
    return TOPOLOGY_KINDS.includes(topology) ? topologyFor(topology) : resolveAssemblyTopology(topology);
  }
  return topology;
}

/**
 * 按拓扑解析 CORS 策略。
 * @param {string|object} topology 拓扑标识或拓扑画像（resolveAssemblyTopology 结果）
 * @param {{allowedOrigins?: string[]}} [options] 白名单 Origin（separate 配对时生效）
 * @returns {Readonly<{
 *   topology: string, pairing: string, cors: boolean, allowCredentials: boolean,
 *   origins: string[], methods: string[], allowedHeaders: string[], preflight: boolean,
 *   deepLinkFallback: string | null,
 * }>}
 */
export function resolveCorsPolicy(topology, { allowedOrigins = [] } = {}) {
  const topo = resolveTopologyProfile(topology);
  const separate = topo.frontendPairing === 'separate';
  const origins = [...allowedOrigins].filter((o) => typeof o === 'string' && o.trim());
  return Object.freeze({
    topology: topo.id,
    pairing: topo.frontendPairing,
    cors: separate,
    allowCredentials: separate,
    origins,
    methods: separate ? [...PREFLIGHT_METHODS] : [],
    allowedHeaders: separate ? [...PREFLIGHT_HEADERS] : [],
    preflight: separate,
    deepLinkFallback: separate ? null : '/',
  });
}

/**
 * 判定 Origin 是否在白名单内。
 * @param {Readonly<object>} policy resolveCorsPolicy 结果
 * @param {string|undefined} origin 请求头 Origin
 * @returns {{allowed: boolean, origin?: string, reason: string}}
 */
export function evaluateOrigin(policy, origin) {
  if (!policy.cors) return { allowed: false, reason: 'same-origin-no-cors' };
  if (typeof origin !== 'string' || !origin.trim()) return { allowed: false, reason: 'missing-origin' };
  const normalized = origin.trim();
  if (policy.origins.includes(normalized)) return { allowed: true, origin: normalized, reason: 'whitelisted' };
  return { allowed: false, reason: 'origin-not-whitelisted' };
}

/**
 * 生成允许跨域响应头；Origin 未放行时返回空对象（不回 ACAO，浏览器侧拒绝读取）。
 * @param {Readonly<object>} policy
 * @param {string|undefined} origin
 * @returns {Record<string, string>}
 */
export function corsHeaders(policy, origin) {
  const verdict = evaluateOrigin(policy, origin);
  if (!verdict.allowed) return {};
  return {
    'Access-Control-Allow-Origin': verdict.origin,
    'Access-Control-Allow-Credentials': policy.allowCredentials ? 'true' : 'false',
    'Access-Control-Allow-Methods': policy.methods.join(', '),
    'Access-Control-Allow-Headers': policy.allowedHeaders.join(', '),
    Vary: 'Origin',
  };
}

/**
 * 回答 OPTIONS 预检。separate 拓扑且 Origin 放行 → 204 带跨域头；
 * 白名单外 Origin → 403 且不回 ACAO；非预检方法或同源拓扑 → 不接管（返回 false）。
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {Readonly<object>} policy
 * @returns {boolean} 是否已接管预检请求
 */
export function handlePreflight(req, res, policy) {
  if (!policy.preflight || req.method !== 'OPTIONS') return false;
  const verdict = evaluateOrigin(policy, req.headers.origin);
  if (!verdict.allowed) {
    res.writeHead(403, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Access-Control-Allow-Origin': '',
    });
    res.end('CORS origin not allowed');
    return true;
  }
  res.writeHead(204, { ...corsHeaders(policy, req.headers.origin), 'Content-Length': '0' });
  res.end();
  return true;
}
