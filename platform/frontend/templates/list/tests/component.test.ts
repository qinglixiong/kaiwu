import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ListTemplate, toReactListNode } from '../index.ts';
import { h } from '#kaiwu/view-runtime';
const renderToHtml = (node: unknown, _options?: unknown) => renderToStaticMarkup(toReactListNode(React, node) as React.ReactElement);

describe('template-list 列表页模板 · 区域/状态/属性校验', () => {
  it('正常态：页头 → 工具条 → 集合区 → 底部操作条按标准顺序落位', () => {
    const html = renderToHtml(ListTemplate({
      id: 'projects-list',
      'aria-label': '项目列表页',
      header: h('h1', {}, '项目列表'),
      toolbar: h('div', {}, '搜索与筛选'),
      collection: h('div', {}, '表格集合'),
      footer: h('div', {}, '分页与批量操作'),
    }), { eventHandlers: 'omit' });
    assert.match(html, /<div class="template-list" data-template="list" data-state="normal" id="projects-list" aria-label="项目列表页">/);
    for (const marker of ['data-region="page-header"', 'data-region="toolbar"', 'data-region="collection"', 'data-region="footer"']) {
      assert.ok(html.includes(marker), '缺少区域：' + marker);
    }
    const order = ['page-header', 'toolbar', 'collection', 'footer'].map((region) => html.indexOf(`data-region="${region}"`));
    assert.deepEqual([...order].sort((a, b) => a - b), order, '区域必须按 页头 → 工具条 → 集合区 → 底部 排序');
    assert.match(html, /<section class="template-list__collection" data-region="collection"><div>表格集合<\/div><\/section>/);
  });

  it('加载态：aria-busy、status 播报与四行骨架，不渲染集合内容', () => {
    const html = renderToHtml(ListTemplate({ state: 'loading', collection: h('div', {}, '不应出现') }), { eventHandlers: 'omit' });
    assert.match(html, /data-state="loading"/);
    assert.match(html, /<section class="template-list__collection" data-region="collection" aria-busy="true">/);
    assert.match(html, /data-state-view="loading" role="status" aria-live="polite"/);
    assert.equal((html.match(/template-list__skeleton/g) ?? []).length, 4);
    assert.ok(html.includes('正在加载列表'));
    assert.equal(html.includes('不应出现'), false, '状态视图替换集合内容');
  });

  it('空态/筛选无结果/错误态：内置文案与可定制文案、错误态 role=alert、推荐动作', () => {
    const empty = renderToHtml(ListTemplate({ state: 'empty' }), { eventHandlers: 'omit' });
    assert.match(empty, /data-state-view="empty" role="status"/);
    assert.ok(empty.includes('还没有数据'));
    const noResults = renderToHtml(ListTemplate({ state: 'no-results', stateTitle: '没有匹配项目', stateDescription: '清空筛选后再试', stateAction: h('button', { type: 'button' }, '清空筛选') }), { eventHandlers: 'omit' });
    assert.match(noResults, /data-state-view="no-results" role="status"/);
    assert.ok(noResults.includes('没有匹配项目') && noResults.includes('清空筛选后再试'));
    assert.match(noResults, /<div class="template-list__state-action"><button type="button">清空筛选<\/button><\/div>/);
    const error = renderToHtml(ListTemplate({ state: 'error' }), { eventHandlers: 'omit' });
    assert.match(error, /class="template-list__state is-danger" data-state-view="error" role="alert"/);
    assert.ok(error.includes('列表加载失败'));
  });

  it('批量选中与行操作：保留集合与底部条，状态只用于折叠规则', () => {
    const batch = ListTemplate({ state: 'batch', collection: h('div', {}, '表格'), footer: h('div', {}, '已选 2 项') });
    assert.equal(batch.props['data-state'], 'batch');
    const html = renderToHtml(batch, { eventHandlers: 'omit' });
    assert.ok(html.includes('表格') && html.includes('已选 2 项'));
    const rowActions = renderToHtml(ListTemplate({ state: 'row-actions', collection: h('div', {}, '表行') }), { eventHandlers: 'omit' });
    assert.match(rowActions, /data-state="row-actions"/);
    assert.ok(rowActions.includes('表行'));
  });

  it('可选区域省略时不输出空容器；数组槽位包成 fragment 不产生嵌套数组', () => {
    const bare = renderToHtml(ListTemplate({ collection: h('div', {}, '内容') }), { eventHandlers: 'omit' });
    assert.equal(bare.includes('data-region="page-header"'), false);
    assert.equal(bare.includes('data-region="toolbar"'), false);
    assert.equal(bare.includes('data-region="footer"'), false);
    const multi = renderToHtml(ListTemplate({ header: [h('h1', {}, '标题'), h('span', {}, '说明')] }), { eventHandlers: 'omit' });
    assert.match(multi, /data-region="page-header"><h1>标题<\/h1><span>说明<\/span><\/header>/);
  });

  it('属性校验：未知属性、非法状态与事件属性被拒绝，data/aria 透传', () => {
    assert.throws(() => ListTemplate({ unknown: true } as never), /未登记属性/);
    assert.throws(() => ListTemplate({ state: 'weird' as never }), /不在标准取值内/);
    assert.doesNotMatch(renderToHtml(ListTemplate({ header: h('button', { onClick: () => {} }, '点') })), /\bonclick=/i);
    const html = renderToHtml(ListTemplate({ 'data-case': 'c1', 'aria-current': 'page' }), { eventHandlers: 'omit' });
    assert.match(html, /data-case="c1"/);
    assert.match(html, /aria-current="page"/);
  });
});
