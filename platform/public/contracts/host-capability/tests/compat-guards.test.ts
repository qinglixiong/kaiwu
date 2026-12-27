import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bundledHostCapabilityRegistry,
  computeCompatibility,
  validateHostCapabilityProfile,
} from '../src/index.ts';
import type {
  CallEdge,
  CompatibilityReport,
  CompatibilityRequest,
  HostCapabilityProfile,
} from '../src/index.ts';
import { component, demand, entry, makeProfile, provide, request } from './helpers.ts';

const registry = bundledHostCapabilityRegistry();

function hostProfile(overrides: { security?: Array<{ constraint: string; state: string; value?: string; basis: string }> } = {}): HostCapabilityProfile {
  return makeProfile({
    provides: [provide('compute.maxReplicas', 100)],
    security: overrides.security ?? [],
  });
}

function evaluate(req: CompatibilityRequest, host: HostCapabilityProfile): CompatibilityReport {
  const result = computeCompatibility(req, host, registry);
  assert.equal(result.ok, true, result.ok ? '' : JSON.stringify(result.diagnostics));
  return result.value;
}

function rejected(req: CompatibilityRequest, host: HostCapabilityProfile, expectedCode: string): void {
  const result = computeCompatibility(req, host, registry);
  assert.equal(result.ok, false, 'expected the input to be rejected');
  const codes = result.ok ? [] : result.diagnostics.map((item) => item.code);
  assert.equal(codes.includes(expectedCode), true, `expected ${expectedCode}, got ${codes.join(', ')}`);
}

// ---- maxCalls: must be a positive integer, never silently coerced ----

function runtimeWithMaxCalls(maxCalls: unknown): CompatibilityRequest {
  const edge = { from: 'api', to: 'worker', sync: true, maxCalls } as CallEdge;
  return request({
    components: [
      component('api', [demand({ key: 'compute.cpuMillis', amount: 10, unit: 'ms' })]),
      component('worker', [demand({ key: 'compute.cpuMillis', amount: 5, unit: 'ms' })]),
    ],
    entryPoints: [entry('http', 'api')],
    calls: [edge],
  });
}

test('RG-R01: non-positive, fractional and non-finite maxCalls are rejected as invalid input', () => {
  for (const maxCalls of [-1, 0, -3, 2.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    rejected(runtimeWithMaxCalls(maxCalls), hostProfile(), 'RES_INVALID_MAX_CALLS');
  }
});

test('RG-R02: a valid maxCalls still multiplies the callee demand', () => {
  const req = request({
    components: [
      component('api', [demand({ key: 'compute.cpuMillis', amount: 10, unit: 'ms' })]),
      component('worker', [demand({ key: 'compute.cpuMillis', amount: 5, unit: 'ms' })]),
    ],
    entryPoints: [entry('http', 'api')],
    calls: [{ from: 'api', to: 'worker', sync: true, maxCalls: 3 }],
  });
  const tight = evaluate(req, makeProfile({ provides: [provide('compute.maxReplicas', 100), provide('compute.cpuMillis', 24)] }));
  const cpu = tight.results.find((item) => item.key === 'compute.cpuMillis' && item.domain === 'invocation:http');
  assert.notEqual(cpu, undefined);
  assert.equal(cpu?.demand.value, 25);
  assert.equal(cpu?.outcome, 'violated');

  const exact = evaluate(req, makeProfile({ provides: [provide('compute.maxReplicas', 100), provide('compute.cpuMillis', 25)] }));
  const exactCpu = exact.results.find((item) => item.key === 'compute.cpuMillis' && item.domain === 'invocation:http');
  assert.equal(exactCpu?.outcome, 'satisfied');
});

test('RG-R03: an omitted maxCalls keeps the default of one call', () => {
  const withDefault = request({
    components: [
      component('api', [demand({ key: 'compute.cpuMillis', amount: 10, unit: 'ms' })]),
      component('worker', [demand({ key: 'compute.cpuMillis', amount: 5, unit: 'ms' })]),
    ],
    entryPoints: [entry('http', 'api')],
    calls: [{ from: 'api', to: 'worker', sync: true }],
  });
  const report = evaluate(withDefault, makeProfile({ provides: [provide('compute.maxReplicas', 100), provide('compute.cpuMillis', 15)] }));
  const cpu = report.results.find((item) => item.key === 'compute.cpuMillis' && item.domain === 'invocation:http');
  assert.equal(cpu?.demand.value, 15);
  assert.equal(report.outcome, 'compatible');
});

// ---- Duplicate hard security requirements: merge to the strictest, order-independent ----

function securityRequest(values: string[]): CompatibilityRequest {
  return request({
    entryPoints: [],
    components: [],
    hostRequirements: { securityRequirements: values.map((value) => ({ constraint: 'tls-min', value })) },
  });
}

function tlsHost(value: string): HostCapabilityProfile {
  return hostProfile({ security: [{ constraint: 'tls-min', state: 'supported', value, basis: 'measured' }] });
}

test('RG-R04: duplicate atLeast security requirements collapse to the strictest value in any order', () => {
  const orders = [
    ['1.2.0', '1.3.0'],
    ['1.3.0', '1.2.0'],
    ['1.2.0', '1.3.0', '1.2.0'],
    ['1.3.0', '1.2.0', '1.3.0'],
  ];
  for (const values of orders) {
    const tight = evaluate(securityRequest(values), tlsHost('1.2.0'));
    const tightResult = tight.results.find((item) => item.key === 'security:tls-min' && item.domain === 'security');
    assert.equal(tightResult?.demand.value, '1.3.0', `order ${values.join(' > ')} must demand 1.3.0`);
    assert.equal(tightResult?.outcome, 'violated');
    assert.equal(tight.outcome, 'incompatible');

    const strong = evaluate(securityRequest(values), tlsHost('1.3.0'));
    const strongResult = strong.results.find((item) => item.key === 'security:tls-min' && item.domain === 'security');
    assert.equal(strongResult?.demand.value, '1.3.0');
    assert.equal(strongResult?.outcome, 'satisfied');
    assert.equal(strong.outcome, 'compatible');
  }
});

test('RG-R05: identical duplicate security requirements stay valid', () => {
  const report = evaluate(securityRequest(['1.2.0', '1.2.0']), tlsHost('1.2.0'));
  const result = report.results.find((item) => item.key === 'security:tls-min' && item.domain === 'security');
  assert.equal(result?.demand.value, '1.2.0');
  assert.equal(result?.outcome, 'satisfied');
  assert.equal(report.outcome, 'compatible');
});

test('RG-R06: duplicate equals security requirements with different values are rejected as invalid input', () => {
  const req = request({
    entryPoints: [],
    components: [],
    hostRequirements: {
      securityRequirements: [
        { constraint: 'hsts', value: 'max-age=31536000' },
        { constraint: 'hsts', value: 'max-age=86400' },
      ],
    },
  });
  rejected(req, hostProfile({ security: [{ constraint: 'hsts', state: 'supported', value: 'max-age=31536000', basis: 'measured' }] }), 'RES_CONFLICTING_SECURITY_REQUIREMENT');
});

test('RG-R07: duplicate atLeast values that cannot be ranked are rejected instead of keeping the first', () => {
  rejected(securityRequest(['1.2.0', 'latest']), tlsHost('1.3.0'), 'RES_CONFLICTING_SECURITY_REQUIREMENT');
});

// ---- basis: unmeasured is only the explicit spelling of state: unmeasured ----

test('RG-R08: basis unmeasured on any other state is a structural error for every entry kind', () => {
  const measured = {
    schema: 'kaiwu.host-capability/1',
    profileId: 'guard-host',
    hostKind: 'test/host',
    adapter: { assetId: 'deploy-adapter-test', version: '0.1.0' },
    measuredAt: '2026-12-27T04:00:00Z',
    provides: [],
    features: [],
    protocols: [],
    security: [],
    assumptions: [],
    profileDigest: 'sha256:' + '0'.repeat(64),
  };
  const cases: Array<{ label: string; patch: Record<string, unknown> }> = [
    { label: 'provideEntry', patch: { provides: [{ key: 'compute.cpuMillis', state: 'supported', value: 50, unit: 'ms', basis: 'unmeasured' }] } },
    { label: 'featureEntry', patch: { features: [{ id: 'websocket', state: 'supported', basis: 'unmeasured' }] } },
    { label: 'protocolEntry', patch: { protocols: [{ protocol: 'http', state: 'supported', version: '1.1', basis: 'unmeasured' }] } },
    { label: 'securityEntry', patch: { security: [{ constraint: 'tls-min', state: 'supported', value: '1.2.0', basis: 'unmeasured' }] } },
  ];
  for (const item of cases) {
    const validation = validateHostCapabilityProfile({ ...measured, ...item.patch });
    assert.equal(validation.ok, false, `${item.label} must reject basis unmeasured on a non-unmeasured state`);
    if (!validation.ok) {
      assert.equal(validation.diagnostics.some((diagnostic) => diagnostic.code === 'INVALID_HOST_CAPABILITY_SCHEMA'), true, item.label);
    }
  }

  const compliant = validateHostCapabilityProfile({
    ...measured,
    provides: [{ key: 'compute.cpuMillis', state: 'unmeasured', basis: 'unmeasured' }],
    features: [{ id: 'websocket', state: 'unmeasured', basis: 'unmeasured' }],
    protocols: [{ protocol: 'http', state: 'unmeasured', basis: 'unmeasured' }],
    security: [{ constraint: 'tls-min', state: 'unmeasured', basis: 'unmeasured' }],
  });
  assert.equal(compliant.ok, true, compliant.ok ? '' : JSON.stringify(compliant.diagnostics));
});

test('RG-R09: an unmeasured hard security requirement stays unknown, never compatible', () => {
  const report = evaluate(securityRequest(['1.3.0']), hostProfile({ security: [{ constraint: 'tls-min', state: 'unmeasured', basis: 'unmeasured' }] }));
  const result = report.results.find((item) => item.key === 'security:tls-min' && item.domain === 'security');
  assert.equal(result?.outcome, 'unknown');
  assert.equal(result?.reasonCode, 'CAPABILITY_UNMEASURED');
  assert.equal(report.outcome, 'unknown');
});
