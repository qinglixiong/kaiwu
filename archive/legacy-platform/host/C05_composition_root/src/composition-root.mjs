/**
 * C05 装配根 · 应用组合（唯一允许认识所有层的地方；只接线/启动/生命周期，不写业务规则）
 *
 * 契约锚：
 *  - contracts/D08_port/contracts/assembly.md：AssemblyContext = { source(collection, hint?), ids, clock, logger? }；
 *  - contracts/D08_port/contracts/multi-source.md：StoreRegistry + 路由表 + 读写分离 + 多租户 + 专用端口判空；
 *  - contracts/D08_port/contracts/runtime.md：按部署形态装真服务或代理，调用方无感知；
 *  - 部署形态唯一源：delivery/I05_deploy/kinds/*.yaml。
 *
 * 调用方式：
 *   const app = await composeApplication({
 *     deployment: 'vm',                         // static | paas | vm | container | edge | serverless
 *     adapters: {                               // 适配器目录（由 E/F 层提供，或测试用假适配器）
 *       clock:  { system: cfg => clock },
 *       ids:    { uuid: cfg => idGen },
 *       logger: { json: cfg => logger },
 *       stores: { sql: cfg => store, remote: cfg => store },   // 换引擎只换 config.adapters.store
 *       auth:   { local: cfg => authService },                 // 可选
 *       mail:   { smtp: cfg => mailSender },                   // 可选
 *     },
 *     config: {
 *       adapters: { store: 'sql' },             // 覆盖某类适配器选择（改一处即换引擎/换实现）
 *       stores: [ { name: 'primary', kind: 'primary', adapter: 'sql', engine: 'sqlite', config: {} } ],
 *       routes: { accounts: { store: 'primary' }, audit: { readStore: 'primary', writeStore: 'archive' } },
 *       allowRelations: [['primary', 'archive']],
 *       clock: {}, ids: {}, logger: {}, auth: {}, mail: {},
 *     },
 *     components: [ { name: 'worker', start, stop } ], // 额外生命周期组件（可选）
 *   });
 *   await app.start();
 *   const accounts = app.context.source('accounts'); // 只认端口，不认识具体适配器
 *   await app.stop();
 */
import { profileFor, resolveAssemblyTopology } from './deployment.mjs';
import { selectVariant, isCompatible, describeInstance, validateAssembly } from './compatibility.mjs';
import { resolveCorsPolicy } from './topology-cors.mjs';
import { createStoreRegistry, defineRoutes, createSourceResolver, createCrossStorePolicy } from './routing.mjs';
import { createLifecycle } from './lifecycle.mjs';
import { CompositionError, isCompositionError } from './errors.mjs';

function isDataSourceLike(value) {
  return value !== null && typeof value === 'object'
    && typeof value.get === 'function'
    && typeof value.list === 'function'
    && typeof value.save === 'function'
    && typeof value.remove === 'function';
}

function assertClock(value) {
  if (!value || typeof value.now !== 'function') throw new CompositionError('ADAPTER_INVALID', 'clock 适配器必须实现 now()');
  return value;
}
function assertIds(value) {
  if (!value || typeof value.newId !== 'function') throw new CompositionError('ADAPTER_INVALID', 'ids 适配器必须实现 newId()');
  return value;
}
function assertLogger(value) {
  if (!value || ['info', 'warn', 'error'].some((m) => typeof value[m] !== 'function')) {
    throw new CompositionError('ADAPTER_INVALID', 'logger 适配器必须实现 info/warn/error');
  }
  return value;
}

function lifecycleComponent(name, built) {
  if (!built || typeof built !== 'object') return { name };
  return {
    name,
    init: typeof built.init === 'function' ? built.init.bind(built) : undefined,
    start: typeof built.start === 'function' ? built.start.bind(built) : undefined,
    stop: typeof built.stop === 'function' ? built.stop.bind(built) : undefined,
    dispose: typeof built.dispose === 'function' ? built.dispose.bind(built) : undefined,
  };
}

async function buildStoreComponents({ storeSpecs, adapters, config, profile, overrides, logger }) {
  const components = [];
  const storeEntries = [];
  const storeWiring = [];
  const storeInstances = [];
  for (const spec of storeSpecs) {
  if (!spec || typeof spec !== 'object') throw new CompositionError('STORE_SPEC_INVALID', 'config.stores 每项必须是对象');
  const explicit = spec.adapter ?? (Object.prototype.hasOwnProperty.call(overrides, 'store') ? overrides.store : undefined);
  const { variant, descriptor } = selectVariant(profile, adapters.stores, explicit, { capability: 'store' });
  const engine = spec.engine ?? variant;
  const check = isCompatible(profile, { requires: descriptor.requires, engine });
  if (!check.ok) {
    throw new CompositionError('ADAPTER_INCOMPATIBLE', `store 适配器 ${variant} 不满足形态 ${profile.kind} 的运行时能力`, { variant, engine, ...check });
  }
  const built = await descriptor.factory({
    name: spec.name,
    kind: spec.kind ?? 'primary',
    engine,
    config: spec.config ?? {},
    logger,
  });
  if (built === null || typeof built !== 'object') {
    throw new CompositionError('ADAPTER_INVALID', `store 适配器 ${variant} 未返回有效实例`, { variant });
  }
  const directSource = isDataSourceLike(built);
  const source = directSource ? built : built.source;
  const ports = directSource ? {} : (built.ports ?? {});
  storeEntries.push({
    name: spec.name,
    kind: spec.kind ?? 'primary',
    engine,
    capabilities: directSource ? undefined : built.capabilities,
    source,
    ports,
  });
  storeWiring.push(Object.freeze({ name: spec.name, kind: spec.kind ?? 'primary', adapter: variant, engine }));
  storeInstances.push(describeInstance({
    port: 'store',
    kind: spec.kind ?? 'primary',
    adapter: variant,
    engine,
    requires: descriptor.requiresCaps,
    tags: descriptor.tags,
  }));
  components.push(lifecycleComponent(`store:${spec.name}`, built));
}
  return { components, storeEntries, storeWiring, storeInstances };
}

const SERVICE_PORT_KIND = Object.freeze({
  auth: 'identity-provider',
  mail: 'notifier',
  objectStorage: 'object',
  event: 'event',
});

async function buildServiceAdapters({ adapters, config, profile, overrides }) {
  const serviceComponents = [];
  const serviceInstances = [];
  const serviceBuilt = {};
  const serviceWiring = {};
  for (const cap of ['auth', 'mail', 'objectStorage', 'event']) {
  const explicit = Object.prototype.hasOwnProperty.call(overrides, cap) ? overrides[cap] : undefined;
  if (explicit === null || explicit === 'none') continue; // 显式停用该可选服务
  let picked;
  try {
    picked = selectVariant(profile, adapters[cap], explicit, { capability: cap });
  } catch (e) {
    if (explicit === undefined && isCompositionError(e) && e.code === 'ADAPTER_INCOMPATIBLE') continue;
    throw e;
  }
  const { variant, descriptor } = picked;
  const built = await descriptor.factory(config[cap] ?? {});
  const wrapped = built !== null && typeof built === 'object'
    && ('service' in built || 'init' in built || 'start' in built || 'stop' in built || 'dispose' in built);
  serviceInstances.push(describeInstance({
    port: cap,
    kind: descriptor.kind ?? SERVICE_PORT_KIND[cap],
    adapter: variant,
    engine: descriptor.engine,
    requires: descriptor.requiresCaps,
    tags: descriptor.tags,
  }));
  serviceBuilt[cap] = wrapped ? built.service : built;
  serviceWiring[cap] = variant;
  serviceComponents.push(lifecycleComponent(`service:${cap}`, wrapped ? built : null));
}

  return { serviceInstances, serviceBuilt, serviceWiring, serviceComponents };
}

export async function composeApplication(options = {}) {
  const { deployment, adapters = {}, config = {}, routes: routesOverride, components: extraComponents = [] } = options;
  const profile = profileFor(deployment);
  if (!profile.runtime) {
    throw new CompositionError('DEPLOYMENT_NOT_RUNNABLE', `${profile.label}（${profile.kind}）：${profile.note}`, { deployment: profile.kind });
  }
  if (adapters === null || typeof adapters !== 'object') throw new TypeError('adapters 必须是适配器目录对象');
  if (config === null || typeof config !== 'object') throw new TypeError('config 必须是对象');
  if (!Array.isArray(extraComponents)) throw new TypeError('components 必须是数组');
  const overrides = config.adapters && typeof config.adapters === 'object' ? config.adapters : {};
  // 装配拓扑：integrated=同进程同端口同源（页面+API+认证一起装）；separated=只装 API + CORS（前端独立产物）
  const topology = resolveAssemblyTopology(config.topology ?? 'integrated');

  // 1) 内核能力端口：Clock / IdGenerator / Logger（先装，供后续适配器使用；兼容性检查选件）
  const clockPicked = selectVariant(profile, adapters.clock, overrides.clock, { capability: 'clock' });
  const idsPicked = selectVariant(profile, adapters.ids, overrides.ids, { capability: 'ids' });
  const loggerPicked = selectVariant(profile, adapters.logger, overrides.logger, { capability: 'logger' });
  const clock = assertClock(await clockPicked.descriptor.factory(config.clock ?? {}));
  const ids = assertIds(await idsPicked.descriptor.factory(config.ids ?? {}));
  const logger = assertLogger(await loggerPicked.descriptor.factory(config.logger ?? {}));

  // 2) 多源 store：按部署形态兼容件 + config.stores 声明，逐个经适配器工厂装配
  const storeSpecs = config.stores ?? profile.defaultStores;
  if (!Array.isArray(storeSpecs) || storeSpecs.length === 0) {
    throw new CompositionError('NO_STORES', '应用至少要启用一个 store（config.stores 为空）');
  }
  const { components, storeEntries, storeWiring, storeInstances } = await buildStoreComponents({ storeSpecs, adapters, config, profile, overrides, logger });
  const registry = createStoreRegistry(storeEntries);

  // 3) 可选服务适配器（auth / mail / objectStorage / event）：缺省且无兼容件即跳过，调用方按端口判空；显式点名却缺实现/不兼容则红灯
  const { serviceInstances, serviceBuilt, serviceWiring, serviceComponents } = await buildServiceAdapters({ adapters, config, profile, overrides });
  components.push(...serviceComponents);

  // 3.1) 装配期 fail-fast：实例 requires ⊆ 载体 provides；跨端口组合规则点名校验；unknown 不放行
  validateAssembly({ profile, topology, instances: [...storeInstances, ...serviceInstances] });

  // 4) 路由表投影 + 装配上下文（只暴露 D08 AssemblyContext 约定的四件，不暴露部署开关/适配器实例）
  const compiledRoutes = defineRoutes(routesOverride ?? config.routes ?? {}, registry);
  const source = createSourceResolver({ registry, routes: compiledRoutes });
  const context = Object.freeze({ source, ids, clock, logger });
  const policy = createCrossStorePolicy({ routes: compiledRoutes, allowedRelations: config.allowRelations ?? [] });

  // 5) 生命周期：额外组件挂在适配器组件之后（启动按序、退出反序）
  for (const raw of extraComponents) components.push(raw);
  const lifecycle = createLifecycle({ name: config.name ?? `${profile.kind}-app`, components });

  return Object.freeze({
    deployment: profile.kind,
    topology,
    cors: resolveCorsPolicy(topology, { allowedOrigins: config.cors?.allowedOrigins ?? [] }),
    context,
    registry,
    routes: compiledRoutes,
    policy,
    services: Object.freeze(serviceBuilt),
    wiring: Object.freeze({
      clock: clockPicked.variant,
      ids: idsPicked.variant,
      logger: loggerPicked.variant,
      stores: Object.freeze(storeWiring),
      services: Object.freeze(serviceWiring),
    }),
    lifecycle,
    start: () => lifecycle.start(),
    stop: () => lifecycle.stop(),
    status: () => lifecycle.status(),
    isReady: () => lifecycle.isReady(),
  });
}
