import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertStoreShape, assertStoreContract, assertUninstallClean } from '../src/assertions.ts';
import type { StoreAdapter } from '../src/assertions.ts';

type MemoryRow = Record<string, unknown>;

function memoryAdapter(): { adapter: StoreAdapter; close: () => void } {
  const data = new Map<string, MemoryRow[]>();
  const validate = (c: string): void => { if (!/^[a-z0-9][a-z0-9_-]*$/.test(c)) throw new Error('非法集合名：' + c); };
  const rows = (c: string): MemoryRow[] => {
    validate(c);
    const existing = data.get(c);
    if (existing) return existing;
    const created: MemoryRow[] = [];
    data.set(c, created);
    return created;
  };
  const adapter: StoreAdapter = {
    list: (c: string) => rows(c).map((r) => ({ ...r })),
    get: (c: string, id: string) => { const r = rows(c).find((x) => String(x.id) === String(id)); return r ? { ...r } : null; },
    save: (c: string, row: MemoryRow) => {
      const list = rows(c); const next: MemoryRow = { ...row, id: String(row.id ?? 'id-' + (list.length + 1)) };
      const i = list.findIndex((x) => String(x.id) === next.id);
      if (i >= 0) list[i] = next; else list.push(next);
      return { ...next };
    },
    remove: (c: string, id: string) => { const list = rows(c); const i = list.findIndex((x) => String(x.id) === String(id)); if (i < 0) return false; list.splice(i, 1); return true; },
    transaction: <R>(work: (tx: StoreAdapter) => R): R => work(adapter),
  };
  return { adapter, close: () => data.clear() };
}

describe('contract-helpers 契约套件自测', () => {
  it('形状断言与完整契约通过', () => {
    assert.deepEqual(assertStoreShape(memoryAdapter().adapter), []);
    const result = assertStoreContract({ name: 'memory', createAdapter: memoryAdapter, supports: { transaction: true } });
    assert.deepEqual(result.failures, []);
    assert.equal(result.ok, true);
  });
  it('缺方法与非法输入不吞错', () => {
    const broken = assertStoreContract({ name: 'broken', createAdapter: () => ({ adapter: { list: () => [], get: () => null, save: (c, r) => r, remove: () => true } }) });
    assert.equal(broken.ok, false);
    assert.ok(broken.failures.some((f) => f.includes('非法集合名')));
  });
  it('卸载断言检出跨包残留引用', () => {
    assert.equal(assertUninstallClean([{ relPath: 'a.ts', content: "import { x } from './removed-pack.ts';" }], 'removed-pack'), false);
    assert.equal(assertUninstallClean([{ relPath: 'a.ts', content: 'export const x = 1;' }], 'removed-pack'), true);
  });
});
