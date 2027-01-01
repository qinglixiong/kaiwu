import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveShellAlgorithm, type ShellLayoutAlgorithm } from '../../public/contracts/shell-layout/src/index.ts';

function algorithm(id: string, extra: Partial<ShellLayoutAlgorithm> = {}): ShellLayoutAlgorithm {
  return {
    schema: 'kaiwu.shell-layout/2',
    id,
    title: id,
    source: { product: 'Kaiwu', kind: 'chosen', basis: '测试夹具：只验合并逻辑，不指向任何产品' },
    primary: 'content',
    containers: { content: [{ slot: 'main', section: 'body' }] },
    grid: {
      areas: ['side header', 'side content'],
      columns: [{ kind: 'fixed', px: 232 }, { kind: 'flex', weight: 1, min: 320 }],
      rows: [{ kind: 'fixed', px: 48 }, { kind: 'flex', weight: 1 }],
    },
    ...extra,
  };
}

test('参数档只写要变的轴：rows 覆盖，columns 仍继承基线', () => {
  const base = algorithm('standard');
  const compact = algorithm('compact', {
    extends: 'standard',
    grid: {
      areas: ['side header', 'side content'],
      columns: [{ kind: 'fixed', px: 232 }, { kind: 'flex', weight: 1, min: 320 }],
      rows: [{ kind: 'fixed', px: 40 }, { kind: 'flex', weight: 1 }],
    },
  });
  const resolution = resolveShellAlgorithm('compact', [base, compact]);
  assert.equal(resolution.ok, true);
  assert.equal(resolution.algorithm?.grid.rows[0]?.kind === 'fixed' ? (resolution.algorithm.grid.rows[0] as { px: number }).px : null, 40);
  assert.deepEqual(resolution.algorithm?.grid.columns, base.grid.columns);
  assert.equal(resolution.algorithm?.id, 'compact');
  assert.equal(resolution.algorithm?.extends, 'standard');
});

test('参数档只写 rows 一段文字时，其余轴照旧继承（不要求整份栅格抄一遍）', () => {
  const base = algorithm('standard');
  const onlyRows = {
    schema: 'kaiwu.shell-layout/2',
    id: 'tall',
    title: '高行',
    extends: 'standard',
    grid: { rows: [{ kind: 'fixed', px: 64 }, { kind: 'flex', weight: 1 }] },
  } as unknown as ShellLayoutAlgorithm;
  const resolution = resolveShellAlgorithm('tall', [base, onlyRows]);
  assert.equal(resolution.ok, true);
  assert.deepEqual(resolution.algorithm?.grid.areas, base.grid.areas);
  assert.deepEqual(resolution.algorithm?.grid.columns, base.grid.columns);
});

test('继承不存在的算法当场报错，不静默降级成半份声明', () => {
  const orphan = algorithm('orphan', { extends: 'missing' });
  const resolution = resolveShellAlgorithm('orphan', [orphan]);
  assert.equal(resolution.ok, false);
  assert.equal(resolution.algorithm, null);
  assert.match(resolution.errors.join('\n'), /missing 不存在/);
});

test('参数档成环当场报错', () => {
  const a = algorithm('a', { extends: 'b' });
  const b = algorithm('b', { extends: 'a' });
  const resolution = resolveShellAlgorithm('a', [a, b]);
  assert.equal(resolution.ok, false);
  assert.match(resolution.errors.join('\n'), /成环/);
});
