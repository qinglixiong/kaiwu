/**
 * C05 装配根 · 部署形态 → 适配器组合（只选实现，不写业务规则）
 *
 * 形态唯一事实源：I_delivery/I05_deploy/kinds/*.yaml（static / paas / vm / container / edge / serverless）。
 * 这里只登记「每种形态默认装配哪一类适配器」，具体引擎在 config.adapters 里改一处即可替换：
 *  - 有服务端常驻进程的形态（vm / container / paas）：本地可用 SQL 系主库、本地认证/邮件通道；
 *  - 无状态/短生命周期形态（edge / serverless）：主库走远程数据源、认证与邮件走远程通道，不假设本地文件系统；
 *  - static：无服务端进程，不装配应用根（C05 直接说明不可运行，不硬塞适配器）。
 */
import { CompositionError } from './errors.mjs';

export const DEPLOYMENT_KINDS = Object.freeze(['static', 'paas', 'vm', 'container', 'edge', 'serverless']);

const SERVER_DEFAULTS = Object.freeze({
  clock: 'system',
  ids: 'uuid',
  logger: 'json',
  store: 'sql',
  auth: 'local',
  mail: 'smtp',
});
const STATELESS_DEFAULTS = Object.freeze({
  clock: 'system',
  ids: 'uuid',
  logger: 'json',
  store: 'remote',
  auth: 'remote',
  mail: 'http',
});

const RUNTIME_REQUIRED = Object.freeze(['clock', 'ids', 'logger', 'store']);

function runtimeProfile(kind, label, defaults) {
  return Object.freeze({
    kind,
    label,
    runtime: true,
    required: RUNTIME_REQUIRED,
    defaults,
    defaultStores: Object.freeze([Object.freeze({ name: 'primary', kind: 'primary' })]),
    note: '常驻或按需启动的服务端应用根',
  });
}

export const DEPLOYMENT_PROFILES = Object.freeze({
  static: Object.freeze({
    kind: 'static',
    label: '静态托管',
    runtime: false,
    required: Object.freeze([]),
    defaults: Object.freeze({}),
    defaultStores: Object.freeze([]),
    note: '静态托管无服务端进程，不装配应用根',
  }),
  paas: runtimeProfile('paas', '托管平台', SERVER_DEFAULTS),
  vm: runtimeProfile('vm', '整机自托管', SERVER_DEFAULTS),
  container: runtimeProfile('container', '容器', SERVER_DEFAULTS),
  edge: runtimeProfile('edge', '边缘', STATELESS_DEFAULTS),
  serverless: runtimeProfile('serverless', '函数', STATELESS_DEFAULTS),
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
