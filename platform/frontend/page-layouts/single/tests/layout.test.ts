import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { single } from '../src/index.ts';
import { validatePageLayoutDeclaration, layoutTracks } from '../../../../public/contracts/page-layout/src/index.ts';

describe('single 资产声明', () => {
  it('通过契约校验，零错误', () => {
    assert.deepEqual(validatePageLayoutDeclaration(single), { ok: true, errors: [] });
  });

  it('id 与键一致，区与插入点按声明顺序投影', () => {
    assert.equal(single.id, 'single');
    assert.deepEqual(single.regions.map((region) => region.id), ['primary']);
    assert.deepEqual(single.insertionPoints.map((point) => point.id), ['primary-content', 'page-actions']);
    assert.deepEqual(single.requires, []);
    assert.equal(layoutTracks(single).regions.length, 1);
  });
});
