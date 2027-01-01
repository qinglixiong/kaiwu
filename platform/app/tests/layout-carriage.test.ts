/**
 * 布局维度矩阵：对着真外壳文件验，不看示例数据。
 * 断言的重点不是"能不能装"，而是缺失项必须以人话出现、列轨道必须与契约投影逐字一致。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { layoutCarriageMatrix } from '../layout-carriage.ts';
import { layoutTracks } from '../../public/contracts/page-layout/src/index.ts';
import { pageLayoutById } from '../page-layouts.ts';
import { DEFAULT_FRONTEND_DIR } from '../icons.ts';

const matrix = layoutCarriageMatrix(['console', 'topnav'], DEFAULT_FRONTEND_DIR, { console: true, topnav: false });
const row = (id: string) => {
  const found = matrix.find((item) => item.layoutId === id);
  assert.ok(found, `缺少分区行 ${id}`);
  return found;
};

describe('资产中心的布局维度矩阵', () => {
  it('插入点写在行上：往哪插、插在哪个区、接受什么、窄屏收不收，一眼能读完', () => {
    const split = row('split-detail');
    assert.deepEqual(split.insertionPoints.map((p) => `${p.id}@${p.region}:${p.accepts.join('/')}`), [
      'primary-content@primary:内容',
      'page-actions@primary:动作',
      'contextual-detail@detail:从区内容',
    ]);
    assert.deepEqual(split.insertionPoints.find((p) => p.id === 'contextual-detail')?.hiddenOn, ['tablet', 'mobile'], '从区在窄屏收起，插入点也要跟着标');
    assert.deepEqual(row('single').insertionPoints.map((p) => p.id), ['primary-content', 'page-actions']);
    assert.deepEqual(row('two-column').insertionPoints.find((p) => p.id === 'primary-content')?.accepts, ['内容', '动作'], '动作也要能插在双栏主区');
  });

  it('三套分区都在，列轨道与契约投影逐字一致（矩阵不得二次计算）', () => {
    assert.deepEqual(matrix.map((item) => item.layoutId), ['single', 'split-detail', 'two-column']);
    for (const item of matrix) {
      assert.equal(item.columns, layoutTracks(pageLayoutById(item.layoutId)).columns, `${item.layoutId} 的列轨道与投影不一致`);
    }
    assert.equal(row('split-detail').columns, 'minmax(0, 2fr) minmax(0, 1fr)');
  });

  it('断点下退出哪些区直接写在行上，用户不用去读契约', () => {
    assert.equal(row('split-detail').retreat, 'tablet: detail，mobile: detail');
    assert.equal(row('two-column').retreat, 'mobile: secondary');
    assert.equal(row('single').retreat, '');
  });

  it('console 三套都能装，且答复文件可读', () => {
    for (const item of matrix) {
      const cell = item.cells.find((candidate) => candidate.shellId === 'console');
      assert.equal(cell?.state, 'ready', `console 应能装 ${item.layoutId}，缺：${cell?.missing.join(' / ')}`);
      assert.equal(cell?.answerReadable, true);
    }
  });

  it('契约答了但绑定没接：必须显形为待接线，不能显示成能装', () => {
    const cell = row('split-detail').cells.find((candidate) => candidate.shellId === 'topnav');
    assert.equal(cell?.answered, true, 'topnav 的答复文件声明了三条承载');
    assert.equal(cell?.ready, false);
    assert.equal(cell?.state, 'contract-only', '答复为真、实现未到，界面要显示待接线而不是对勾');
  });

  it('未注册的外壳不假装能装：答复读不到就明确标出', () => {
    const unknown = layoutCarriageMatrix(['no-such-shell'], DEFAULT_FRONTEND_DIR);
    const cell = unknown[0]?.cells[0];
    assert.equal(cell?.state, 'blocked');
    assert.equal(cell?.answerReadable, false);
  });
});
