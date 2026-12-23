// A01 视图层 · 运行拓扑适配口径（纯函数，无 DOM / 无框架 / 无副作用）。
// 拓扑枚举与 D08 deployment.md 第一段、部署特性矩阵 topologies 对齐；
// 本模块只把项目声明的拓扑归一化为壳的 API 对接策略，不绑定具体适配器与会话方案。
// 口径：full-integrated 同源装配（默认 /api 相对路径，same-origin 凭证假设）；
//       full-separated / function / edge-function 前后端配对分离，必须显式配置 API base，
//       不做同源假设，跨域凭证按 include 携带（具体会话/令牌方案由 PT-05 与载体兼容性判定）。

export const SHELL_TOPOLOGIES = Object.freeze([
  'client-only',
  'function',
  'edge-function',
  'full-integrated',
  'full-separated',
]);

// frontendPairing 口径与部署特性矩阵 topologies 一致：none / same-origin / separate。
const PAIRING_BY_TOPOLOGY = Object.freeze({
  'client-only': 'none',
  function: 'separate',
  'edge-function': 'separate',
  'full-integrated': 'same-origin',
  'full-separated': 'separate',
});

const SEPARATE_TOPOLOGIES = Object.freeze(
  SHELL_TOPOLOGIES.filter((t) => PAIRING_BY_TOPOLOGY[t] === 'separate'),
);

/**
 * 归一化壳拓扑配置。
 * @param {{ topology?: string, apiBase?: string }} [boot] 启动配置（来自页面 boot 或注入项）
 * @returns {Readonly<{ topology: string, pairing: 'none'|'same-origin'|'separate', apiBase: string, credentialsPolicy: 'same-origin'|'include', sameOriginAssumption: boolean }>}
 */
export function resolveShellTopology(boot = {}) {
  const raw = boot?.topology;
  const topology = raw === undefined || raw === null || raw === '' ? 'full-integrated' : String(raw);
  if (!SHELL_TOPOLOGIES.includes(topology)) {
    throw new TypeError(`未知运行拓扑：${String(raw)}（取值 ${SHELL_TOPOLOGIES.join(' / ')}）`);
  }
  const pairing = PAIRING_BY_TOPOLOGY[topology];
  const sameOriginAssumption = pairing === 'same-origin';
  const configuredBase = typeof boot?.apiBase === 'string' && boot.apiBase.trim() ? boot.apiBase.trim() : null;
  if (pairing === 'separate' && !configuredBase) {
    throw new TypeError(`拓扑 ${topology} 必须显式配置 apiBase（分离配对不做同源假设）`);
  }
  const apiBase = configuredBase ?? (pairing === 'same-origin' ? '/api' : '');
  const credentialsPolicy = pairing === 'same-origin' ? 'same-origin' : pairing === 'separate' ? 'include' : 'omit';
  return Object.freeze({
    topology,
    pairing,
    apiBase,
    credentialsPolicy,
    sameOriginAssumption,
  });
}

export { SEPARATE_TOPOLOGIES };
