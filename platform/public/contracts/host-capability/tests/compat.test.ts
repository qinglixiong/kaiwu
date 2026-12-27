import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bundledHostCapabilityRegistry,
  computeCompatibility,
  createHostCapabilityRegistry,
} from '../src/index.ts';
import type { CompatibilityReport, CompatibilityRequest, CompatibilityResultEntry, HostCapabilityProfile } from '../src/index.ts';
import { call, component, demand, entry, makeProfile, pool, provide, request } from './helpers.ts';
import type { ProfileInput } from './helpers.ts';

const registry = bundledHostCapabilityRegistry();

function profile(input: ProfileInput = {}): HostCapabilityProfile {
  return makeProfile({
    ...input,
    provides: [provide('compute.maxReplicas', 100), ...(input.provides ?? [])],
  });
}

function evaluate(req: CompatibilityRequest, host: HostCapabilityProfile = profile()): CompatibilityReport {
  const result = computeCompatibility(req, host, registry);
  assert.equal(result.ok, true, result.ok ? '' : JSON.stringify(result.diagnostics));
  return result.value;
}

function findResult(report: CompatibilityReport, key: string, domain?: string): CompatibilityResultEntry {
  const found = report.results.find((item) => item.key === key && (domain === undefined || item.domain === domain));
  assert.notEqual(found, undefined, `missing result ${key} ${domain ?? ''}`);
  return found as CompatibilityResultEntry;
}

test('TC-R16: additive CPU time sums sync parallel branches and never takes max', () => {
  const req = request({
    components: [
      component('api', [demand({ key: 'compute.cpuMillis', amount: 10, unit: 'ms' })]),
      component('render', [demand({ key: 'compute.cpuMillis', amount: 20, unit: 'ms' })]),
      component('auth', [demand({ key: 'compute.cpuMillis', amount: 15, unit: 'ms' })]),
    ],
    entryPoints: [entry('api', 'api')],
    calls: [
      call('api', 'render', { parallel: true, maxCalls: 2 }),
      call('api', 'auth', { parallel: true, maxCalls: 1 }),
    ],
  });
  const lowHost = evaluate(req, profile({ provides: [provide('compute.cpuMillis', 50)] }));
  const lowResult = findResult(lowHost, 'compute.cpuMillis', 'invocation:api');
  assert.equal(lowResult.demand.value, 65);
  assert.equal(lowResult.outcome, 'violated');
  assert.equal(lowResult.reasonCode, 'DEMAND_EXCEEDS_PROVIDED');
  assert.equal(lowHost.outcome, 'incompatible');
  assert.notEqual(findResult(lowHost, 'compute.maxReplicas').outcome, 'violated');
  assert.equal(typeof lowHost.results[0]?.demand.value, 'number');

  const exactHost = evaluate(req, profile({ provides: [provide('compute.cpuMillis', 65)] }));
  assert.equal(findResult(exactHost, 'compute.cpuMillis', 'invocation:api').outcome, 'satisfied');
  assert.equal(exactHost.outcome, 'compatible');
});

test('TC-R17: independent entry points are evaluated separately and never summed', () => {
  const req = request({
    components: [
      component('api1', [demand({ key: 'compute.cpuMillis', amount: 30, unit: 'ms' })]),
      component('api2', [demand({ key: 'compute.cpuMillis', amount: 30, unit: 'ms' })]),
    ],
    entryPoints: [entry('api1', 'api1'), entry('api2', 'api2')],
  });
  const report = evaluate(req, profile({ provides: [provide('compute.cpuMillis', 30)] }));
  const cpuResults = report.results.filter((item) => item.key === 'compute.cpuMillis');
  assert.equal(cpuResults.length, 2);
  assert.deepEqual(cpuResults.map((item) => item.demand.value), [30, 30]);
  assert.equal(cpuResults.every((item) => item.outcome === 'satisfied'), true);
  assert.equal(report.outcome, 'compatible');
});

test('TC-R18: elapsed time sums serial branches and maxes the parallel group', () => {
  const constructA = request({
    components: [
      component('api', [demand({ key: 'compute.wallClockSec', amount: 10, unit: 's' })]),
      component('render', [demand({ key: 'compute.wallClockSec', amount: 20, unit: 's' })]),
      component('auth', [demand({ key: 'compute.wallClockSec', amount: 15, unit: 's' })]),
    ],
    entryPoints: [entry('api', 'api')],
    calls: [
      call('api', 'render', { parallel: false, maxCalls: 2 }),
      call('api', 'auth', { parallel: true, maxCalls: 1 }),
    ],
  });
  const resultA = findResult(evaluate(constructA, profile({ provides: [provide('compute.wallClockSec', 65)] })), 'compute.wallClockSec', 'invocation:api');
  assert.equal(resultA.demand.value, 65);
  assert.equal(resultA.outcome, 'satisfied');

  const constructB = request({
    components: [
      component('api', [demand({ key: 'compute.wallClockSec', amount: 10, unit: 's' })]),
      component('render', [demand({ key: 'compute.wallClockSec', amount: 20, unit: 's' })]),
      component('auth', [demand({ key: 'compute.wallClockSec', amount: 15, unit: 's' })]),
    ],
    entryPoints: [entry('api', 'api')],
    calls: [
      call('api', 'render', { parallel: true, maxCalls: 1 }),
      call('api', 'auth', { parallel: true, maxCalls: 1 }),
    ],
  });
  const resultB = findResult(evaluate(constructB, profile({ provides: [provide('compute.wallClockSec', 30)] })), 'compute.wallClockSec', 'invocation:api');
  assert.equal(resultB.demand.value, 30);
  assert.equal(resultB.outcome, 'satisfied');
});

test('TC-R19/R20: invocation memory maxes serial nesting and sums parallel branches', () => {
  const build = (parallel: boolean): CompatibilityRequest => request({
    components: [
      component('api', [demand({ key: 'compute.memoryMb', amount: 128, unit: 'MiB', mode: 'peak' })]),
      component('render', [demand({ key: 'compute.memoryMb', amount: 128, unit: 'MiB', mode: 'peak' })]),
      component('auth', [demand({ key: 'compute.memoryMb', amount: 256, unit: 'MiB', mode: 'peak' })]),
    ],
    entryPoints: [entry('api', 'api')],
    calls: [
      call('api', 'render', { parallel }),
      call('api', 'auth', { parallel }),
    ],
  });
  const serial = findResult(evaluate(build(false), profile({ provides: [provide('compute.memoryMb', 384)] })), 'compute.memoryMb', 'invocation:api');
  assert.equal(serial.demand.value, 384);
  assert.equal(serial.outcome, 'satisfied');
  const parallel = findResult(evaluate(build(true), profile({ provides: [provide('compute.memoryMb', 512)] })), 'compute.memoryMb', 'invocation:api');
  assert.equal(parallel.demand.value, 512);
  assert.equal(parallel.outcome, 'satisfied');
});

test('TC-R21: synchronous call cycle is a validation error, not a compatibility verdict', () => {
  const req = request({
    components: [component('api'), component('render')],
    entryPoints: [entry('api', 'api')],
    calls: [call('api', 'render'), call('render', 'api')],
  });
  const result = computeCompatibility(req, profile(), registry);
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.some((item) => item.code === 'RES_CALL_GRAPH_CYCLE'), true);
});

test('TC-R22: async edge excludes callee from parent budget; callee evaluates as its own entry point', () => {
  const req = request({
    components: [
      component('api', [demand({ key: 'compute.cpuMillis', amount: 10, unit: 'ms' })]),
      component('worker', [demand({ key: 'compute.cpuMillis', amount: 100, unit: 'ms' })]),
    ],
    entryPoints: [entry('api', 'api'), entry('worker', 'worker')],
    calls: [call('api', 'worker', { sync: false })],
  });
  const report = evaluate(req, profile({ provides: [provide('compute.cpuMillis', 50)] }));
  assert.equal(findResult(report, 'compute.cpuMillis', 'invocation:api').outcome, 'satisfied');
  const worker = findResult(report, 'compute.cpuMillis', 'invocation:worker');
  assert.equal(worker.outcome, 'violated');
  assert.equal(worker.reasonCode, 'DEMAND_EXCEEDS_PROVIDED');
  assert.equal(report.outcome, 'incompatible');
});

function poolRequest(relation: 'parallel' | 'serial'): CompatibilityRequest {
  const member = (id: string): ReturnType<typeof component> => component(id, [
    demand({
      key: 'compute.maxConcurrency',
      amount: 10,
      unit: 'count',
      mode: 'burst',
      subject: { sharedPool: 'db-conn' },
      relation,
      scope: 'per-deployment',
    }),
  ]);
  return request({
    components: [member('a'), member('b')],
    entryPoints: [entry('a', 'a'), entry('b', 'b')],
    sharedPools: [pool('db-conn', 'compute.maxConcurrency', true)],
  });
}

test('TC-R23/R24: shared pool merges parallel members by sum and serial members by max', () => {
  const parallel = evaluate(poolRequest('parallel'), profile({ provides: [provide('compute.maxConcurrency', 20)] }));
  const parallelResult = findResult(parallel, 'compute.maxConcurrency', 'pool:db-conn');
  assert.equal(parallelResult.demand.value, 20);
  assert.equal(parallelResult.outcome, 'satisfied');
  const low = findResult(evaluate(poolRequest('parallel'), profile({ provides: [provide('compute.maxConcurrency', 19)] })), 'compute.maxConcurrency', 'pool:db-conn');
  assert.equal(low.outcome, 'violated');
  assert.equal(low.reasonCode, 'DEMAND_EXCEEDS_PROVIDED');

  const serial = findResult(evaluate(poolRequest('serial'), profile({ provides: [provide('compute.maxConcurrency', 10)] })), 'compute.maxConcurrency', 'pool:db-conn');
  assert.equal(serial.demand.value, 10);
  assert.equal(serial.outcome, 'satisfied');
});

test('TC-R25: shared pool with an unmeasured host capability stays unknown', () => {
  const host = profile({ provides: [{ key: 'compute.maxConcurrency', state: 'unmeasured', basis: 'unmeasured' }] });
  const report = evaluate(poolRequest('parallel'), host);
  const result = findResult(report, 'compute.maxConcurrency', 'pool:db-conn');
  assert.equal(result.outcome, 'unknown');
  assert.equal(result.reasonCode, 'CAPABILITY_UNMEASURED');
  assert.equal(report.outcome, 'unknown');
});

test('TC-R26: member referencing an undeclared shared pool is rejected as invalid input', () => {
  const req = request({
    components: [component('a', [demand({
      key: 'compute.maxConcurrency',
      amount: 10,
      unit: 'count',
      mode: 'burst',
      subject: { sharedPool: 'missing-pool' },
      scope: 'per-deployment',
    })])],
    entryPoints: [entry('a', 'a')],
  });
  const result = computeCompatibility(req, profile(), registry);
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.some((item) => item.code === 'RES_POOL_UNDECLARED'), true);
});

test('TC-R27: non-aggregatable artifact key marked parallel is rejected', () => {
  const req = request({
    components: [component('api', [demand({
      key: 'artifact.maxBytes',
      amount: 100,
      unit: 'byte',
      mode: 'sustained',
      subject: 'deployment',
      relation: 'parallel',
      scope: 'per-deployment',
    })])],
    entryPoints: [entry('api', 'api')],
  });
  const result = computeCompatibility(req, profile(), registry);
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.some((item) => item.code === 'RES_NON_AGGREGATABLE_PARALLEL'), true);
});

test('TC-R28: per-instance demand is multiplied by replicas before host comparison', () => {
  const req = request({
    components: [component('api', [demand({
      key: 'compute.memoryMb',
      amount: 128,
      unit: 'MiB',
      mode: 'sustained',
      subject: 'instance',
      relation: 'serial',
      scope: 'per-instance',
    })])],
    entryPoints: [entry('api', 'api')],
    sizing: { replicas: 3 },
  });
  const enough = evaluate(req, profile({ provides: [provide('compute.memoryMb', 384)] }));
  const enoughResult = findResult(enough, 'compute.memoryMb', 'instance');
  assert.equal(enoughResult.demand.value, 384);
  assert.equal(enoughResult.outcome, 'satisfied');
  const short = evaluate(req, profile({ provides: [provide('compute.memoryMb', 383)] }));
  const shortResult = findResult(short, 'compute.memoryMb', 'instance');
  assert.equal(shortResult.outcome, 'violated');
  assert.equal(shortResult.reasonCode, 'DEMAND_EXCEEDS_PROVIDED');
});

test('TC-R29: unmeasured host rate capability yields unknown for a burst demand', () => {
  const req = request({
    components: [component('api', [demand({
      key: 'compute.maxConcurrency',
      amount: 50,
      unit: 'count',
      mode: 'burst',
      subject: 'deployment',
      scope: 'per-deployment',
    })])],
    entryPoints: [entry('api', 'api')],
  });
  const report = evaluate(req, profile({ provides: [{ key: 'compute.maxConcurrency', state: 'unmeasured', basis: 'unmeasured' }] }));
  const result = findResult(report, 'compute.maxConcurrency', 'deployment');
  assert.equal(result.outcome, 'unknown');
  assert.equal(result.reasonCode, 'CAPABILITY_UNMEASURED');
  assert.equal(report.outcome, 'unknown');
  assert.equal(report.assumptions.includes('exclusive-host-quota'), true);
});

test('TC-R30: misspelled capability key is rejected as unknown key', () => {
  const req = request({
    components: [component('api', [demand({ key: 'compuate.cpuMillis', amount: 10, unit: 'ms' })])],
    entryPoints: [entry('api', 'api')],
  });
  const result = computeCompatibility(req, profile(), registry);
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.some((item) => item.code === 'RES_UNKNOWN_KEY'), true);
});

test('TC-R31: securityRequirements are hard constraints and unmet requirements are incompatible', () => {
  for (const hostSecurity of [
    { constraint: 'tls-min', state: 'unsupported', basis: 'measured' },
    { constraint: 'tls-min', state: 'supported', value: '1.1.0', basis: 'measured' },
  ]) {
    const req = request({
      entryPoints: [],
      components: [],
      hostRequirements: { securityRequirements: [{ constraint: 'tls-min', value: '1.2.0' }] },
    });
    const report = evaluate(req, profile({ security: [hostSecurity] }));
    const result = findResult(report, 'security:tls-min', 'security');
    assert.equal(result.outcome, 'violated');
    assert.equal(result.reasonCode, 'SECURITY_CONSTRAINT_UNMET');
    assert.equal(report.outcome, 'incompatible');
  }
});

test('TC-R32: unmeasured, undeclared or estimated security evidence is unknown, never compatible', () => {
  const req = request({
    entryPoints: [],
    components: [],
    hostRequirements: { securityRequirements: [{ constraint: 'tls-min', value: '1.2.0' }] },
  });
  const cases: Array<{ security: NonNullable<ProfileInput['security']>; reason: string }> = [
    { security: [{ constraint: 'tls-min', state: 'unmeasured', basis: 'unmeasured' }], reason: 'CAPABILITY_UNMEASURED' },
    { security: [], reason: 'CAPABILITY_UNDECLARED' },
    { security: [{ constraint: 'tls-min', state: 'supported', value: '1.2.0', basis: 'estimated' }], reason: 'BASIS_UNACCEPTED' },
  ];
  for (const item of cases) {
    const report = evaluate(req, profile({ security: item.security }));
    const result = findResult(report, 'security:tls-min', 'security');
    assert.equal(result.outcome, 'unknown');
    assert.equal(result.reasonCode, item.reason);
    assert.equal(report.outcome, 'unknown');
  }
});

test('TC-R33: securityAdvisories only produce advisories and never change the summary', () => {
  const req = request({
    entryPoints: [],
    components: [],
    hostRequirements: { securityAdvisories: [{ constraint: 'hsts', recommended: 'max-age=31536000' }] },
  });
  const report = evaluate(req, profile({ security: [{ constraint: 'hsts', state: 'supported', value: 'max-age=86400', basis: 'measured' }] }));
  assert.equal(report.outcome, 'compatible');
  assert.equal(report.advisories.length, 1);
  assert.equal(report.advisories[0]?.constraint, 'hsts');
  assert.equal(report.advisories[0]?.outcome, 'unsatisfied');
  assert.equal(report.results.some((item) => item.key === 'security:hsts'), false);
});

test('TC-R34: sizing.replicas compares with host compute.maxReplicas (violated vs unknown)', () => {
  const req = request({ entryPoints: [], components: [], sizing: { replicas: 3 } });
  const exceeded = evaluate(req, makeProfile({ provides: [provide('compute.maxReplicas', 2)] }));
  const exceededResult = findResult(exceeded, 'compute.maxReplicas', 'deployment');
  assert.equal(exceededResult.outcome, 'violated');
  assert.equal(exceededResult.reasonCode, 'REPLICAS_EXCEEDED');
  assert.equal(exceeded.outcome, 'incompatible');

  const undeclared = evaluate(req, makeProfile({}));
  const undeclaredResult = findResult(undeclared, 'compute.maxReplicas', 'deployment');
  assert.equal(undeclaredResult.outcome, 'unknown');
  assert.equal(undeclaredResult.reasonCode, 'CAPABILITY_UNDECLARED');
  assert.equal(undeclared.outcome, 'unknown');
});

test('TC-R35: unregistered feature / protocol / security constraint are rejected', () => {
  const feature = computeCompatibility(request({
    entryPoints: [],
    components: [],
    hostRequirements: { features: ['unknown-feature'] },
  }), profile(), registry);
  assert.equal(feature.ok, false);
  assert.equal(feature.diagnostics.some((item) => item.code === 'RES_UNKNOWN_FEATURE'), true);

  const protocol = computeCompatibility(request({
    entryPoints: [],
    components: [],
    hostRequirements: { protocols: [{ protocol: 'grpc', minVersion: '1.0' }] },
  }), profile(), registry);
  assert.equal(protocol.ok, false);
  assert.equal(protocol.diagnostics.some((item) => item.code === 'RES_UNKNOWN_PROTOCOL'), true);

  const security = computeCompatibility(request({
    entryPoints: [],
    components: [],
    hostRequirements: { securityRequirements: [{ constraint: 'unknown-constraint', value: 'x' }] },
  }), profile(), registry);
  assert.equal(security.ok, false);
  assert.equal(security.diagnostics.some((item) => item.code === 'RES_UNKNOWN_SECURITY_CONSTRAINT'), true);

  const advisory = computeCompatibility(request({
    entryPoints: [],
    components: [],
    hostRequirements: { securityAdvisories: [{ constraint: 'unknown-constraint', recommended: 'x' }] },
  }), profile(), registry);
  assert.equal(advisory.ok, false);
  assert.equal(advisory.diagnostics.some((item) => item.code === 'RES_UNKNOWN_SECURITY_CONSTRAINT'), true);
});

test('features and protocols use registry resolution, trusted basis and version schemes', () => {
  const positiveReq = request({
    entryPoints: [],
    components: [],
    hostRequirements: {
      features: ['websocket'],
      protocols: [{ protocol: 'http', minVersion: '1.1' }],
    },
  });
  const positive = evaluate(positiveReq, profile({
    features: [{ id: 'websocket', state: 'supported', basis: 'measured' }],
    protocols: [{ protocol: 'http', state: 'supported', version: '1.1', basis: 'measured' }],
  }));
  assert.equal(findResult(positive, 'feature:websocket', 'feature').outcome, 'satisfied');
  assert.equal(findResult(positive, 'protocol:http', 'protocol').outcome, 'satisfied');
  assert.equal(positive.outcome, 'compatible');

  const negative = evaluate(positiveReq, profile({
    features: [{ id: 'websocket', state: 'unsupported', basis: 'measured' }],
    protocols: [{ protocol: 'http', state: 'supported', version: '1.0', basis: 'measured' }],
  }));
  assert.equal(findResult(negative, 'feature:websocket', 'feature').reasonCode, 'FEATURE_MISSING');
  assert.equal(findResult(negative, 'protocol:http', 'protocol').reasonCode, 'PROTOCOL_VERSION_TOO_LOW');
  assert.equal(negative.outcome, 'incompatible');
});

test('documented basis is unknown unless the capability key opts in; opt-in records a warning', () => {
  const req = request({
    components: [component('api', [demand({ key: 'compute.cpuMillis', amount: 10, unit: 'ms' })])],
    entryPoints: [entry('api', 'api')],
  });
  const documented = profile({ provides: [provide('compute.cpuMillis', 50, { basis: 'documented', documented: true })] });
  const strict = evaluate(req, documented);
  assert.equal(findResult(strict, 'compute.cpuMillis', 'invocation:api').reasonCode, 'BASIS_UNACCEPTED');
  assert.equal(strict.outcome, 'unknown');

  const customCatalog = structuredClone(registry.capabilityKeys);
  const cpuKey = customCatalog.keys.find((item) => item.key === 'compute.cpuMillis');
  assert.notEqual(cpuKey, undefined);
  if (cpuKey !== undefined) cpuKey.acceptUnverifiedBasis = true;
  const customRegistry = createHostCapabilityRegistry({
    capabilityKeys: customCatalog,
    featureKeys: registry.featureKeys,
    protocols: registry.protocols,
    securityConstraints: registry.securityConstraints,
  });
  assert.equal(customRegistry.ok, true);
  if (!customRegistry.ok) return;
  const lenient = computeCompatibility(req, documented, customRegistry.value);
  assert.equal(lenient.ok, true);
  if (!lenient.ok) return;
  assert.equal(findResult(lenient.value, 'compute.cpuMillis', 'invocation:api').outcome, 'satisfied');
  assert.equal(lenient.value.warnings.some((item) => item.code === 'UNVERIFIED_BASIS_ACCEPTED'), true);
});

test('optional demand does not affect summary but records a warning', () => {
  const req = request({
    components: [component('api', [demand({ key: 'compute.cpuMillis', amount: 100, unit: 'ms', necessity: 'optional' })])],
    entryPoints: [entry('api', 'api')],
  });
  const report = evaluate(req, profile({ provides: [provide('compute.cpuMillis', 50)] }));
  const result = findResult(report, 'compute.cpuMillis', 'invocation:api');
  assert.equal(result.necessity, 'optional');
  assert.equal(result.outcome, 'violated');
  assert.equal(report.outcome, 'compatible');
  assert.equal(report.warnings.some((item) => item.code === 'OPTIONAL_REQUIREMENT_UNMET'), true);
});

test('input validation rejects unit, mode, subject, duplicate, negative and pool key errors', () => {
  const cases: Array<{ name: string; req: CompatibilityRequest; code: string }> = [
    {
      name: 'unit mismatch',
      code: 'RES_UNIT_MISMATCH',
      req: request({ components: [component('api', [demand({ key: 'compute.cpuMillis', amount: 10, unit: 's' })])], entryPoints: [entry('api', 'api')] }),
    },
    {
      name: 'mode not allowed',
      code: 'RES_MODE_NOT_ALLOWED',
      req: request({ components: [component('api', [demand({ key: 'compute.cpuMillis', amount: 10, unit: 'ms', mode: 'burst' })])], entryPoints: [entry('api', 'api')] }),
    },
    {
      name: 'subject not allowed',
      code: 'RES_SUBJECT_NOT_ALLOWED',
      req: request({ components: [component('api', [demand({ key: 'compute.cpuMillis', amount: 10, unit: 'ms', subject: 'deployment' })])], entryPoints: [entry('api', 'api')] }),
    },
    {
      name: 'duplicate demand',
      code: 'RES_DUPLICATE_DEMAND',
      req: request({ components: [component('api', [
        demand({ key: 'compute.cpuMillis', amount: 10, unit: 'ms' }),
        demand({ key: 'compute.cpuMillis', amount: 20, unit: 'ms' }),
      ])], entryPoints: [entry('api', 'api')] }),
    },
    {
      name: 'negative amount',
      code: 'RES_NEGATIVE_AMOUNT',
      req: request({ components: [component('api', [demand({ key: 'compute.cpuMillis', amount: -1, unit: 'ms' })])], entryPoints: [entry('api', 'api')] }),
    },
    {
      name: 'pool key mismatch',
      code: 'RES_POOL_KEY_MISMATCH',
      req: request({
        components: [component('a', [demand({ key: 'storage.quotaBytes', amount: 10, unit: 'byte', mode: 'sustained', subject: { sharedPool: 'db-conn' }, scope: 'per-deployment' })])],
        entryPoints: [entry('a', 'a')],
        sharedPools: [pool('db-conn', 'compute.maxConcurrency', true)],
      }),
    },
    {
      name: 'empty pool',
      code: 'RES_POOL_EMPTY',
      req: request({ components: [], entryPoints: [], sharedPools: [pool('db-conn', 'compute.maxConcurrency', true)] }),
    },
    {
      name: 'orphan component',
      code: 'RES_ORPHAN_COMPONENT',
      req: request({ components: [component('api'), component('orphan')], entryPoints: [entry('api', 'api')] }),
    },
  ];
  for (const item of cases) {
    const result = computeCompatibility(item.req, profile(), registry);
    assert.equal(result.ok, false, item.name);
    assert.equal(result.diagnostics.some((diag) => diag.code === item.code), true, `${item.name}: ${result.diagnostics.map((diag) => diag.code).join(',')}`);
  }
});

test('profile digest verification is opt-in and rejects tampered profiles when enabled', () => {
  const req = request({ entryPoints: [], components: [] });
  const host = profile();
  assert.equal(computeCompatibility(req, host, registry, { verifyProfileDigest: true }).ok, true);
  const tampered = { ...host, profileId: 'tampered-host' } as HostCapabilityProfile;
  const result = computeCompatibility(req, tampered, registry, { verifyProfileDigest: true });
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics.some((item) => item.code === 'PROFILE_DIGEST_MISMATCH'), true);
  assert.equal(computeCompatibility(req, tampered, registry).ok, true);
});

test('artifact.maxBytes compares each artifact and hostBounded=false pools stay advisory-free satisfied', () => {
  const artifactReq = request({
    entryPoints: [],
    components: [],
    artifacts: [{ artifactId: 'static', sizeBytes: 100 }],
  });
  const artifactReport = evaluate(artifactReq, profile({ provides: [provide('artifact.maxBytes', 50)] }));
  const artifactResult = findResult(artifactReport, 'artifact.maxBytes', 'artifact:static');
  assert.equal(artifactResult.outcome, 'violated');
  assert.equal(artifactResult.reasonCode, 'DEMAND_EXCEEDS_PROVIDED');

  const unboundedReq = request({
    components: [component('a', [demand({
      key: 'storage.quotaBytes',
      amount: 10,
      unit: 'byte',
      mode: 'sustained',
      subject: { sharedPool: 'managed-db' },
      scope: 'per-deployment',
    })])],
    entryPoints: [entry('a', 'a')],
    sharedPools: [pool('managed-db', 'storage.quotaBytes', false)],
  });
  const unbounded = evaluate(unboundedReq, profile());
  assert.equal(unbounded.outcome, 'compatible');
  assert.equal(findResult(unbounded, 'storage.quotaBytes', 'pool:managed-db').outcome, 'satisfied');
  assert.equal(unbounded.warnings.some((item) => item.code === 'POOL_NOT_HOST_BOUNDED'), true);
});