/**
 * Vue 绑定的内容区轨道：与 React 同源同一份 planContentTracks，但落地是两套渲染代码。
 * 只测 React 等于允许 Vue 客户端静默退回单栏，所以这里单独验一遍真实产出。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSSRApp, h } from 'vue';
import { renderToString } from '@vue/server-renderer';
import { createConsoleShellVueBinding } from '../src/bindings/vue.ts';
import { planContentTracks } from '../src/assembly.ts';
import { layoutTracks } from '../../../../../public/contracts/page-layout/src/index.ts';
import { pageLayoutById } from '../../../../../app/page-layouts.ts';

const icon = (iconId: string) => h('i', { 'data-icon': iconId });

function minimalModel() {
  return {
    appTitle: 'Kaiwu',
    workspaceName: '工作区',
    projectCount: 1,
    railTitle: '导航',
    accountName: '账号',
    accountSubtitle: '账号副标题',
    accountInitial: 'A',
    icon,
  };
}

async function render(model: Record<string, unknown>): Promise<string> {
  const { ConsoleShell } = createConsoleShellVueBinding();
  const app = createSSRApp(ConsoleShell as never, { ...model, page: h('p', null, '页面内容') });
  return renderToString(app);
}

describe('Vue 绑定的内容区轨道', () => {
  it('主从分区出两格，页面主体只落一格', async () => {
    const base = layoutTracks(pageLayoutById('split-detail'));
    const plan = planContentTracks('split-detail', {
      ...base,
      regions: base.regions.map((region) => (region.id === 'detail' ? { ...region, content: h('p', null, '从区') } : region)),
    } as never);
    const html = await render({ ...minimalModel(), contentTracks: plan });

    assert.ok(html.includes('data-kw-layout="split-detail"'), 'Vue 侧没消费轨道');
    assert.ok(html.includes('data-layout-region="primary"'), '缺主区');
    assert.ok(html.includes('data-layout-region="detail"'), '缺从区');
    assert.ok(html.includes('<p>从区</p>'), '从区内容没进格子');
    assert.equal((html.match(/id="page"/g) ?? []).length, 1, '页面主体只能落一格');
  });

  it('未给轨道时保持既有单栏结构，不凭空多一层网格', async () => {
    const html = await render(minimalModel());
    assert.ok(!html.includes('data-kw-layout'), '不该出现布局标记');
    assert.ok(!html.includes('kw-content-grid'), '不该出现网格容器');
    assert.ok(html.includes('id="page"'), '页面主体仍要渲染');
  });
});
