import test from 'node:test';
import assert from 'node:assert/strict';
import { createReportRowProjection } from '#e05';

test('E05 大报表快照读模型：快照/增量 upsert/删除与事件折叠', () => {
  const model = createReportRowProjection({ name: 'report_rows' });
  assert.equal(model.projection.id, 'report_rows@v1');
  const out = model.fold([
    { position: 1, type: 'snapshot', data: { rows: [{ id: 'a', amount: 10 }, { id: 'b', amount: 20 }] } },
    { position: 2, type: 'row_changed', data: { op: 'upsert', row: { id: 'c', amount: 30 } } },
    { position: 3, type: 'row_changed', data: { op: 'upsert', row: { id: 'a', amount: 11 } } },
    { position: 4, type: 'row_changed', data: { op: 'remove', id: 'b' } },
  ]);
  assert.equal(out.applied, 4);
  assert.deepEqual(model.rows(), [{ id: 'a', amount: 11 }, { id: 'c', amount: 30 }]);
  assert.equal(model.size(), 2);
  model.setRows([{ id: 'x', amount: 1 }]);
  assert.deepEqual(model.rows(), [{ id: 'x', amount: 1 }]);
});
