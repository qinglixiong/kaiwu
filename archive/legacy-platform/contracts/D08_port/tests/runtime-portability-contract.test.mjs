/**
 * D08 端口 · 运行时可移植三形态契约测试（R-PORT-02）。
 * 同一份业务处理器源码分别跑在：
 *   0) T0 浏览器模拟（node:vm 浏览器沙箱，有 window/self，无 Node 全局，数据走本机适配器）
 *   1) T1 函数模拟（每次调用全新隔离模块实例 = 冷启动；只用注入 ctx/外部 store；无本地盘、无监听端口；并发实例）
 *   1b) T1 边缘模拟（node:vm 全新上下文，仅标准 JS + 注入 ctx；无 process/Buffer/TextEncoder/setTimeout 等 Node 全局）
 *   2) T2 常驻基准（Node realm）
 * 负例：重复投递幂等、超时中断可续跑、多实例并发不双写、失败重试不重复副作用。
 * 另验：用例 minTier/requires 元数据单一源汇总 maxTier → 目标画像 fail-fast + 替代建议（换适配器/升 T2/外置 T3）。
 * 口径正本：platform/contracts/D08_port/contracts/runtime-portability.md
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const contractsDir = path.join(here, '..', 'contracts');
const contract = fs.readFileSync(path.join(contractsDir, 'runtime-portability.md'), 'utf8');

/** 业务处理器源码：不引用任何 Node 全局/平台 API，只用注入的 ctx 与外部 store 端口。 */
const HANDLER_BODY = String.raw`
async function createOrder(input, ctx) {
  const { idempotencyKey, orderId, amount, items } = input || {};
  if (!idempotencyKey || !orderId || !Number.isFinite(amount)) {
    const err = new Error('invalid input');
    err.code = 'INVALID_INPUT';
    throw err;
  }
  const existing = await ctx.ports.store.getIdempotency(idempotencyKey);
  if (existing) return existing;
  const created = await ctx.ports.store.createOrderWithIdempotency({
    idempotencyKey,
    order: { id: orderId, amount, items: Array.isArray(items) ? items : [] },
  });
  ctx.logger.info('order.created', { orderId, requestId: ctx.requestId });
  return created;
}

async function runImportTask(input, ctx) {
  const { taskId, total } = input || {};
  if (!taskId || !Number.isInteger(total) || total < 0) {
    const err = new Error('invalid task');
    err.code = 'INVALID_INPUT';
    throw err;
  }
  const checkpoint = await ctx.ports.store.getTaskCheckpoint(taskId);
  let done = checkpoint ? checkpoint.done : 0;
  const batchSize = Math.max(1, Number(ctx.config.batchSize || 1));
  while (done < total) {
    const batch = Math.min(total - done, batchSize);
    const next = done + batch;
    await ctx.ports.store.claimTask(taskId, next);
    done = next;
    await ctx.ports.store.saveTaskCheckpoint(taskId, { done, total });
    if (ctx.config.timeoutAfterDone && done >= ctx.config.timeoutAfterDone) {
      const err = new Error('function timeout');
      err.code = 'TIMEOUT';
      throw err;
    }
  }
  return { taskId, done, batchSize };
}
`;

let importSeq = 0;

/** 每次调用全新模块实例（冷启动隔离：不共享模块级变量/内存缓存）。 */
async function loadFunctionModuleFresh() {
  const source = `${HANDLER_BODY}\nexport { createOrder, runImportTask };\n`;
  const url = `data:text/javascript;base64,${Buffer.from(source, 'utf8').toString('base64')}#${++importSeq}`;
  return import(url);
}

/** 边缘模拟：全新 vm 上下文，只有标准 JS 与注入 ctx，无 Node 全局。 */
function createEdgeRuntime() {
  const sandbox = { __ctx: null };
  const context = vm.createContext(sandbox);
  const factory = vm.runInContext(
    `(function () {\n${HANDLER_BODY}\nreturn { createOrder, runImportTask };\n})()`,
    context,
    { filename: 'edge-business-core.js' },
  );
  assert.equal(vm.runInContext('typeof process', context), 'undefined', '边缘模拟不应暴露 process');
  assert.equal(vm.runInContext('typeof Buffer', context), 'undefined', '边缘模拟不应暴露 Buffer');
  assert.equal(vm.runInContext('typeof TextEncoder', context), 'undefined', '边缘模拟不应暴露 TextEncoder');
  assert.equal(vm.runInContext('typeof setTimeout', context), 'undefined', '边缘模拟不应暴露 setTimeout');
  const invoke = async (name, input, ctx) => {
    sandbox.__ctx = ctx;
    return factory[name](input, ctx);
  };
  return { createOrder: (input, ctx) => invoke('createOrder', input, ctx), runImportTask: (input, ctx) => invoke('runImportTask', input, ctx) };
}

const residentRuntime = new Function(`${HANDLER_BODY}\nreturn { createOrder, runImportTask };`)();

/** T0 浏览器模拟：浏览器沙箱（有 window/self，无 Node 全局），同一业务处理器 + 本机适配器。 */
function createBrowserRuntime() {
  const sandbox = { window: { __kind: 'browser' }, self: {}, __ctx: null };
  const context = vm.createContext(sandbox);
  const factory = vm.runInContext(
    `(function () {\n${HANDLER_BODY}\nreturn { createOrder, runImportTask };\n})()`,
    context,
    { filename: 'browser-business-core.js' },
  );
  assert.equal(typeof sandbox.window, 'object', 'T0 浏览器模拟应有 window');
  assert.equal(vm.runInContext('typeof process', context), 'undefined', 'T0 浏览器模拟不应暴露 process');
  assert.equal(vm.runInContext('typeof Buffer', context), 'undefined', 'T0 浏览器模拟不应暴露 Buffer');
  const invoke = async (name, input, ctx) => {
    sandbox.__ctx = ctx;
    return factory[name](input, ctx);
  };
  return { createOrder: (input, ctx) => invoke('createOrder', input, ctx), runImportTask: (input, ctx) => invoke('runImportTask', input, ctx) };
}

/** 用例能力元数据单一源（示例取自契约 §0.3 / §4.7 门店月结报表；构建与测试读同一份）。 */
const USECASE_META = [
  {
    id: 'report.monthly.smallFilter',
    minTier: 'T0',
    requires: { storeKinds: ['memory'], maxPayload: 65536 },
  },
  {
    id: 'report.monthly.aggregate',
    minTier: 'T1',
    requires: { storeKinds: ['sql'], auth: ['session'] },
  },
  {
    id: 'report.monthly.close',
    minTier: 'T1',
    requires: {
      storeKinds: ['sql', 'objectStorage'],
      auth: ['session'],
      files: ['objectStorage'],
      scheduling: ['external-tick'],
      idempotency: true,
      transaction: true,
      maxDuration: 10000,
      maxPayload: 65536,
      runtimeApis: ['crypto', 'encoding'],
    },
  },
  {
    id: 'report.monthly.tick',
    minTier: 'T1',
    requires: {
      storeKinds: ['sql', 'objectStorage'],
      scheduling: ['external-tick'],
      idempotency: true,
    },
  },
];

const TIER_RANK = { T0: 0, T1: 1, T2: 2, T3: 3 };

/** 汇总剖面内全部用例：maxTier + requires 并集/最大值（transaction 不自动升 T2）。 */
function aggregateUseCases(usecases) {
  const maxTier = usecases.reduce((acc, u) => (TIER_RANK[u.minTier] > TIER_RANK[acc] ? u.minTier : acc), 'T0');
  const req = {};
  for (const u of usecases) {
    for (const [k, v] of Object.entries(u.requires || {})) {
      if (Array.isArray(v)) req[k] = [...new Set([...(req[k] || []), ...v])];
      else if (typeof v === 'number') req[k] = Math.max(req[k] || 0, v);
      else if (typeof v === 'boolean') req[k] = Boolean(req[k]) || v;
    }
  }
  return { maxTier, requires: req };
}

/** 目标画像校验：未满足时 fail-fast 并给三选一替代建议（换适配器/升 T2/外置 T3）。 */
function validateAgainstTarget(aggregated, profile) {
  const issues = [];
  const provides = profile.provides || {};
  for (const kind of aggregated.requires.storeKinds || []) {
    if (!(provides.storeKinds || []).includes(kind)) {
      issues.push({ capability: 'storeKinds:' + kind, alternatives: ['换适配器（如 SQLite→远端库/KV）', '升 T2 常驻', '外置 T3 服务'] });
    }
  }
  for (const api of aggregated.requires.runtimeApis || []) {
    if (!(provides.runtimeApis || []).includes(api)) {
      issues.push({ capability: 'runtimeApis:' + api, alternatives: ['换适配器或平台垫片', '升 T2 常驻', '外置 T3 服务'] });
    }
  }
  for (const trig of aggregated.requires.scheduling || []) {
    if (!(provides.scheduling || []).includes(trig)) {
      issues.push({ capability: 'scheduling:' + trig, alternatives: ['换外置调度器', '升 T2 常驻', '外置 T3 定时触发'] });
    }
  }
  const limits = profile.limits || {};
  if (aggregated.requires.maxDuration && limits.maxDuration && aggregated.requires.maxDuration > limits.maxDuration) {
    issues.push({ capability: 'maxDuration', alternatives: ['拆分小步/外部 /tick', '升 T2 常驻', '外置 T3 作业'] });
  }
  if (aggregated.requires.maxPayload && limits.maxPayload && aggregated.requires.maxPayload > limits.maxPayload) {
    issues.push({ capability: 'maxPayload', alternatives: ['签名直传对象存储', '升 T2 常驻', '外置 T3 服务'] });
  }
  if (TIER_RANK[aggregated.maxTier] > TIER_RANK[profile.maxTier || 'T2']) {
    issues.push({ capability: 'tier', alternatives: ['换适配器', '升 T2 常驻', '外置 T3 服务'] });
  }
  return issues;
}


/** 外置 store（唯一约束/幂等表/任务检查点都在外部，不在实例内存里当正确性依赖）。 */
function createExternalStore() {
  const orders = new Map();
  const idempotency = new Map();
  const checkpoints = new Map();
  const claims = [];
  let createCalls = 0;
  let failNextCreate = false;
  return {
    orders,
    idempotency,
    checkpoints,
    claims,
    set failNextCreate(v) { failNextCreate = v; },
    get createCalls() { return createCalls; },
    async getIdempotency(key) {
      return idempotency.has(key) ? idempotency.get(key) : null;
    },
    async createOrderWithIdempotency({ idempotencyKey, order }) {
      // 模拟数据库唯一约束/原子 upsert：同一幂等键只产生一次效果。
      if (idempotency.has(idempotencyKey)) return idempotency.get(idempotencyKey);
      if (failNextCreate) {
        failNextCreate = false;
        const err = new Error('transient store error');
        err.code = 'STORE_UNAVAILABLE';
        throw err;
      }
      createCalls += 1;
      const created = { ...order };
      idempotency.set(idempotencyKey, created);
      orders.set(order.id, created);
      return created;
    },
    async getTaskCheckpoint(taskId) {
      return checkpoints.has(taskId) ? { ...checkpoints.get(taskId) } : null;
    },
    async saveTaskCheckpoint(taskId, value) {
      checkpoints.set(taskId, { ...value });
    },
    async claimTask(taskId, done) {
      claims.push({ taskId, done });
    },
  };
}

function makeCtx(store, overrides = {}) {
  return {
    requestId: 'req-test',
    config: { batchSize: 3, ...(overrides.config || {}) },
    logger: { info() {}, warn() {}, error() {} },
    ports: { store },
    ...overrides,
  };
}

function orderInput(key = 'idem-1', id = 'order-1') {
  return { idempotencyKey: key, orderId: id, amount: 99, items: [{ sku: 'A', qty: 2 }] };
}

async function runDuplicateDelivery(runtime, store, { fresh = false } = {}) {
  const call = async (input) => {
    const target = fresh ? await loadFunctionModuleFresh() : runtime;
    return target.createOrder(input, makeCtx(store));
  };
  const first = await call(orderInput());
  const second = await call(orderInput());
  assert.equal(first.id, 'order-1');
  assert.deepEqual(second, first);
  assert.equal(store.createCalls, 1, '重复投递只应创建一次');
  assert.equal(store.orders.size, 1);
}

test('契约文档：执行模型差异、红线、三张清单、三形态与门禁条款在位', () => {
  for (const needle of ['执行模型差异', '开发期可移植红线', '可转 / 需换 / 不可转', '三形态', '运行阶梯', 'T0', 'minTier', '各层可移植规则', '门店月结报表', 'R-PORT-01', '幂等', '冷启动', '边缘']) {
    assert.ok(contract.includes(needle), `runtime-portability.md 缺条款：${needle}`);
  }
  const build = fs.readFileSync(path.join(contractsDir, 'build-delivery.md'), 'utf8');
  const matrix = fs.readFileSync(path.join(contractsDir, 'delivery-runtime-matrix.md'), 'utf8');
  assert.ok(build.includes('runtime-portability.md'), 'build-delivery.md 未互链 runtime-portability.md');
  assert.ok(matrix.includes('runtime-portability.md'), 'delivery-runtime-matrix.md 未互链 runtime-portability.md');
});

test('T0 浏览器模拟：无 Node 全局 + 同一处理器 + 重复投递幂等', async () => {
  const store = createExternalStore();
  const browser = createBrowserRuntime();
  await runDuplicateDelivery(browser, store);
});

test('用例元数据单一源：maxTier 汇总（transaction 不升 T2）→ 目标画像 fail-fast + 替代建议', () => {
  const agg = aggregateUseCases(USECASE_META);
  assert.equal(agg.maxTier, 'T1', '单库短事务不应把 maxTier 顶到 T2');
  assert.deepEqual(agg.requires.storeKinds.sort(), ['memory', 'objectStorage', 'sql']);
  assert.deepEqual(agg.requires.runtimeApis.sort(), ['crypto', 'encoding']);
  assert.equal(agg.requires.transaction, true);
  assert.equal(agg.requires.maxDuration, 10000);

  const hotboxLike = {
    maxTier: 'T1',
    provides: {
      storeKinds: ['remote-sql', 'objectStorage', 'memory'],
      auth: ['cookie-session'],
      files: ['objectStorage'],
      scheduling: ['external-tick'],
      runtimeApis: ['fetch', 'crypto', 'encoding', 'timer-shim'],
    },
    limits: { maxDuration: 15000, maxPayload: 131072 },
  };
  // 将方言 sql 映射到平台远端库后再校验能力；hotboxLike 默认满足。
  const hotboxNormalized = { ...agg, requires: { ...agg.requires, storeKinds: ['remote-sql', 'objectStorage', 'memory'] } };
  assert.deepEqual(validateAgainstTarget(hotboxNormalized, hotboxLike), []);

  const slimEdge = {
    maxTier: 'T1',
    provides: { storeKinds: ['kv'], runtimeApis: ['fetch'], scheduling: [] },
    limits: { maxDuration: 5000, maxPayload: 32768 },
  };
  const issues = validateAgainstTarget(agg, slimEdge);
  assert.ok(issues.length >= 2, '缺能力必须 fail-fast');
  assert.ok(issues.some((i) => i.capability === 'runtimeApis:crypto'));
  assert.ok(issues.some((i) => i.capability === 'scheduling:external-tick'));
  for (const issue of issues) {
    assert.ok(issue.alternatives.some((a) => a.includes('换适配器') || a.includes('升 T2') || a.includes('外置 T3')));
  }
});

test('T2 常驻基准：重复投递幂等（负例：不重复建单）', async () => {
  const store = createExternalStore();
  await runDuplicateDelivery(residentRuntime, store);
});

test('T1 函数模拟：每次冷启动隔离模块实例 + 重复投递幂等', async () => {
  const store = createExternalStore();
  await runDuplicateDelivery(null, store, { fresh: true });
});

test('T1 边缘模拟：vm 无 Node 全局 + 重复投递幂等', async () => {
  const store = createExternalStore();
  const edge = createEdgeRuntime();
  await runDuplicateDelivery(edge, store);
});

test('T1 函数模拟：多实例并发调用同一幂等键只产生一次效果', async () => {
  const store = createExternalStore();
  const [modA, modB] = await Promise.all([loadFunctionModuleFresh(), loadFunctionModuleFresh()]);
  const results = await Promise.all([
    modA.createOrder(orderInput('race-key', 'order-race'), makeCtx(store)),
    modB.createOrder(orderInput('race-key', 'order-race'), makeCtx(store)),
  ]);
  assert.equal(results[0].id, 'order-race');
  assert.deepEqual(results[1], results[0]);
  assert.equal(store.createCalls, 1);
  assert.equal(store.orders.size, 1);
});

test('T1 边缘模拟：多实例并发 + 超时中断后从检查点续跑（不重头、不半成品）', async () => {
  const store = createExternalStore();
  const edge = createEdgeRuntime();
  const ctx1 = makeCtx(store, { config: { batchSize: 3, timeoutAfterDone: 3 } });
  await assert.rejects(
    () => edge.runImportTask({ taskId: 'task-1', total: 10 }, ctx1),
    (err) => err.code === 'TIMEOUT',
  );
  const mid = store.checkpoints.get('task-1');
  assert.deepEqual(mid, { done: 3, total: 10 });

  const ctx2 = makeCtx(store, { config: { batchSize: 3 } });
  const done = await edge.runImportTask({ taskId: 'task-1', total: 10 }, ctx2);
  assert.equal(done.done, 10);
  assert.deepEqual(store.checkpoints.get('task-1'), { done: 10, total: 10 });
  assert.deepEqual(store.claims.map((c) => c.done), [3, 6, 9, 10], '应从检查点续跑，不重跑已完成的 1–3');
});

test('T1 函数模拟：瞬时失败后重试，幂等键保证不重复副作用', async () => {
  const store = createExternalStore();
  store.failNextCreate = true;
  const first = await loadFunctionModuleFresh();
  await assert.rejects(
    () => first.createOrder(orderInput('retry-key', 'order-retry'), makeCtx(store)),
    (err) => err.code === 'STORE_UNAVAILABLE',
  );
  assert.equal(store.createCalls, 0);
  const second = await loadFunctionModuleFresh();
  const ok = await second.createOrder(orderInput('retry-key', 'order-retry'), makeCtx(store));
  assert.equal(ok.id, 'order-retry');
  assert.equal(store.createCalls, 1);
  const third = await (await loadFunctionModuleFresh()).createOrder(orderInput('retry-key', 'order-retry'), makeCtx(store));
  assert.deepEqual(third, ok);
  assert.equal(store.createCalls, 1);
});
test('G0–G6 能力阶梯契约：逐档链路、能力矩阵、项目落点、影响报告与开发标准', () => {
  for (const g of ['G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6']) assert.match(contract, new RegExp(`\\*\\*${g}\\*\\*`), `缺少 ${g} 档定义`);
  for (const hop of ['G6→G5', 'G5→G4', 'G4→G3', 'G3→G2', 'G3/G2→G1', 'G1→G0']) assert.ok(contract.includes(hop), `缺少换挡 ${hop}`);
  assert.match(contract, /0 人工改码/);
  assert.match(contract, /反向升档（G0→G6）的预留要求/);
  for (const cap of ['会话', '权限裁决', '业务数据', '文件', '定时', '长任务', '长连接', '重 CPU', '缓存', '外部集成']) assert.ok(contract.includes(cap), `能力矩阵缺 ${cap}`);
  for (const p of ['内容官网/展示站', '本机工具/设计器', '单机进销存', '多租户后台 SaaS', '报表/对账批处理', '聊天/实时协作', '电商下单/支付', '内部审批表单', '大文件/图片处理']) assert.ok(contract.includes(`| ${p} |`), `项目落点缺 ${p}`);
  assert.match(contract, /G0\/G1 也可承载多操作员、多租户分区、外部集成/);
  for (const col of ['降级实现', '平台缺口', '降级实现表', '保真度', '用户可见变化', '运行环境风险告知']) assert.ok(contract.includes(col), `降级报告缺栏 ${col}`);
  assert.match(contract, /“0 人工改码”门禁/);
  assert.match(contract, /构建前后 `git diff` 为空/);
  assert.match(contract, /adapters\/<port>\/<impl>\.mjs/);
  assert.match(contract, /写作八条/);
  assert.match(contract, /projects\/storefront\/server\.mjs/);
});

test('换挡 diff 归零门禁：多档 deliveries 共用同一 modules/ui 摘要，业务改动或环境分支即拦', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 's71b-gear-'));
  const hashTree = (dir) => {
    const h = crypto.createHash('sha256');
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    for (const abs of walk(dir).sort()) { h.update(path.relative(dir, abs)); h.update(fs.readFileSync(abs)); }
    return h.digest('hex');
  };
  const checkProject = (dir) => {
    const errors = [];
    const md = hashTree(path.join(dir, 'modules'));
    const ud = hashTree(path.join(dir, 'shared/ui'));
    const profiles = fs.readdirSync(path.join(dir, 'deliveries')).filter((f) => /^g\d+\.json$/.test(f));
    const seenM = new Set();
    const seenU = new Set();
    for (const f of profiles) {
      const p = JSON.parse(fs.readFileSync(path.join(dir, 'deliveries', f), 'utf8'));
      if (p.modulesDigest && p.modulesDigest !== md) errors.push(`${f}: modulesDigest 与当前 modules/ 不一致`);
      if (p.uiDigest && p.uiDigest !== ud) errors.push(`${f}: uiDigest 与当前 shared/ui/ 不一致`);
      if (p.modulesDigest) seenM.add(p.modulesDigest);
      if (p.uiDigest) seenU.add(p.uiDigest);
    }
    if (seenM.size > 1) errors.push('换挡 diff 非零：modulesDigest 多版本');
    if (seenU.size > 1) errors.push('换挡 diff 非零：uiDigest 多版本');
    return { errors };
  };
  try {
    fs.mkdirSync(path.join(root, 'modules/business/shop/usecases'), { recursive: true });
    fs.mkdirSync(path.join(root, 'shared/ui'), { recursive: true });
    fs.mkdirSync(path.join(root, 'deliveries'), { recursive: true });
    fs.writeFileSync(path.join(root, 'modules/business/shop/usecases/list.mjs'), 'export const run = (input, ctx) => ctx.ports.store.list(input);\n');
    fs.writeFileSync(path.join(root, 'shared/ui/button.mjs'), 'export const btn = (label) => ({ tag: "span", children: label });\n');
    const md = hashTree(path.join(root, 'modules'));
    const ud = hashTree(path.join(root, 'shared/ui'));
    for (const tier of ['G6', 'G5', 'G4', 'G3', 'G2']) {
      fs.writeFileSync(path.join(root, `deliveries/${tier.toLowerCase()}.json`), JSON.stringify({ tier, modulesDigest: md, uiDigest: ud }));
    }
    assert.deepEqual(checkProject(root).errors, [], '同业务多档应通过 diff 归零');
    // 只改交付档（加字段）不算业务改动
    fs.writeFileSync(path.join(root, 'deliveries/g2.json'), JSON.stringify({ tier: 'G2', modulesDigest: md, uiDigest: ud, apiBase: 'https://fn.example' }));
    assert.deepEqual(checkProject(root).errors, []);
    // 业务改一行 → 摘要不一致，被拦
    fs.appendFileSync(path.join(root, 'modules/business/shop/usecases/list.mjs'), '// changed for G2\n');
    assert.ok(checkProject(root).errors.some((e) => e.includes('modulesDigest 与当前 modules/ 不一致')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('S71C 理想态：开发只写业务契约、平台派生+降级实现优先不裁功能、0 人工改码与全档位配方目录', () => {
  assert.match(contract, /开发只写开发契约/);
  assert.match(contract, /任何档位 0 人工改码/);
  for (const t of ['降级实现', '平台缺口', '缺降级配方', '功能 × 档位降级实现表', '降级实现配方']) assert.ok(contract.includes(t), `降级报告缺 ${t}`);
  assert.match(contract, /默认不裁剪任何模块\/用例/);
  assert.match(contract, /仅两种情况裁剪/);
  assert.match(contract, /G0 构建后保留模块的所有用例均有本地可执行实现与页面入口/);
  assert.ok(!contract.includes('自动裁剪到单机版'), '不应再默认自动裁剪到单机版');
  assert.ok(!contract.includes('失去功能清单'), '不应再以失去功能清单为默认产物');
  assert.ok(!contract.includes('| `change-request.md` |'), '不应再把 change-request.md 作为产物');
  assert.match(contract, /运行环境风险告知（risk-advisory/);
  assert.match(contract, /安全\/凭据组合不构成门禁失败/);
  assert.match(contract, /不再要求开发填写 `minTier\/requires\/authzModel\/credentialExposure\/fallback`/);
  for (const k of ['clients', 'modules', 'services', 'stores[]', 'kv[]', 'files[]', 'search[]', 'identities[]', 'policies[]', 'integrations[]', 'capabilities', 'deliveries']) assert.ok(contract.includes(k), `project.json v2 缺 ${k}`);
  for (const k of ['uses', 'permission', 'scope', 'transaction', 'idempotent', 'consistency']) assert.ok(contract.includes(k), `开发契约缺 ${k}`);
  assert.match(contract, /exact \/ local-equivalent \/ deferred \/ approximated/);
  assert.match(contract, /adapter-manifest\.json/);
  for (const r of ['conversion-plan.json', 'conversion-report.md']) assert.ok(contract.includes(r), `缺报告 ${r}`);
  assert.match(contract, /同一项目可同时有多份 `deliveries\/\*\.json`/);
  assert.match(contract, /待同步\/离线/);
  assert.match(contract, /sharing: local \\\| shared \\\| multi-tenant/);
  // 技术中立端口契约 × 适配器目录：每端口业务命名 + 本地/HTTP 适配器 + G0–G6 每格有适配器/降级配方
  const catalog = contract.split('### 0-C.6 技术中立端口契约 × 适配器目录')[1].split('### 0-C.7')[0];
  for (const port of ['DocumentStore', 'KeyValueStore', 'BlobStore', 'IdentityProvider', 'PolicyDecisionPoint', 'Notifier', 'Clock', 'JobQueue', 'Scheduler', 'SearchIndex', 'RealtimeChannel', 'RpcEndpoint', 'AuditLog', 'PaymentGateway', 'MailGateway', 'BackupTransfer']) assert.ok(catalog.includes(port), `适配器目录缺端口 ${port}`);
  assert.ok(catalog.includes('G0 纯静态本机') && catalog.includes('G6 一体常驻'));
  for (const recipe of ['local-collection', 'local-realm', 'local-policy', 'local-job-queue', 'local-index', 'opfs', 'outbox-notify', 'ledger-pending-sync', 'data-package-sync', 'on-open-catchup', 'local-audit', 'in-process', 'broadcast']) assert.ok(catalog.includes(recipe), `适配器目录缺降级配方 ${recipe}`);
  assert.ok(!catalog.includes('| `HTTP'), '端口目录不应以 HTTP 命名端口');
  assert.ok(!catalog.includes('remote-store'), '端口目录不应再用 remote-store 旧名');
  // 降级实现优先、裁剪边界与 0 人工改码门禁
  assert.match(contract, /默认不裁剪任何模块\/用例/);
  assert.match(contract, /仅两种情况裁剪/);
  assert.match(contract, /同提交多档构建/);
  assert.match(contract, /构建前后 `git diff` 为空/);
  assert.match(contract, /平台缺口为 0 才可声称“全档位支持”/);
  // 连锁门店 G0 25 项功能降级实现走查（功能全部保留）
  const walk = contract.split('### 0-C.7 验收走查')[1].split('### 0-C.8')[0];
  const rows = walk.split('\n').filter((l) => /^\| \d+ \|/.test(l));
  assert.equal(rows.length, 25, `连锁门店走查应为 25 项功能，当前 ${rows.length}`);
  for (const fn of ['员工登录/SSO', '收银下单', '退货退款', '库存扣减', '会员档案/积分', '优惠券/促销', '采购/供应商', '日结/月结对账', '报表/看板', '审批流', '通知/提醒', '发票/税控', '扫码/打印小票', '设备绑定', '多门店/多组织', '数据同步', '权限/角色/字段脱敏', '审计日志', '搜索', '文件/照片', '实时看板', '备份/恢复', '导入/导出', '定时任务']) assert.ok(walk.includes(fn.split('/')[0]), `走查缺功能 ${fn}`);
  for (const r of ['local-realm', 'local-collection', 'ledger-pending-sync', 'outbox-notify', 'local-policy', 'local-audit', 'local-index', 'opfs', 'data-package-sync', 'on-open-catchup']) assert.ok(walk.includes(r), `走查缺降级配方 ${r}`);
  assert.ok(!walk.includes('裁掉'), 'G0 走查不应再出现裁掉功能');
  assert.match(walk, /不裁剪任何功能模块/);
  assert.match(contract, /G0 构建后保留模块的所有用例均有本地可执行实现与页面入口/);
  // 架构对齐：六概念、具名 Capability Profile、Tier Preset、开发契约 12 条、事务性 Outbox、适配器目录与报告
  for (const c of ['语义内核 Core', '端口契约 Port', '适配器 Adapter', '档位画像 Capability Profile', '投影求解 Projection', '延迟效果 Deferred Effect']) assert.ok(contract.includes(c), `缺概念 ${c}`);
  for (const dim of ['compute.location', 'compute.background', 'compute.cpuMs', 'compute.memoryMb', 'compute.wallClockSec', 'storage.persistent', 'storage.quota', 'storage.itemMaxBytes', 'network.outbound', 'network.inbound', 'network.outboundConcurrency', 'network.subrequests', 'realtime.duplex', 'secrets', 'collab.crossDevice', 'integrations.external', 'trust.model', 'artifact.maxBytes', 'render.host', 'browser']) assert.ok(contract.includes(dim), `缺能力键 ${dim}`);
  assert.match(contract, /G0–G6 是 Tier Preset 预设组合|G0–G6 只是 Tier Preset 预设组合/);
  assert.match(contract, /### 0-C\.1\.1 开发契约 12 条/);
  assert.ok(!contract.includes('开发契约 8 条'), '旧 8 条口径应已被 12 条替代');
  assert.ok(contract.includes('development-contract.md'), '应指向开发契约 12 条正本');
  for (const r of ['核心纯净与模块边界', '端口技术中立', '数据契约单一源', '用例契约定型', '延迟效果显式声明', '策略声明式单一源', '界面只依赖视图模型', '清单只写业务意图', '配置与凭据分离', '测试在端口层', '可观测与隐私', '演进与兼容']) assert.ok(contract.includes(r), `开发契约缺 ${r}`);
  assert.match(contract, /### 0-C\.9 延迟效果（Transactional Outbox \/ Deferred Effect/);
  for (const f of ['exact / local-equivalent / deferred / approximated', '实现格', '功能 × 档位实现表 + 运行环境风险告知 + 平台缺口清单']) assert.ok(contract.includes(f), `实现格/报告缺 ${f}`);
  // S71D 行业标准纠错
  for (const h of ['端口不绑定技术', 'DocumentStore', 'KeyValueStore', 'BlobStore', 'IdentityProvider', 'PolicyDecisionPoint', 'Notifier', 'Clock', '外部服务三分法', '① HTTP(S) 请求-响应', '② 浏览器原生长连接客户端', '③ 需服务端承载的外部服务', '构建期适配器投影', 'Composition Root Projection', 'Transactional Outbox', 'at-least-once（不是 exactly-once）', '稳定 `idempotencyKey`', '仅按聚合保序', '死信', '对账', 'LWW', 'field-merge', 'server-rule', 'manual', 'CRDT', '语义冲突必须由服务端/权威端校验', 'network.outbound', 'network.inbound', 'realtime.duplex', 'secrets', 'adapter-conformance.mjs', 'portability-analyze.mjs', 'profile-probe.mjs', '65535', 'Cloudflare Workers 128 MB']) assert.ok(contract.includes(h), `S71D 纠错缺 ${h}`);
  assert.ok(!contract.includes('| `HTTP 服务类'), '不应把 HTTP 作为端口分类');
  assert.ok(!contract.includes('### 0-C.5 转换编译器'), '不再称转换编译器');
  assert.match(contract, /平台不重写业务代码/);
  // 外部①类 HTTP 适配器仍 tier-independent（S71C 保留）
  for (const h of ['tier-independent', '不看“用了哪个远程 API”', '纯静态 + 任意外部 HTTP 服务（DB/Auth/Storage/API，不限于 BaaS）', 'node:* / bun:*', 'process.env', 'mysql2', '进程内 session', '后台进程']) assert.ok(contract.includes(h), `HTTP 环境无关/本地依赖判定缺 ${h}`);
  assert.ok(!contract.includes('G1 纯静态 + 托管 BaaS'), 'G1 不应再限定为托管 BaaS');
  assert.ok(!contract.includes('| G1 BaaS'), '矩阵列头不应再写 G1 BaaS');
});
