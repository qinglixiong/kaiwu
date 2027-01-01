/**
 * 布局维度画布：只看真渲染出来的东西，数据用真矩阵（不手搓行）。
 * 重点是三态在界面上确实分开了——把"待接线"画成"可装"，这页就失去意义。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LayoutsView } from '../layouts-view.ts';
import { layoutCarriageMatrix } from '../../../app/layout-carriage.ts';

const html = renderToStaticMarkup(LayoutsView({
  shellIds: ['console', 'topnav'],
  rows: layoutCarriageMatrix(['console', 'topnav'], undefined, { console: true, topnav: false }),
}) as never);

describe('资产中心的布局维度画布', () => {
  it('三套分区都上桌，列轨道与断点退回直接可读', () => {
    for (const marker of ['data-layout="single"', 'data-layout="split-detail"', 'data-layout="two-column"']) {
      assert.ok(html.includes(marker), `缺少 ${marker}`);
    }
    assert.ok(html.includes('minmax(0, 2fr) minmax(0, 1fr)'), '主从的桌面轨道要直接显示');
    assert.ok(html.includes('tablet: detail'), '窄屏退回要写清楚退哪个区');
    assert.ok(html.includes('不退区'), '单栏要显式写不退区，而不是留空');
  });

  it('可插入位置单独一列：插入点、所在区、接受形态与窄屏收起都写出来', () => {
    assert.ok(html.includes('可插入位置'), '缺插入点这一列');
    for (const point of ['primary-content', 'page-actions', 'contextual-detail', 'secondary-content']) {
      assert.ok(html.includes(`data-insertion="${point}"`), `缺插入点 ${point}`);
    }
    assert.ok(html.includes('从区内容'), '接受的形态要说人话');
    assert.ok(html.includes('（tablet、mobile收起）'), '从区会收起的插入点必须标出来');
  });

  it('三态分得开：可装 / 待接线 / 装不了 不能混成一个对勾', () => {
    assert.ok(html.includes('data-state="ready"'), '缺 ready 态');
    assert.ok(html.includes('data-state="contract-only"'), '缺待接线态');
    assert.ok(html.includes('待接线'), '待接线必须以人话出现，不能只留机器状态');
    assert.ok(html.includes('可装'));
  });

  it('缺承载时不吞掉原因：列出缺哪几项', () => {
    const blocked = renderToStaticMarkup(LayoutsView({
      shellIds: ['no-such-shell'],
      rows: layoutCarriageMatrix(['no-such-shell'], undefined, {}),
    }) as never);
    assert.ok(blocked.includes('答复缺失'), '答复读不到要说清是答复缺失，而不是笼统的装不了');
    assert.ok(blocked.includes('data-state="blocked"'));
  });
});

describe('布局画布的真实消费者列', () => {
  const consumers = {
    'split-detail': [{ routeId: 'assets.catalog', layoutId: 'split-detail', source: 'data', sample: 'component=table' }],
  } as const;

  it('每行标出谁跑在上面：路由、来源、样本参数都在', () => {
    const withConsumers = renderToStaticMarkup(LayoutsView({
      shellIds: ['console', 'topnav'],
      rows: layoutCarriageMatrix(['console', 'topnav'], undefined, { console: true, topnav: true }),
      consumers,
    }) as never);
    assert.ok(withConsumers.includes('真实消费者'), '缺台账这一列');
    assert.ok(withConsumers.includes('data-consumer="assets.catalog"'), '真实页面没出现在台账里');
    assert.ok(withConsumers.includes('data-source="data"') && withConsumers.includes('按数据'), '来源要说清是声明还是按数据');
    assert.ok(withConsumers.includes('component=table'), '样本参数要能照着点开');
  });

  it('没有消费者的分区写人话，不留空白格', () => {
    const withConsumers = renderToStaticMarkup(LayoutsView({
      shellIds: ['console'],
      rows: layoutCarriageMatrix(['console'], undefined, { console: true }),
      consumers,
    }) as never);
    assert.ok(withConsumers.includes('还没有页面跑在这个分区上'), '空分区要有明确说法');
  });

  it('求解失败显形在上方，不吞进空白', () => {
    const html = renderToStaticMarkup(LayoutsView({
      shellIds: ['console'],
      rows: layoutCarriageMatrix(['console'], undefined, { console: true }),
      consumers,
      failures: [{ routeId: 'x.y', sample: 'a=1', error: '装载失败' }],
    }) as never);
    assert.ok(html.includes('data-layout-consumer-failures="1"'), '失败数量要显形');
  });
});
