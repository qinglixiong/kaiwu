/**
 * 部署形态冒烟：形态画像（C05 deployment.mjs）与形态模板（delivery/I05_deploy/kinds/*.yaml）
 * 对齐，并按「形态 provides ⊇ 适配器 requires、引擎不在 forbiddenEngines」的兼容性口径选件。
 * 不写死 kind→适配器绑定：平台只决定运行时给了什么能力，数据存哪/谁来认证由兼容件与配置选。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEPLOYMENT_KINDS,
  DEPLOYMENT_PROFILES,
  profileFor,
  TOPOLOGY_KINDS,
  TOPOLOGY_PROFILES,
  topologyFor,
  resolveAssemblyTopology,
} from '../src/deployment.mjs';
import {
  isCompatible,
  eligibleVariants,
  selectVariant,
  CAPABILITY_KEYS,
  capabilitiesOf,
  instanceCompatible,
  checkCombination,
  validateAssembly,
} from '../src/compatibility.mjs';
import { resolveCorsPolicy, evaluateOrigin, corsHeaders, handlePreflight } from '../src/topology-cors.mjs';
import { composeApplication } from '../src/composition-root.mjs';
import { CompositionError } from '../src/errors.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../..');
const kindsDir = path.join(repoRoot, 'platform/delivery/I05_deploy/kinds');

function readKindYaml(kind) {
  const text = fs.readFileSync(path.join(kindsDir, `${kind}.yaml`), 'utf8');
  const kv = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^([a-z_]+):\s*(.*)$/);
    if (m) kv[m[1]] = m[2].trim();
  }
  return kv;
}

const kindFiles = fs.readdirSync(kindsDir).filter((n) => n.endsWith('.yaml')).map((n) => n.replace(/\.yaml$/, ''));

test('六形态与 kinds/*.yaml 一一对应：名字集合一致，画像标签与模板 label 对齐', () => {
  assert.deepEqual([...DEPLOYMENT_KINDS].sort(), [...kindFiles].sort(), 'DEPLOYMENT_KINDS 必须等于 kinds 目录模板集合');
  for (const kind of DEPLOYMENT_KINDS) {
    const yaml = readKindYaml(kind);
    const profile = DEPLOYMENT_PROFILES[kind];
    assert.ok(profile, `画像缺形态 ${kind}`);
    assert.equal(yaml.name, kind, `kinds/${kind}.yaml name 必须是 ${kind}`);
    assert.equal(profile.label, yaml.label, `${kind} 画像 label 与模板 label 一致`);
  }
});

test('static：无服务端进程，不装配应用根，无默认 store 与能力承诺', () => {
  const profile = profileFor('static');
  assert.equal(profile.runtime, false);
  assert.equal(profile.persistent, false);
  assert.equal(profile.localState, false);
  assert.deepEqual(profile.provides, []);
  assert.deepEqual(profile.defaultStores, []);
});

test('常驻 Node 形态（paas/vm/container）：跨请求常驻，可承载本地文件/SQL 与本地认证', () => {
  for (const kind of ['paas', 'vm', 'container']) {
    const profile = profileFor(kind);
    assert.equal(profile.runtime, true);
    assert.equal(profile.persistent, true);
    assert.equal(profile.localState, true);
    for (const token of ['node-runtime', 'persistent-process', 'local-fs', 'sqlite', 'network']) {
      assert.ok(profile.provides.includes(token), `${kind} 提供 ${token}`);
    }
    assert.deepEqual(profile.forbiddenEngines, []);
  }
});

test('edge：请求级无状态，禁 node:sqlite / 文件 SQL 引擎', () => {
  const profile = profileFor('edge');
  assert.equal(profile.runtime, true);
  assert.equal(profile.persistent, false);
  assert.equal(profile.localState, false);
  assert.ok(profile.provides.includes('edge-isolate'));
  assert.ok(profile.provides.includes('request-scoped'));
  assert.ok(profile.provides.includes('network'));
  assert.deepEqual(profile.forbiddenEngines, ['sqlite']);
});

test('serverless：函数入口（handler）形态，请求级无状态；适配器按兼容性选用，不预设远程绑定', () => {
  const profile = profileFor('serverless');
  assert.equal(profile.runtime, true);
  assert.equal(profile.persistent, false);
  assert.equal(profile.localState, false);
  assert.ok(profile.provides.includes('function-handler'));
  assert.ok(profile.provides.includes('request-scoped'));
  assert.ok(profile.provides.includes('network'));
  assert.deepEqual(profile.forbiddenEngines, []);
});

test('兼容性选件：需要 sqlite/local-fs 的件只在常驻形态合格；需要 network 的件在各运行形态合格', () => {
  const localSql = { requires: ['sqlite'] };
  const localAuth = { requires: ['local-fs'] };
  const remote = { requires: ['network'] };

  for (const kind of ['paas', 'vm', 'container']) {
    const profile = profileFor(kind);
    assert.equal(isCompatible(profile, localSql).ok, true);
    assert.equal(isCompatible(profile, localAuth).ok, true);
    assert.equal(isCompatible(profile, remote).ok, true);
  }
  for (const kind of ['edge', 'serverless']) {
    const profile = profileFor(kind);
    assert.equal(isCompatible(profile, localSql).ok, false, `${kind} 不提供 sqlite 能力`);
    assert.equal(isCompatible(profile, localAuth).ok, false, `${kind} 不提供本地文件系统`);
    assert.equal(isCompatible(profile, remote).ok, true, `${kind} 可出站调用远程服务`);
  }
});

test('兼容性选件：edge 即使能力满足也禁 sqlite 引擎；远程件不受引擎禁令影响', () => {
  const edge = profileFor('edge');
  assert.equal(isCompatible(edge, { requires: ['network'], engine: 'sqlite' }).ok, false, 'edge 禁 sqlite 引擎');
  assert.equal(isCompatible(edge, { requires: ['network'], engine: 'remote' }).ok, true);
  const vm = profileFor('vm');
  assert.equal(isCompatible(vm, { requires: ['sqlite'], engine: 'sqlite' }).ok, true);
});

test('选件缺省取兼容默认件；显式点名不兼容件报 ADAPTER_INCOMPATIBLE，缺实现报 ADAPTER_MISSING', () => {
  const vm = profileFor('vm');
  const group = {
    local: { factory: () => ({}), requires: ['local-fs'], default: true },
    remote: { factory: () => ({}), requires: ['network'] },
  };
  const picked = selectVariant(vm, group, undefined, { capability: 'auth' });
  assert.equal(picked.variant, 'local', '缺省取标记 default 的兼容件');

  const edge = profileFor('edge');
  assert.throws(
    () => selectVariant(edge, group, 'local', { capability: 'auth' }),
    (e) => e instanceof CompositionError && e.code === 'ADAPTER_INCOMPATIBLE',
  );
  assert.throws(
    () => selectVariant(vm, group, 'ghost', { capability: 'auth' }),
    (e) => e instanceof CompositionError && e.code === 'ADAPTER_MISSING',
  );

  const eligible = eligibleVariants(edge, group);
  assert.deepEqual(Object.keys(eligible), ['remote'], 'edge 兼容集合只含远程件');
});

/* ---------------- 拓扑轴：前后端组装关系（与载体正交） ---------------- */

test('拓扑轴：5 种拓扑的 hasServer / serverKind / frontendPairing 取值正确', () => {
  const expected = {
    'client-only': [false, 'none', 'none'],
    function: [true, 'request-scoped', 'separate'],
    'edge-function': [true, 'request-scoped', 'separate'],
    'full-integrated': [true, 'always-on', 'same-origin'],
    'full-separated': [true, 'always-on', 'separate'],
  };
  assert.deepEqual([...TOPOLOGY_KINDS].sort(), Object.keys(expected).sort());
  assert.deepEqual(Object.keys(TOPOLOGY_PROFILES), [...TOPOLOGY_KINDS]);
  for (const [id, [hasServer, serverKind, frontendPairing]] of Object.entries(expected)) {
    const topo = topologyFor(id);
    assert.equal(topo.hasServer, hasServer, `${id} hasServer`);
    assert.equal(topo.serverKind, serverKind, `${id} serverKind`);
    assert.equal(topo.frontendPairing, frontendPairing, `${id} frontendPairing`);
  }
});

test('装配拓扑：integrated=同进程同端口同源（cors=false）；separated=只装 API+CORS（cors=true）', () => {
  const integrated = resolveAssemblyTopology('integrated');
  assert.equal(integrated.mode, 'integrated');
  assert.equal(integrated.hasServer, true);
  assert.equal(integrated.serverKind, 'always-on');
  assert.equal(integrated.frontendPairing, 'same-origin');
  assert.equal(integrated.cors, false);

  const separated = resolveAssemblyTopology('separated');
  assert.equal(separated.mode, 'separated');
  assert.equal(separated.hasServer, true);
  assert.equal(separated.serverKind, 'always-on');
  assert.equal(separated.frontendPairing, 'separate');
  assert.equal(separated.cors, true);
});

test('装配拓扑：未知形态拒绝（TOPOLOGY_UNKNOWN）', () => {
  assert.throws(
    () => resolveAssemblyTopology('cross-tenant'),
    (e) => e instanceof CompositionError && e.code === 'TOPOLOGY_UNKNOWN',
  );
  assert.throws(
    () => topologyFor('ghost'),
    (e) => e instanceof CompositionError && e.code === 'TOPOLOGY_UNKNOWN',
  );
});

/* ---------------- 实例级兼容：能力视图 × 适配器 requires ---------------- */

test('能力视图：未核实/未声明能力为 unknown；各画像能力键与矩阵 CAPABILITY_KEYS 对齐', () => {
  const vm = capabilitiesOf(profileFor('vm'));
  assert.equal(vm.nodeSqlite, true);
  assert.equal(vm.browser, false);
  assert.equal(vm.persistentFs, true);

  const serverless = capabilitiesOf(profileFor('serverless'));
  assert.equal(serverless.outboundHttp, 'unknown');
  assert.equal(serverless.nodeSqlite, 'unknown');
  assert.equal(serverless.browser, false);
  assert.deepEqual(Object.keys(serverless), [...CAPABILITY_KEYS]);

  const staticProfile = capabilitiesOf(profileFor('static'));
  assert.equal(staticProfile.browser, true);
  assert.equal(staticProfile.nodeSqlite, false);
});

test('实例兼容：serverless 出站 HTTP 未核实 → unknown；vm sqlite → compatible；static 浏览器本地 → compatible；edge sqlite → incompatible', () => {
  const serverless = profileFor('serverless');
  assert.equal(instanceCompatible(serverless, { requires: { outboundHttp: true } }).verdict, 'unknown');

  const vm = profileFor('vm');
  assert.equal(instanceCompatible(vm, { requires: { nodeSqlite: true } }).verdict, 'compatible');

  const staticProfile = profileFor('static');
  assert.equal(instanceCompatible(staticProfile, { requires: { browser: true } }).verdict, 'compatible');

  const edge = profileFor('edge');
  const edgeSql = instanceCompatible(edge, { requires: { nodeSqlite: true } });
  assert.equal(edgeSql.verdict, 'incompatible');
  assert.deepEqual(edgeSql.missing, ['nodeSqlite']);
});

/* ---------------- 跨端口组合规则（COMBO-01 ~ COMBO-05） ---------------- */

test('组合规则：client-only 缺浏览器本地可写 primary → COMBO-04', () => {
  const res = checkCombination({ topology: 'client-only', instances: [] });
  assert.equal(res.ok, false);
  assert.ok(res.violations.some((v) => v.ruleId === 'COMBO-04'));
});

test('组合规则：full-integrated 仅浏览器本地 primary → COMBO-03 与 COMBO-05', () => {
  const res = checkCombination({
    topology: 'full-integrated',
    instances: [{ port: 'store', kind: 'primary', tags: ['writable', 'browser-local'], requires: { browser: true } }],
  });
  assert.equal(res.ok, false);
  assert.ok(res.violations.some((v) => v.ruleId === 'COMBO-03'));
  assert.ok(res.violations.some((v) => v.ruleId === 'COMBO-05'));
});

test('组合规则：本地口令认证无可写 primary → COMBO-01', () => {
  const res = checkCombination({
    topology: 'full-integrated',
    instances: [
      { port: 'auth', tags: ['local-password'] },
      { port: 'store', kind: 'primary', tags: [], requires: { browser: false } },
    ],
  });
  assert.ok(res.violations.some((v) => v.ruleId === 'COMBO-01'));
});

test('组合规则：outbox 配无事务/版本写的 primary → COMBO-02', () => {
  const res = checkCombination({
    topology: 'full-integrated',
    instances: [
      { port: 'store', kind: 'primary', tags: ['writable'], requires: { browser: false } },
      { port: 'store', tags: ['outbox'] },
    ],
  });
  assert.ok(res.violations.some((v) => v.ruleId === 'COMBO-02'));
});

test('组合规则：合规组合通过——full-integrated 服务端可写 primary 且具事务；client-only 浏览器本地 primary', () => {
  const server = checkCombination({
    topology: 'full-integrated',
    instances: [{ port: 'store', kind: 'primary', tags: ['writable', 'transaction'], requires: { browser: false } }],
  });
  assert.equal(server.ok, true, JSON.stringify(server.violations));

  const browser = checkCombination({
    topology: 'client-only',
    instances: [{ port: 'store', kind: 'primary', tags: ['writable', 'browser-local'], requires: { browser: true } }],
  });
  assert.equal(browser.ok, true, JSON.stringify(browser.violations));
});

/* ---------------- 装配接线冒烟：应用根按拓扑装配 ---------------- */

function fakeCatalog() {
  const fakeSource = {
    fields: ['id'],
    async get() { return null; },
    async list() { return { rows: [] }; },
    async save() {},
    async remove() {},
  };
  return {
    clock: { system: () => ({ now: () => 0 }) },
    ids: { uuid: () => ({ newId: () => 'x' }) },
    logger: { json: () => ({ info() {}, warn() {}, error() {} }) },
    stores: { sql: { factory: () => ({ source: fakeSource }), requires: ['sqlite'], requiresCaps: {}, tags: ['writable', 'transaction', 'versionedWrites'], default: true } },
  };
}

test('装配冒烟：integrated 同源装配；separated 只装 API + CORS（前端独立产物）', async () => {
  const stores = [{ name: 'primary', kind: 'primary', adapter: 'sql' }];

  const integrated = await composeApplication({
    deployment: 'vm',
    adapters: fakeCatalog(),
    config: { topology: 'integrated', stores },
  });
  assert.equal(integrated.topology.mode, 'integrated');
  assert.equal(integrated.topology.frontendPairing, 'same-origin');
  assert.equal(integrated.topology.cors, false);

  const separated = await composeApplication({
    deployment: 'vm',
    adapters: fakeCatalog(),
    config: { topology: 'separated', stores },
  });
  assert.equal(separated.topology.mode, 'separated');
  assert.equal(separated.topology.frontendPairing, 'separate');
  assert.equal(separated.topology.cors, true);
});

/* ---------------- 装配期 fail-fast：实例兼容 + 组合规则点名 ---------------- */

test('装配期校验：serverless 未知能力不放行（ADAPTER_UNKNOWN）；edge 缺能力拒绝（ADAPTER_INCOMPATIBLE）', () => {
  const serverless = profileFor('serverless');
  assert.throws(
    () => validateAssembly({
      profile: serverless,
      topology: 'function',
      instances: [{ port: 'store', kind: 'primary', adapter: 'remote', requires: { outboundHttp: true }, tags: ['writable'] }],
    }),
    (e) => e.code === 'ADAPTER_UNKNOWN' && e.details.unknowns.includes('outboundHttp'),
  );

  const edge = profileFor('edge');
  assert.throws(
    () => validateAssembly({
      profile: edge,
      topology: 'edge-function',
      instances: [{ port: 'store', kind: 'primary', adapter: 'sql', requires: { nodeSqlite: true }, tags: ['writable'] }],
    }),
    (e) => e.code === 'ADAPTER_INCOMPATIBLE' && e.details.missing.includes('nodeSqlite'),
  );
});

test('装配期校验：组合规则违反 → COMBO_VIOLATION 并点名规则号', () => {
  const vm = profileFor('vm');
  assert.throws(
    () => validateAssembly({
      profile: vm,
      topology: 'full-integrated',
      instances: [
        { port: 'auth', kind: 'identity-provider', adapter: 'local', tags: ['local-password'] },
        { port: 'store', kind: 'primary', adapter: 'plain', tags: [] },
      ],
    }),
    (e) => e.code === 'COMBO_VIOLATION' && e.details.violations.some((v) => v.ruleId === 'COMBO-01'),
  );
});

test('组合规则：event 端口 outbox 配无事务 primary → COMBO-02（按标签跨端口查找，不限 store 端口）', () => {
  const res = checkCombination({
    topology: 'full-integrated',
    instances: [
      { port: 'store', kind: 'primary', tags: ['writable'], requires: { browser: false } },
      { port: 'event', kind: 'event', adapter: 'outbox', tags: ['outbox'] },
    ],
  });
  assert.ok(res.violations.some((v) => v.ruleId === 'COMBO-02'));
});

/* ---------------- 拓扑 CORS 策略：同源 vs 分离、非法 Origin、预检 ---------------- */

function mockRes() {
  return { status: 0, headers: {}, writeHead(status, headers = {}) { this.status = status; Object.assign(this.headers, headers); }, end() {} };
}

test('CORS 策略：integrated 同源不发跨域头、深链回退入口为 /；separated 白名单放行、非法 Origin 拒绝', () => {
  const integrated = resolveCorsPolicy('full-integrated');
  assert.equal(integrated.cors, false);
  assert.equal(integrated.deepLinkFallback, '/');
  assert.deepEqual(corsHeaders(integrated, 'https://app.example.com'), {});

  const separated = resolveCorsPolicy('full-separated', { allowedOrigins: ['https://app.example.com'] });
  assert.equal(separated.cors, true);
  assert.equal(separated.deepLinkFallback, null);
  assert.equal(evaluateOrigin(separated, 'https://app.example.com').allowed, true);
  assert.equal(evaluateOrigin(separated, 'https://evil.example').allowed, false);
  const headers = corsHeaders(separated, 'https://app.example.com');
  assert.equal(headers['Access-Control-Allow-Origin'], 'https://app.example.com');
  assert.equal(headers['Access-Control-Allow-Credentials'], 'true');
  assert.equal(headers['Vary'], 'Origin');
});

test('CORS 预检：白名单 Origin 回 204；非白名单回 403；非 OPTIONS 不接管', () => {
  const separated = resolveCorsPolicy('full-separated', { allowedOrigins: ['https://app.example.com'] });
  const res204 = mockRes();
  assert.equal(handlePreflight({ method: 'OPTIONS', headers: { origin: 'https://app.example.com' } }, res204, separated), true);
  assert.equal(res204.status, 204);
  assert.equal(res204.headers['Access-Control-Allow-Origin'], 'https://app.example.com');

  const res403 = mockRes();
  assert.equal(handlePreflight({ method: 'OPTIONS', headers: { origin: 'https://evil.example' } }, res403, separated), true);
  assert.equal(res403.status, 403);

  const resGet = mockRes();
  assert.equal(handlePreflight({ method: 'GET', headers: { origin: 'https://app.example.com' } }, resGet, separated), false);
  assert.equal(resGet.status, 0);
});

test('full-separated 装配：应用根只装 API，CORS 策略携带白名单 Origin', async () => {
  const app = await composeApplication({
    deployment: 'vm',
    adapters: fakeCatalog(),
    config: { topology: 'separated', stores: [{ name: 'primary', kind: 'primary', adapter: 'sql' }], cors: { allowedOrigins: ['https://app.example.com'] } },
  });
  assert.equal(app.cors.cors, true);
  assert.equal(app.cors.pairing, 'separate');
  assert.deepEqual(app.cors.origins, ['https://app.example.com']);
  assert.equal(app.cors.deepLinkFallback, null, '分离拓扑前端独立产物，API 不做深链兜底');
});
