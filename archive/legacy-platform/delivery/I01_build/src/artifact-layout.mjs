/**
 * I01 构建层 · 拓扑 → 产物分段（artifact segments）描述。
 *
 * 口径：拓扑轴五取值与 contracts/D08_port/contracts/deployment.md「第一段 · 拓扑轴」、
 * host/C05 TOPOLOGY_PROFILES 一致；本模块只声明「该拓扑要产出哪几段产物、怎么配对」，
 * 不绑定具体打包器、框架或载体（特性只定范围，不绑定适配器）。
 *
 * 分段（segment）行业对照：静态站点包（static bundle）、常驻服务端包（server bundle）、
 * 函数入口包（function bundle）、边缘函数包（edge-function bundle）。
 */

/** 产物分段类型封闭枚举。 */
export const SEGMENT_KINDS = Object.freeze(['static', 'server', 'function', 'edge-function']);

/** 拓扑 → 产物分段布局（只读；需要副本请 structuredClone）。 */
export const TOPOLOGY_ARTIFACT_LAYOUTS = Object.freeze({
  'client-only': Object.freeze({
    topology: 'client-only',
    frontendPairing: 'none',
    segments: Object.freeze([
      Object.freeze({ id: 'web', kind: 'static', role: '浏览器侧静态产物，无服务端进程' }),
    ]),
  }),
  function: Object.freeze({
    topology: 'function',
    frontendPairing: 'separate',
    segments: Object.freeze([
      Object.freeze({ id: 'web', kind: 'static', role: '浏览器侧静态产物，独立部署到静态托管' }),
      Object.freeze({ id: 'api', kind: 'function', role: '请求级函数入口，独立部署到函数载体' }),
    ]),
  }),
  'edge-function': Object.freeze({
    topology: 'edge-function',
    frontendPairing: 'separate',
    segments: Object.freeze([
      Object.freeze({ id: 'web', kind: 'static', role: '浏览器侧静态产物，独立部署到静态托管' }),
      Object.freeze({ id: 'api', kind: 'edge-function', role: '边缘请求级函数入口，独立部署到边缘载体' }),
    ]),
  }),
  'full-integrated': Object.freeze({
    topology: 'full-integrated',
    frontendPairing: 'same-origin',
    segments: Object.freeze([
      Object.freeze({ id: 'server', kind: 'server', role: '页面 + API + 认证同进程同端口同源单包' }),
    ]),
  }),
  'full-separated': Object.freeze({
    topology: 'full-separated',
    frontendPairing: 'separate',
    segments: Object.freeze([
      Object.freeze({ id: 'web', kind: 'static', role: '前端独立静态产物，独立部署与域名，跨域携带凭证' }),
      Object.freeze({ id: 'api', kind: 'server', role: '常驻 API 服务端包，独立部署，CORS 白名单与凭证衔接' }),
    ]),
  }),
});

/** 封闭拓扑取值（与 deployment.md 拓扑轴一致）。 */
export const TOPOLOGY_IDS = Object.freeze(Object.keys(TOPOLOGY_ARTIFACT_LAYOUTS));

/**
 * 取某拓扑的产物分段布局。
 * @param {string} topology 拓扑 id
 * @returns {Readonly<object>} 布局（segments / frontendPairing）
 * @throws {TypeError} 拓扑不在封闭枚举内
 */
export function artifactLayoutFor(topology) {
  const layout = TOPOLOGY_ARTIFACT_LAYOUTS[topology];
  if (!layout) throw new TypeError(`未知拓扑：${String(topology)}（允许：${TOPOLOGY_IDS.join(' / ')}）`);
  return layout;
}

/**
 * 校验一份产物分段布局计划（供 I05 两段 target 计划复用同一套封闭口径）。
 * @param {{ topology: string, segments: Array<{id: string, kind: string}> }} plan
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateArtifactPlan(plan) {
  const errors = [];
  if (!plan || typeof plan !== 'object') return { ok: false, errors: ['计划必须是对象'] };
  const layout = TOPOLOGY_ARTIFACT_LAYOUTS[plan.topology];
  if (!layout) {
    errors.push(`拓扑不在封闭枚举：${String(plan.topology)}（允许：${TOPOLOGY_IDS.join(' / ')}）`);
    return { ok: false, errors };
  }
  if (!Array.isArray(plan.segments) || !plan.segments.length) {
    errors.push('segments 必须是非空数组');
    return { ok: false, errors };
  }
  const wantIds = layout.segments.map((s) => s.id);
  const gotIds = plan.segments.map((s) => s.id);
  for (const id of wantIds) {
    if (!gotIds.includes(id)) errors.push(`拓扑 ${layout.topology} 缺分段 ${id}`);
  }
  for (const seg of plan.segments) {
    if (!seg || typeof seg !== 'object') { errors.push('分段必须是对象'); continue; }
    if (!wantIds.includes(seg.id)) errors.push(`分段 ${String(seg.id)} 不属于拓扑 ${layout.topology}`);
    if (!SEGMENT_KINDS.includes(seg.kind)) errors.push(`分段 ${seg.id} 的 kind 不在封闭枚举：${String(seg.kind)}`);
    const want = layout.segments.find((s) => s.id === seg.id);
    if (want && seg.kind !== want.kind) errors.push(`分段 ${seg.id} 应为 ${want.kind}（现为 ${String(seg.kind)}）`);
  }
  const extra = gotIds.filter((id) => !wantIds.includes(id));
  for (const id of extra) errors.push(`分段 ${id} 不属于拓扑 ${layout.topology}`);
  return { ok: errors.length === 0, errors };
}
