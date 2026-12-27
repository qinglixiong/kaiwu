import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canonicalJson,
  computeProfileDigest,
  digestJson,
  digestObjectExcludingField,
  verifyHostCapabilityProfileDigest,
} from '../src/index.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE = path.resolve(HERE, '..');

test('canonicalJson sorts keys, preserves array order and matches RFC 8785 number formatting', () => {
  assert.equal(canonicalJson({ b: 1, a: [3, 2, 1], c: 'x' }), '{"a":[3,2,1],"b":1,"c":"x"}');
  assert.equal(canonicalJson({ b: { y: 1, x: 2 }, a: null }), '{"a":null,"b":{"x":2,"y":1}}');
  assert.equal(canonicalJson({ negZero: -0, n: 1e21 }), '{"n":1e+21,"negZero":0}');
  assert.equal(canonicalJson('quote"slash\\\n'), '"quote\\"slash\\\\\\n"');
  assert.throws(() => canonicalJson({ bad: Number.NaN }), TypeError);
  assert.throws(() => canonicalJson({ bad: undefined }), TypeError);
});

test('profileDigest excludes its own field and is independent of property insertion order', () => {
  const profile = {
    schema: 'kaiwu.host-capability/1',
    profileId: 'digest-host',
    hostKind: 'test/host',
    adapter: { assetId: 'deploy-adapter-test', version: '0.1.0' },
    measuredAt: null,
    provides: [],
    features: [],
    protocols: [],
    security: [],
    assumptions: [],
  };
  const digest = computeProfileDigest(profile);
  assert.match(digest, /^sha256:[0-9a-f]{64}$/);
  assert.equal(digest, computeProfileDigest({ ...profile, profileDigest: 'sha256:' + '0'.repeat(64) }));
  assert.equal(digest, digestObjectExcludingField({ ...profile, profileDigest: digest }, 'profileDigest'));
  const withDigest = { ...profile, profileDigest: digest };
  assert.equal(verifyHostCapabilityProfileDigest(withDigest), true);
  assert.equal(verifyHostCapabilityProfileDigest({ ...withDigest, profileId: 'tampered' }), false);
  assert.equal(verifyHostCapabilityProfileDigest({ ...withDigest, profileDigest: undefined }), false);
  assert.equal(verifyHostCapabilityProfileDigest({ ...withDigest, provides: [{ key: 'compute.cpuMillis', state: 'supported', basis: 'measured', value: 1 }] }), false);
});

test('fixtures carry real self-excluded digests', () => {
  for (const file of ['host-capability-cloudflare.json', 'host-capability-measured.json']) {
    const profile = JSON.parse(fs.readFileSync(path.join(PACKAGE, 'fixtures/valid', file), 'utf8')) as Record<string, unknown>;
    assert.equal(typeof profile.profileDigest, 'string', file);
    assert.equal(verifyHostCapabilityProfileDigest(profile), true, file);
    assert.notEqual(digestJson({ ...profile, profileDigest: 'x' }), digestJson(profile));
  }
});