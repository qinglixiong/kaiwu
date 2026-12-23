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
import { DEPLOYMENT_KINDS, DEPLOYMENT_PROFILES, profileFor } from '../src/deployment.mjs';
import { isCompatible, eligibleVariants, selectVariant } from '../src/compatibility.mjs';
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
