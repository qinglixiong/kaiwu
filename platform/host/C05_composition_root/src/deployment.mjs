/**
 * C05 装配根 · 部署形态 → 运行时能力画像（只描述宿主提供什么，不写死适配器绑定）
 *
 * 形态唯一事实源：delivery/I05_deploy/kinds/*.yaml（static / paas / vm / container / edge / serverless）。
 * 口径（与 ADR-0047 同源：平台是可选能力库，项目按需装配）：部署平台只决定「代码跑在哪、怎么被调用、
 * 环境给了什么」，不决定数据存哪、谁来认证；适配器由装配时的兼容性检查（宿主 provides ⊇ 适配器
 * requires，且引擎不在 forbiddenEngines 内）选用，形态画像不绑定具体 store/auth/mail 适配器。
 *
 * 能力画像字段：
 *  - runtime：是否存在服务端进程（static 无进程，不装配应用根）；
 *  - persistent：进程是否跨请求常驻（常驻 node 形态为 true，函数/边缘为 false）；
 *  - localState：是否允许承载本地文件 / SQL 文件库 / 本地凭据存储；
 *  - provides：该运行时保证提供的能力令牌集合（兼容性检查据此判定适配器是否可用）；
 *  - forbiddenEngines：该运行时明确无法承载的引擎（如边缘隔离运行时禁 node:sqlite）。
 */
import { CompositionError } from './errors.mjs';

export const DEPLOYMENT_KINDS = Object.freeze(['static', 'paas', 'vm', 'container', 'edge', 'serverless']);

const RUNTIME_REQUIRED = Object.freeze(['clock', 'ids', 'logger', 'store']);

const PERSISTENT_NODE_PROVIDES = Object.freeze(['node-runtime', 'persistent-process', 'local-fs', 'sqlite', 'network']);
const STATELESS_PROVIDES = Object.freeze(['network', 'request-scoped']);

function runtimeProfile(kind, label, provides, forbiddenEngines, note) {
  return Object.freeze({
    kind,
    label,
    runtime: true,
    persistent: provides.includes('persistent-process'),
    localState: provides.includes('local-fs') && provides.includes('sqlite'),
    required: RUNTIME_REQUIRED,
    provides,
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
    forbiddenEngines: Object.freeze([]),
    defaultStores: Object.freeze([]),
    note: '静态托管无服务端进程，不装配应用根',
  }),
  paas: runtimeProfile('paas', '托管平台', PERSISTENT_NODE_PROVIDES, Object.freeze([]), '托管平台常驻 Node 进程，可承载本地文件/SQL 与本地认证'),
  vm: runtimeProfile('vm', '整机自托管', PERSISTENT_NODE_PROVIDES, Object.freeze([]), '整机自托管常驻 Node 进程，可承载本地文件/SQL 与本地认证'),
  container: runtimeProfile('container', '容器', PERSISTENT_NODE_PROVIDES, Object.freeze([]), '容器常驻 Node 进程，可承载本地文件/SQL 与本地认证'),
  edge: runtimeProfile(
    'edge',
    '边缘',
    Object.freeze([...STATELESS_PROVIDES, 'edge-isolate']),
    Object.freeze(['sqlite']),
    '边缘隔离运行时：请求级无状态，禁 node:sqlite / 文件 SQL 引擎',
  ),
  serverless: runtimeProfile(
    'serverless',
    '函数',
    Object.freeze([...STATELESS_PROVIDES, 'function-handler']),
    Object.freeze([]),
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
