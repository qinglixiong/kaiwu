/**
 * D08 端口 · 部署契约覆盖核对（层内自包含，不反向依赖 J03）。
 * 钉住 deployment.md 必须覆盖：5 种运行拓扑、6 种载体形态、COMBO-01~05 组合规则；
 * capability-declaration.md 必须对齐 schema @2 与 5 个实例端口。
 * 缺条款即红，防止文档与矩阵漂移。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (name) => fs.readFileSync(path.join(here, '..', 'contracts', name), 'utf8');

const deployment = read('deployment.md');
const declaration = read('capability-declaration.md');
const schema = JSON.parse(read('capability-declaration.schema.json'));

const TOPOLOGY_IDS = ['client-only', 'function', 'edge-function', 'full-integrated', 'full-separated'];
const HOSTING_FORM_IDS = ['static', 'paas', 'vm', 'container', 'edge', 'serverless'];
const COMBO_RULE_IDS = ['COMBO-01', 'COMBO-02', 'COMBO-03', 'COMBO-04', 'COMBO-05'];
const INSTANCE_PORTS = ['store', 'auth', 'mail', 'objectStorage', 'event'];

test('deployment.md：5 种运行拓扑全覆盖', () => {
  for (const id of TOPOLOGY_IDS) {
    assert.ok(deployment.includes(`\`${id}\``), `拓扑未覆盖：${id}`);
  }
});

test('deployment.md：6 种载体形态全覆盖', () => {
  for (const id of HOSTING_FORM_IDS) {
    assert.ok(deployment.includes(`### ${id} `) || deployment.includes(`### ${id} ·`), `载体未覆盖：${id}`);
  }
});

test('deployment.md：COMBO-01~05 组合规则逐条点名', () => {
  for (const id of COMBO_RULE_IDS) {
    assert.ok(deployment.includes(id), `组合规则未覆盖：${id}`);
  }
});

test('capability-declaration.md：对齐 schema @2 与实例端口', () => {
  assert.ok(declaration.includes('d08/capability-declaration@2'), '未声明 schema 版本 @2');
  for (const port of INSTANCE_PORTS) {
    assert.ok(declaration.includes(`'${port}'`) || declaration.includes(`\`${port}\``), `端口未覆盖：${port}`);
  }
});

test('schema：@2 常量、5 端口枚举与实例必填字段齐备', () => {
  assert.equal(schema.properties.schema.const, 'd08/capability-declaration@2');
  const instance = schema.properties.instances.items;
  assert.deepEqual(instance.properties.port.enum, INSTANCE_PORTS);
  for (const field of ['adapter', 'port', 'kind', 'requires', 'tags', 'status']) {
    assert.ok(instance.required.includes(field), `实例必填字段缺失：${field}`);
  }
});
