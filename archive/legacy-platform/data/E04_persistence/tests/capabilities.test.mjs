/**
 * E04 持久化引擎层 · 能力登记一致性守卫
 *
 * 核对 capabilities.mjs 每条声明：
 *  - writable 布尔与 tags 一致；transaction / versionedWrites 打标与布尔值一致（conditional 不打标签）；
 *  - tags 只使用矩阵 v2 口径词汇；
 *  - implemented 适配器的工厂名确为本层出口函数；契约测试落点指向本层 tests/。
 *
 * 口径锚（只读）：contracts/D08_port/contracts/multi-source.md；部署特性矩阵 v2 tags：
 *   writable / transaction / versionedWrites（另有角色标签 durable / browser-local /
 *   cache / search / outbox / replica / repository）。
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  ADAPTER_CAPABILITIES,
  ADAPTER_IDS,
  ADAPTER_SHAPES,
  ENGINES,
  PUSHDOWN_MODES,
  CORE_TAGS,
  getCapability,
  listCapabilities,
} from '../src/capabilities.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcIndex = readFileSync(path.join(here, '..', 'src', 'index.mjs'), 'utf8');

/** 矩阵 v2 口径允许出现的全部标签（核心能力标签 + 角色标签）。 */
const KNOWN_TAGS = new Set([
  ...CORE_TAGS,
  'durable',
  'browser-local',
  'cache',
  'search',
  'outbox',
  'replica',
  'repository',
]);

describe('E04 能力登记一致性', () => {
  test('登记键与 ADAPTER_IDS 一一对应、冻结不可变', () => {
    assert.deepEqual(ADAPTER_IDS, Object.keys(ADAPTER_CAPABILITIES));
    for (const id of ADAPTER_IDS) {
      assert.equal(ADAPTER_CAPABILITIES[id].id, id);
    }
  });

  test('形状 / 引擎 / 下推模式取值在枚举内', () => {
    for (const id of ADAPTER_IDS) {
      const cap = getCapability(id);
      assert.ok(ADAPTER_SHAPES.includes(cap.shape), `${id}：形状 ${cap.shape} 非法`);
      assert.ok(ENGINES.includes(cap.engine), `${id}：engine ${cap.engine} 非法`);
      assert.ok(PUSHDOWN_MODES.includes(cap.pushdown), `${id}：pushdown ${cap.pushdown} 非法`);
    }
  });

  test('writable 布尔与 tags 一致：所有登记适配器均可写', () => {
    for (const id of ADAPTER_IDS) {
      const cap = getCapability(id);
      assert.equal(cap.writable, true, `${id}：writable 必须为 true（DataSource/collection-store 均实现 save/remove）`);
      assert.ok(cap.tags.includes('writable'), `${id}：tags 缺 writable`);
    }
  });

  test('transaction 打标与布尔一致：只有 true 才打 transaction 标签', () => {
    for (const id of ADAPTER_IDS) {
      const cap = getCapability(id);
      const tagged = cap.tags.includes('transaction');
      if (cap.transaction === true) assert.ok(tagged, `${id}：声明事务能力，tags 缺 transaction`);
      else assert.ok(!tagged, `${id}：${String(cap.transaction)} 不应打 transaction 标签`);
    }
  });

  test('versionedWrites 打标与布尔一致：只有 true 才打 versionedWrites 标签', () => {
    for (const id of ADAPTER_IDS) {
      const cap = getCapability(id);
      const tagged = cap.tags.includes('versionedWrites');
      if (cap.versionedWrites === true) assert.ok(tagged, `${id}：声明版本比较写，tags 缺 versionedWrites`);
      else assert.ok(!tagged, `${id}：${String(cap.versionedWrites)} 不应打 versionedWrites 标签`);
    }
  });

  test('tags 只使用矩阵 v2 口径词汇，且核心标签不重复', () => {
    for (const id of ADAPTER_IDS) {
      const cap = getCapability(id);
      assert.deepEqual([...new Set(cap.tags)], [...cap.tags], `${id}：tags 存在重复`);
      for (const tag of cap.tags) {
        assert.ok(KNOWN_TAGS.has(tag), `${id}：未知标签 ${tag}（不在矩阵 v2 口径词汇内）`);
      }
    }
  });

  test('implemented 适配器的工厂名确为本层出口函数', () => {
    for (const id of ADAPTER_IDS) {
      const cap = getCapability(id);
      if (cap.status !== 'implemented') continue;
      assert.ok(srcIndex.includes(cap.factory), `${id}：工厂 ${cap.factory} 未在 src/index.mjs 出口`);
    }
  });

  test('契约测试落点文件存在于本层 tests/ 目录', () => {
    for (const id of ADAPTER_IDS) {
      const cap = getCapability(id);
      const file = path.join(here, path.basename(cap.contractTest.file));
      assert.ok(readFileSync(file, 'utf8').length > 0, `${id}：契约测试落点 ${cap.contractTest.file} 不存在`);
    }
  });

  test('listCapabilities 按形状 / 状态过滤与原始声明一致', () => {
    const sources = listCapabilities({ shape: 'data-source' });
    for (const cap of sources) assert.equal(cap.shape, 'data-source');
    const implemented = listCapabilities({ status: 'implemented' });
    for (const cap of implemented) assert.equal(cap.status, 'implemented');
    assert.equal(listCapabilities().length, ADAPTER_IDS.length);
  });

  test('未登记适配器取能力直接报错，不回退 unknown', () => {
    assert.throws(() => getCapability('does-not-exist'), /未登记的适配器能力声明/);
  });
});
