/**
 * 页面布局使用声明：装配期就要判死，不能等渲染出来发现错位。
 * 断言重点是把三类错分别抓出来，且错误信息里带「实际可用的插入点」——报错要能直接改。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertPageLayoutUsage } from '../page-layout-usage.ts';
import { pageResult } from '../page-result.ts';

describe('页面布局使用声明的装配期校验', () => {
  it('没声明分区：按单栏默认放行，不要求每个页面都写插入点', () => {
    assert.equal(assertPageLayoutUsage(undefined), 'single');
    assert.equal(assertPageLayoutUsage({}), 'single');
    assert.equal(assertPageLayoutUsage({ layout: 'single' }), 'single');
  });

  it('主从 + 内容插入点：通过', () => {
    assert.equal(
      assertPageLayoutUsage({ layout: 'split-detail', insertions: [{ point: 'primary-content', kind: 'content' }] }),
      'split-detail',
    );
  });

  it('插到分区没有的插入点：装配期报错并列出实际可用的插入点', () => {
    assert.throws(
      () => assertPageLayoutUsage({ layout: 'split-detail', insertions: [{ point: 'aside', kind: 'content' }] }, '订单详情'),
      (error: Error) => {
        assert.match(error.message, /插入点「aside」不在分区「split-detail」提供的插入点内/);
        assert.match(error.message, /primary-content/);
        assert.match(error.message, /contextual-detail/);
        return true;
      },
    );
  });

  it('内容形态不被该插入点接受：报错说清它接受什么', () => {
    assert.throws(
      () => assertPageLayoutUsage({ layout: 'split-detail', insertions: [{ point: 'primary-content', kind: 'detail' }] }),
      /不接受内容形态「detail」（接受：content）/,
    );
  });

  it('声明了分区但没有任何内容形态：报 missing-content-insertion，内容区无处承载', () => {
    assert.throws(
      () => assertPageLayoutUsage({ layout: 'split-detail', insertions: [{ point: 'contextual-detail', kind: 'detail' }] }),
      /missing-content-insertion/,
    );
  });

  it('声明了分区却没声明插入点：直接判死，不猜页面想放哪', () => {
    assert.throws(
      () => assertPageLayoutUsage({ layout: 'two-column' }, '合同列表'),
      /页面 合同列表 声明了分区 two-column，但没有声明插入点.*missing-content-insertion/,
    );
  });

  it('同一插入点重复声明：形状校验先拦下来', () => {
    assert.throws(
      () => assertPageLayoutUsage({
        layout: 'split-detail',
        insertions: [{ point: 'primary-content', kind: 'content' }, { point: 'primary-content', kind: 'actions' }],
      }),
      /重复声明/,
    );
  });

  it('页面结果透传插入点：调用方写一次，装配处拿到的就是同一份', () => {
    const insertions = [{ point: 'primary-content', kind: 'content' }, { point: 'contextual-detail', kind: 'detail' }] as const;
    const result = pageResult('订单详情', null, 'split-detail', insertions);
    assert.equal(result.layout, 'split-detail');
    assert.deepEqual(result.insertions, insertions);
    assert.equal(assertPageLayoutUsage(result), 'split-detail');
  });
});
