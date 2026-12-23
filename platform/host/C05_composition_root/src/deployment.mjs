/**
 * C05 装配根 · 部署形态 → 运行时能力画像（只描述宿主提供什么，不写死适配器绑定）
 *
 * 形态唯一事实源：delivery/I05_deploy/kinds/*.yaml（static / paas / vm / container / edge / serverless）。
 * 口径（与 ADR-0047 同源：平台是可选能力库，项目按需装配）：部署平台只决定「代码跑在哪、怎么被调用、
 * 环境给了什么」，不决定数据存哪、谁来认证；适配器由装配时的兼容性检查（宿主 provides ⊇ 适配器
 * requires，且引擎不在 forbiddenEngines 内）选用，形态画像不绑定具体 store/auth/mail 适配器。
 *
 * 两条轴：
 *  - hosting（载体）：6 种运行时形态，见 DEPLOYMENT_PROFILES；
 *  - topology（装配拓扑）：5 种前后端组装关系，见 TOPOLOGY_PROFILES；装配形态 integrated/separated
 *    是拓扑的业务别名（resolveAssemblyTopology）。
 *
 * 载体画像字段：
 *  - runtime：是否存在服务端进程（static 无进程，不装配应用根）；
 *  - persistent：进程是否跨请求常驻（常驻 node 形态为 true，函数/边缘为 false）；
 *  - localState：是否允许承载本地文件 / SQL 文件库 / 本地凭据存储；
 *  - provides：该运行时保证提供的能力令牌集合（兼容性选件的旧 API）；
 *  - capabilities：矩阵口径能力视图（键见 compatibility.mjs CAPABILITY_KEYS；未核实 → 'unknown'）；
 *  - forbiddenEngines：该运行时明确无法承载的引擎（如边缘隔离运行时禁 node:sqlite）。
 */
import { CompositionError } from './errors.mjs';

export const DEPLOYMENT_KINDS = Object.freeze(['static', 'paas', 'vm', 'container', 'edge', 'serverless']);

const RUNTIME_REQUIRED = Object.freeze(['clock', 'ids', 'logger', 'store']);

const PERSISTENT_NODE_PROVIDES = Object.freeze(['node-runtime', 'persistent-process', 'local-fs', 'sqlite', 'network']);
const STATELESS_PROVIDES = Object.freeze(['network', 'request-scoped']);

/* 矩阵口径能力视图（与 governance/J02_docs/部署特性矩阵.json 对齐；未核实项保持 'unknown'，不猜） */
const STATIC_CAPS = Object.freeze({
  processModel: 'none',
  persistentFs: false,
  outboundHttp: true,
  outboundTcp: false,
  websocket: true,
  cronTrigger: false,
  npmDeps: true,
  browser: true,
  platformApi: false,
  nodeSqlite: false,
});
const ALWAYS_ON_PERSISTENT_CAPS = Object.freeze({
  processModel: 'always-on',
  persistentFs: true,
  outboundHttp: true,
  outboundTcp: true,
  websocket: true,
  cronTrigger: true,
  npmDeps: true,
  browser: false,
  platformApi: false,
  nodeSqlite: true,
});
const ALWAYS_ON_UNKNOWN_FS_CAPS = Object.freeze({
  processModel: 'always-on',
  persistentFs: 'unknown',
  outboundHttp: true,
  outboundTcp: true,
  websocket: true,
  cronTrigger: 'unknown',
  npmDeps: true,
  browser: false,
  platformApi: false,
  nodeSqlite: 'unknown',
});
const CONTAINER_CAPS = Object.freeze({
  processModel: 'always-on',
  persistentFs: 'unknown',
  outboundHttp: true,
  outboundTcp: true,
  websocket: true,
  cronTrigger: true,
  npmDeps: true,
  browser: false,
  platformApi: false,
  nodeSqlite: true,
});
const EDGE_CAPS = Object.freeze({
  processModel: 'request-scoped',
  persistentFs: false,
  outboundHttp: true,
  outboundTcp: 'unknown',
  websocket: true,
  cronTrigger: 'unknown',
  npmDeps: false,
  browser: false,
  platformApi: true,
  nodeSqlite: false,
});
const SERVERLESS_CAPS = Object.freeze({
  processModel: 'request-scoped',
  persistentFs: false,
  outboundHttp: 'unknown',
  outboundTcp: 'unknown',
  websocket: true,
  cronTrigger: 'unknown',
  npmDeps: 'unknown',
  browser: false,
  platformApi: true,
  nodeSqlite: 'unknown',
});

function runtimeProfile(kind, label, provides, forbiddenEngines, capabilities, note) {
  return Object.freeze({
    kind,
    label,
    runtime: true,
    persistent: provides.includes('persistent-process'),
    localState: provides.includes('local-fs') && provides.includes('sqlite'),
    required: RUNTIME_REQUIRED,
    provides,
    capabilities,
    forbiddenEngines,
    defaultStores: Object.freeze([Object.freeze({ name: 'primary', kind: 'primary' })]),
    note,
  });
}

export const DEPLOYMENT_PROFILES = Object.freeze({
  static: Object.freeze({
    kind: 'static',
    label: '静态托管',
    runtime: false,
    persistent: false,
    localState: false,
    required: Object.freeze([]),
    provides: Object.freeze([]),
    capabilities: STATIC_CAPS,
    forbiddenEngines: Object.freeze([]),
    defaultStores: Object.freeze([]),
    note: '静态托管无服务端进程，不装配应用根',
  }),
  paas: runtimeProfile('paas', '托管平台', PERSISTENT_NODE_PROVIDES, Object.freeze([]), ALWAYS_ON_UNKNOWN_FS_CAPS, '托管平台常驻 Node 进程，可承载本地文件/SQL 与本地认证'),
  vm: runtimeProfile('vm', '整机自托管', PERSISTENT_NODE_PROVIDES, Object.freeze([]), ALWAYS_ON_PERSISTENT_CAPS, '整机自托管常驻 Node 进程，可承载本地文件/SQL 与本地认证'),
  container: runtimeProfile('container', '容器', PERSISTENT_NODE_PROVIDES, Object.freeze([]), CONTAINER_CAPS, '容器常驻 Node 进程，可承载本地文件/SQL 与本地认证'),
  edge: runtimeProfile(
    'edge',
    '边缘',
    Object.freeze([...STATELESS_PROVIDES, 'edge-isolate']),
    Object.freeze(['sqlite']),
    EDGE_CAPS,
    '边缘隔离运行时：请求级无状态，禁 node:sqlite / 文件 SQL 引擎',
  ),
  serverless: runtimeProfile(
    'serverless',
    '函数',
    Object.freeze([...STATELESS_PROVIDES, 'function-handler']),
    Object.freeze([]),
    SERVERLESS_CAPS,
    '函数入口（handler）形态：请求级无状态，适配器按兼容性检查选用',
  ),
});

export function profileFor(deployment) {
  const profile = DEPLOYMENT_PROFILES[deployment];
  if (!profile) {
    throw new CompositionError('DEPLOYMENT_UNKNOWN', `未知部署形态：${String(deployment)}`, {
      deployment,
      allowed: [...DEPLOYMENT_KINDS],
    });
  }
  return profile;
}

/* ---------------- 装配拓扑轴（前后端组装关系，与载体正交） ---------------- */

export const TOPOLOGY_KINDS = Object.freeze(['client-only', 'function', 'edge-function', 'full-integrated', 'full-separated']);

export const TOPOLOGY_PROFILES = Object.freeze({
  'client-only': Object.freeze({
    id: 'client-only',
    hasServer: false,
    serverKind: 'none',
    frontendPairing: 'none',
  }),
  function: Object.freeze({
    id: 'function',
    hasServer: true,
    serverKind: 'request-scoped',
    frontendPairing: 'separate',
  }),
  'edge-function': Object.freeze({
    id: 'edge-function',
    hasServer: true,
    serverKind: 'request-scoped',
    frontendPairing: 'separate',
  }),
  'full-integrated': Object.freeze({
    id: 'full-integrated',
    hasServer: true,
    serverKind: 'always-on',
    frontendPairing: 'same-origin',
  }),
  'full-separated': Object.freeze({
    id: 'full-separated',
    hasServer: true,
    serverKind: 'always-on',
    frontendPairing: 'separate',
  }),
});

/** 装配形态别名 → 拓扑画像：integrated=同进程同端口同源；separated=只装 API + CORS。 */
export const ASSEMBLY_TOPOLOGIES = Object.freeze({
  integrated: 'full-integrated',
  separated: 'full-separated',
});

export function topologyFor(id) {
  const profile = TOPOLOGY_PROFILES[id];
  if (!profile) {
    throw new CompositionError('TOPOLOGY_UNKNOWN', `未知装配拓扑：${String(id)}`, {
      id,
      allowed: [...TOPOLOGY_KINDS],
    });
  }
  return profile;
}

/**
 * 解析装配形态（业务别名）为拓扑画像。
 * @param {'integrated'|'separated'} [mode]
 * @returns {object} 拓扑画像 + `cors`（separate 配对时为 true）
 */
export function resolveAssemblyTopology(mode = 'integrated') {
  const topoId = ASSEMBLY_TOPOLOGIES[mode];
  if (!topoId) {
    throw new CompositionError('TOPOLOGY_UNKNOWN', `未知装配形态：${String(mode)}`, {
      mode,
      allowed: Object.keys(ASSEMBLY_TOPOLOGIES),
    });
  }
  const profile = topologyFor(topoId);
  return Object.freeze({ mode, ...profile, cors: profile.frontendPairing === 'separate' });
}
