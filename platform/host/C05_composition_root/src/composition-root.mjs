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
import { profileFor } from './deployment.mjs';
import { createStoreRegistry, defineRoutes, createSourceResolver, createCrossStorePolicy } from './routing.mjs';
import { createLifecycle } from './lifecycle.mjs';
import { CompositionError } from './errors.mjs';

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

function factoryOf(adapters, capability, variant) {
  const group = adapters?.[capability];
  const factory = group?.[variant];
  if (typeof factory !== 'function') {
    throw new CompositionError('ADAPTER_MISSING', `缺少适配器：${capability}/${String(variant)}`, { capability, variant });
  }
  return factory;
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

async function buildStoreComponents({ storeSpecs, adapters, config, select, logger }) {
  const components = [];
  const storeEntries = [];
  const storeWiring = [];
  for (const spec of storeSpecs) {
  if (!spec || typeof spec !== 'object') throw new CompositionError('STORE_SPEC_INVALID', 'config.stores 每项必须是对象');
  const variant = spec.adapter ?? select('store');
  const engine = spec.engine ?? variant;
  const factory = factoryOf(adapters, 'stores', variant);
  const built = await factory({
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
  components.push(lifecycleComponent(`store:${spec.name}`, built));
}
  return { components, storeEntries, storeWiring };
}

async function buildServiceAdapters({ adapters, config, select, overrides }) {
  const serviceComponents = [];
const serviceInstances = {};
const serviceWiring = {};
for (const cap of ['auth', 'mail']) {
  const variant = select(cap);
  if (!variant || variant === 'none') continue;
  const explicit = Object.prototype.hasOwnProperty.call(overrides, cap);
  const factory = adapters?.[cap]?.[variant];
  if (typeof factory !== 'function') {
    if (explicit) throw new CompositionError('ADAPTER_MISSING', `缺少适配器：${cap}/${String(variant)}`, { capability: cap, variant });
    continue;
  }
  const built = await factory(config[cap] ?? {});
  const wrapped = built !== null && typeof built === 'object'
    && ('service' in built || 'init' in built || 'start' in built || 'stop' in built || 'dispose' in built);
  serviceInstances[cap] = wrapped ? built.service : built;
  serviceWiring[cap] = variant;
  serviceComponents.push(lifecycleComponent(`service:${cap}`, wrapped ? built : null));
}

  return { serviceInstances, serviceWiring, serviceComponents };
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
  const select = (cap) => (Object.prototype.hasOwnProperty.call(overrides, cap) ? overrides[cap] : profile.defaults[cap]);

  // 1) 内核能力端口：Clock / IdGenerator / Logger（先装，供后续适配器使用）
  const clockVariant = select('clock');
  const idsVariant = select('ids');
  const loggerVariant = select('logger');
  const clock = assertClock(await factoryOf(adapters, 'clock', clockVariant)(config.clock ?? {}));
  const ids = assertIds(await factoryOf(adapters, 'ids', idsVariant)(config.ids ?? {}));
  const logger = assertLogger(await factoryOf(adapters, 'logger', loggerVariant)(config.logger ?? {}));

  // 2) 多源 store：按部署形态默认 + config.stores 声明，逐个经适配器工厂装配
  const storeSpecs = config.stores ?? profile.defaultStores;
  if (!Array.isArray(storeSpecs) || storeSpecs.length === 0) {
    throw new CompositionError('NO_STORES', '应用至少要启用一个 store（config.stores 为空）');
  }
  const { components, storeEntries, storeWiring } = await buildStoreComponents({ storeSpecs, adapters, config, select, logger });
  const registry = createStoreRegistry(storeEntries);

  // 3) 可选服务适配器（auth / mail）：缺席即跳过，调用方按端口判空；显式点名却缺实现则红灯
  const { serviceInstances, serviceWiring, serviceComponents } = await buildServiceAdapters({ adapters, config, select, overrides });
  components.push(...serviceComponents);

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
    context,
    registry,
    routes: compiledRoutes,
    policy,
    services: Object.freeze({ ...serviceInstances }),
    wiring: Object.freeze({
      clock: clockVariant,
      ids: idsVariant,
      logger: loggerVariant,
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
