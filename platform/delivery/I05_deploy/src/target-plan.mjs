/**
 * I05 部署编排层 · 两段部署计划（target plan）schema 与校验。
 *
 * 背景：full-separated / function / edge-function 拓扑的前端与 API 是两段独立产物、
 * 两个独立部署目标；本模块在不改动部署清单门禁（governance 共享源）的前提下，
 * 对「拓扑 → 分段 → 部署目标 → CORS 衔接」这份计划做机器可读校验。
 *
 * 口径唯一源：contracts/D08_port/contracts/deployment.md「第一段 · 拓扑轴」；
 * 分段类型与 I01_build/src/artifact-layout.mjs 对齐（同属 delivery 开发期工具链）。
 * 不绑定具体云厂商：target 只引用 `kinds/<形态>/<实例>` 形态内目标，不写死适配器。
 */

/** 拓扑封闭枚举（与 deployment.md 一致）。 */
export const TOPOLOGY_IDS = Object.freeze(['client-only', 'function', 'edge-function', 'full-integrated', 'full-separated']);

/** 各拓扑要求的分段 id 与配对方式（镜像自 artifact-layout，避免跨层相对引用）。 */
const TOPOLOGY_PLAN = Object.freeze({
  'client-only': Object.freeze({ pairing: 'none', cors: false, segments: Object.freeze([
    Object.freeze({ id: 'web', kind: 'static' }),
  ]) }),
  function: Object.freeze({ pairing: 'separate', cors: true, segments: Object.freeze([
    Object.freeze({ id: 'web', kind: 'static' }),
    Object.freeze({ id: 'api', kind: 'function' }),
  ]) }),
  'edge-function': Object.freeze({ pairing: 'separate', cors: true, segments: Object.freeze([
    Object.freeze({ id: 'web', kind: 'static' }),
    Object.freeze({ id: 'api', kind: 'edge-function' }),
  ]) }),
  'full-integrated': Object.freeze({ pairing: 'same-origin', cors: false, segments: Object.freeze([
    Object.freeze({ id: 'server', kind: 'server' }),
  ]) }),
  'full-separated': Object.freeze({ pairing: 'separate', cors: true, segments: Object.freeze([
    Object.freeze({ id: 'web', kind: 'static' }),
    Object.freeze({ id: 'api', kind: 'server' }),
  ]) }),
});

/** 分段类型封闭枚举。 */
export const SEGMENT_KINDS = Object.freeze(['static', 'server', 'function', 'edge-function']);

const TARGET_REF_RE = /^[a-z]+\/[^/\s]+$/;

/**
 * 校验一份两段部署计划。
 * @param {{
 *   id: string,
 *   topology: string,
 *   segments: Array<{id: string, kind: string, target: string}>,
 *   cors?: boolean,
 *   notes?: string
 * }} plan
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateTargetPlan(plan) {
  const errors = [];
  if (!plan || typeof plan !== 'object') return { ok: false, errors: ['计划必须是对象'] };
  if (!/^[a-z][a-z0-9-]*$/.test(String(plan.id || ''))) errors.push('plan.id 须为 kebab-case 非空字符串');

  const spec = TOPOLOGY_PLAN[plan.topology];
  if (!spec) {
    errors.push(`拓扑不在封闭枚举：${String(plan.topology)}（允许：${TOPOLOGY_IDS.join(' / ')}）`);
    return { ok: false, errors };
  }

  if (!Array.isArray(plan.segments) || !plan.segments.length) {
    errors.push('segments 必须是非空数组');
    return { ok: false, errors };
  }

  const wantById = new Map(spec.segments.map((s) => [s.id, s]));
  const got = new Map(plan.segments.map((s) => [s.id, s]));
  for (const { id } of spec.segments) {
    if (!got.has(id)) errors.push(`拓扑 ${plan.topology} 缺分段 ${id}`);
  }
  for (const seg of plan.segments) {
    if (!seg || typeof seg !== 'object') { errors.push('分段必须是对象'); continue; }
    const want = wantById.get(seg.id);
    if (!want) { errors.push(`分段 ${String(seg.id)} 不属于拓扑 ${plan.topology}`); continue; }
    if (seg.kind !== want.kind) errors.push(`分段 ${seg.id} 应为 ${want.kind}（现为 ${String(seg.kind)}）`);
    if (!SEGMENT_KINDS.includes(seg.kind)) errors.push(`分段 ${seg.id} 的 kind 不在封闭枚举：${String(seg.kind)}`);
    if (!TARGET_REF_RE.test(String(seg.target || ''))) errors.push(`分段 ${seg.id} 的 target 须为 <形态>/<实例>：${String(seg.target)}`);
  }
  const extra = [...got.keys()].filter((id) => !wantById.has(id));
  for (const id of extra) errors.push(`分段 ${id} 不属于拓扑 ${plan.topology}`);

  /* CORS 衔接：跨域配对必须显式开 CORS；同源/纯客户端不得声明跨域凭证通道。 */
  if (spec.pairing === 'separate') {
    if (plan.cors !== true) errors.push(`拓扑 ${plan.topology} 为跨域配对，segments 间必须显式声明 cors: true`);
  } else if (plan.cors === true) {
    errors.push(`拓扑 ${plan.topology} 为 ${spec.pairing} 配对，不应声明跨域 CORS`);
  }

  return { ok: errors.length === 0, errors };
}
