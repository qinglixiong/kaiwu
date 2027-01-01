import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { twoColumn } from '../src/index.ts';
import { validatePageLayoutDeclaration, layoutTracks } from '../../../../public/contracts/page-layout/src/index.ts';

describe('two-column 资产声明', () => {
  it('通过契约校验，零错误', () => {
    assert.deepEqual(validatePageLayoutDeclaration(twoColumn), { ok: true, errors: [] });
  });

  it('id 与键一致，区与插入点按声明顺序投影', () => {
    assert.equal(twoColumn.id, 'two-column');
    assert.deepEqual(twoColumn.regions.map((region) => region.id), ['primary', 'secondary']);
    assert.deepEqual(twoColumn.insertionPoints.map((point) => point.id), ['primary-content', 'secondary-content']);
    assert.deepEqual(twoColumn.requires, ['second-column', 'independent-scrolling']);
    assert.equal(layoutTracks(twoColumn).regions.length, 2);
  });
});
