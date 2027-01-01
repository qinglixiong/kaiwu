import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { splitDetail } from '../src/index.ts';
import { validatePageLayoutDeclaration, layoutTracks } from '../../../../public/contracts/page-layout/src/index.ts';

describe('split-detail 资产声明', () => {
  it('通过契约校验，零错误', () => {
    assert.deepEqual(validatePageLayoutDeclaration(splitDetail), { ok: true, errors: [] });
  });

  it('id 与键一致，区与插入点按声明顺序投影', () => {
    assert.equal(splitDetail.id, 'split-detail');
    assert.deepEqual(splitDetail.regions.map((region) => region.id), ['primary', 'detail']);
    assert.deepEqual(splitDetail.insertionPoints.map((point) => point.id), ['primary-content', 'page-actions', 'contextual-detail']);
    assert.deepEqual(splitDetail.requires, ['second-column', 'independent-scrolling', 'floating-layer']);
    assert.equal(layoutTracks(splitDetail).regions.length, 2);
  });
});
