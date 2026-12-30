/** 页面模板的平台预览渲染适配器：与组件预览同一工作台，只把模板公开入口与组件公开入口组合成整页。
 *
 * 分工：资产包声明 stories 与口径（区域/状态/多端规则）；本层用真实组件给模板注入示例内容，
 * 按端切换集合区形态（桌面表格、平板隐藏次要列、手机卡片列表），不复制模板结构或外观数值。
 */
import { ASSET_COMPONENT_STYLESHEETS } from '../../assets.ts';
import { renderIconSprite } from '../../icons.ts';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReactButton, ReactInput, ReactListTemplate, ReactSelect, ReactTable } from '../../renderers/react/ui.ts';
import type { AssetPreviewEnd, AssetPreviewRenderer, AssetPreviewStory } from '../../../public/contracts/asset-preview/src/index.ts';

const h = React.createElement;
const Button = ReactButton as unknown as React.ComponentType<Record<string, unknown>>;
const Input = ReactInput as unknown as React.ComponentType<Record<string, unknown>>;
const Select = ReactSelect as unknown as React.ComponentType<Record<string, unknown>>;
const Table = ReactTable as unknown as React.ComponentType<Record<string, unknown>>;
const ListTemplate = ReactListTemplate as unknown as React.ComponentType<Record<string, unknown>>;
const escapeHtml = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));

const DOC_CSS = `
html, body { margin: 0; }
body { background: var(--kw-s-color-surface-canvas); color: var(--kw-s-color-label-primary); font: var(--kw-s-weight-body) var(--kw-s-font-body)/var(--kw-s-leading-body) var(--kw-s-font-family-text); }
.tpl-preview { box-sizing: border-box; min-block-size: 100vh; padding: var(--kw-s-space-section); display: flex; flex-direction: column; gap: var(--kw-s-space-section); max-inline-size: 100%; }
.tpl-demo-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kw-s-space-field); inline-size: 100%; }
.tpl-demo-head-text { display: flex; flex-direction: column; gap: var(--kw-s-space-half); min-inline-size: 0; }
.tpl-demo-title { margin: 0; font: var(--kw-s-weight-heading) var(--kw-s-font-page-title)/var(--kw-s-leading-title) var(--kw-s-font-family-text); }
.tpl-demo-sub { margin: 0; color: var(--kw-s-color-label-secondary); font: var(--kw-s-weight-body) var(--kw-s-font-body)/var(--kw-s-leading-body) var(--kw-s-font-family-text); }
.tpl-demo-actions { display: flex; flex-wrap: wrap; gap: var(--kw-s-space-inline); margin-inline-start: auto; }
.tpl-demo-field { display: flex; flex-direction: column; gap: var(--kw-s-space-half); min-inline-size: 0; }
.tpl-demo-label { font: var(--kw-s-weight-body) var(--kw-s-font-caption)/var(--kw-s-leading-caption) var(--kw-s-font-family-text); color: var(--kw-s-color-label-secondary); }
.tpl-demo-views { display: flex; gap: var(--kw-s-space-half); align-items: center; }
.tpl-demo-pager { display: flex; flex-wrap: wrap; align-items: center; gap: var(--kw-s-space-inline); inline-size: 100%; justify-content: space-between; }
.tpl-demo-meta { color: var(--kw-s-color-label-secondary); font: var(--kw-s-weight-body) var(--kw-s-font-caption)/var(--kw-s-leading-caption) var(--kw-s-font-family-text); }
.tpl-demo-pages { display: flex; gap: var(--kw-s-space-half); align-items: center; }
.tpl-demo-cards { display: grid; gap: var(--kw-s-space-field); margin: 0; padding: 0; list-style: none; }
.tpl-demo-card { display: flex; flex-direction: column; gap: var(--kw-s-space-half); padding: var(--kw-s-space-card); background: var(--kw-s-color-surface-panel); border: var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1); border-radius: var(--kw-s-radius-card); }
.tpl-demo-card strong { font: var(--kw-s-weight-heading) var(--kw-s-font-label)/var(--kw-s-leading-body) var(--kw-s-font-family-text); }
.tpl-demo-card span { color: var(--kw-s-color-label-secondary); font: var(--kw-s-weight-body) var(--kw-s-font-caption)/var(--kw-s-leading-caption) var(--kw-s-font-family-text); }
.tpl-demo-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 21rem), 1fr)); gap: var(--kw-s-space-section); align-items: start; }
.tpl-demo-case { display: flex; flex-direction: column; gap: var(--kw-s-space-field); min-inline-size: 0; }
.tpl-demo-case > h2 { margin: 0; font: var(--kw-s-weight-body) var(--kw-s-font-label)/var(--kw-s-leading-caption) var(--kw-s-font-family-text); color: var(--kw-s-color-label-tertiary); }
`;

const ICONS: readonly string[] = ['plus', 'download', 'filter', 'refresh-cw', 'circle-check', 'circle-alert', 'x', 'chevron-left', 'chevron-right', 'search'];
const ROWS: ReadonlyArray<{ id: string; name: string; status: string; owner: string; updated: string }> = [
  { id: 'row-1', name: '平台概览页改版', status: '进行中', owner: '林可', updated: '今天 09:12' },
  { id: 'row-2', name: '资产目录检索优化', status: '已评审', owner: '周行', updated: '昨天 18:40' },
  { id: 'row-3', name: '多端预览回归', status: '进行中', owner: '陈舟', updated: '昨天 15:05' },
  { id: 'row-4', name: '模板资产接入', status: '草稿', owner: '林可', updated: '12-28 11:20' },
];

function docPage(options: { title: string; theme: string; body: string; frontendDir: string }): string {
  const links = ASSET_COMPONENT_STYLESHEETS.map((href) => `<link rel="stylesheet" href="${href}">`).join('\n');
  return `<!doctype html>
<html lang="zh-CN" data-theme="${options.theme === 'dark' ? 'cockpit-dark' : 'cockpit'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.title)}</title>
${links}
<style>${DOC_CSS}</style>
</head>
<body>
${renderIconSprite(ICONS, options.frontendDir)}
<main class="tpl-preview">${options.body}</main>
</body>
</html>`;
}

function demoHeader(): React.ReactElement {
  return h('div', { className: 'tpl-demo-head' },
    h('div', { className: 'tpl-demo-head-text' },
      h('h1', { className: 'tpl-demo-title' }, '文章列表'),
      h('p', { className: 'tpl-demo-sub' }, `共 ${ROWS.length} 篇 · 最近更新于今天 09:12`)),
    h('div', { className: 'tpl-demo-actions' },
      h(Button, { variant: 'plain', icon: 'download' }, '导出'),
      h(Button, { icon: 'plus' }, '新建文章')));
}

function demoField(label: string, control: React.ReactNode): React.ReactElement {
  return h('div', { className: 'tpl-demo-field' },
    h('span', { className: 'tpl-demo-label' }, label), control);
}

function demoToolbar(): React.ReactElement {
  return h(React.Fragment, null,
    demoField('搜索', h(Input, { type: 'search', name: 'q', placeholder: '搜索标题、作者…', 'aria-label': '搜索标题或作者' })),
    demoField('状态', h(Select, {
      name: 'status', 'aria-label': '状态筛选',
      options: [{ value: 'all', label: '全部状态' }, { value: 'doing', label: '进行中' }, { value: 'review', label: '已评审' }, { value: 'draft', label: '草稿' }],
    })),
    demoField('操作', h('div', { className: 'tpl-demo-views' },
      h(Button, { variant: 'plain', size: 'sm', icon: 'filter' }, '筛选'),
      h(Button, { variant: 'text', size: 'sm', 'aria-pressed': 'true' }, '列表'),
      h(Button, { variant: 'text', size: 'sm', 'aria-pressed': 'false' }, '卡片'))));
}

function demoCollection(end: AssetPreviewEnd): React.ReactElement {
  if (end === 'mobile') {
    return h('ul', { className: 'tpl-demo-cards' },
      ROWS.map((row) => h('li', { key: row.id, className: 'tpl-demo-card' },
        h('strong', null, row.name),
        h('span', null, `${row.status} · 负责人 ${row.owner}`),
        h('span', null, `更新于 ${row.updated}`))));
  }
  const columns = [
    { field: 'name', headerName: '标题', sortable: false, resizable: false, filterable: false },
    { field: 'status', headerName: '状态', sortable: false, resizable: false, filterable: false },
    { field: 'owner', headerName: '负责人', sortable: false, resizable: false, filterable: false },
    ...(end === 'desktop' ? [{ field: 'updated', headerName: '更新时间', sortable: false, resizable: false, filterable: false }] : []),
  ];
  return h(Table, { columns, rows: ROWS.map((row) => ({ ...row })), rowKey: 'id', 'aria-label': '文章列表' });
}

function demoFooter(batch = false): React.ReactElement {
  if (batch) {
    return h('div', { className: 'tpl-demo-pager' },
      h('span', { className: 'tpl-demo-meta' }, '已选 2 项'),
      h('div', { className: 'tpl-demo-pages' },
        h(Button, { variant: 'plain', size: 'sm', icon: 'filter' }, '批量移动'),
        h(Button, { variant: 'plain', size: 'sm', tone: 'danger' }, '批量删除'),
        h(Button, { variant: 'text', size: 'sm' }, '取消选择')));
  }
  return h('div', { className: 'tpl-demo-pager' },
    h('span', { className: 'tpl-demo-meta' }, `共 ${ROWS.length} 条 · 每页 10 条`),
    h('div', { className: 'tpl-demo-pages' },
      h(Button, { variant: 'plain', size: 'sm', icon: 'chevron-left', 'aria-label': '上一页', disabled: true }),
      h('span', { className: 'tpl-demo-meta' }, '第 1 / 1 页'),
      h(Button, { variant: 'plain', size: 'sm', icon: 'chevron-right', 'aria-label': '下一页', disabled: true })));
}

function caseBlock(title: string, node: React.ReactNode): string {
  return `<div class="tpl-demo-case"><h2>${escapeHtml(title)}</h2>${renderToStaticMarkup(h(React.Fragment, null, node))}</div>`;
}

function normalStory(end: AssetPreviewEnd): string {
  return renderToStaticMarkup(h(ListTemplate, {
    state: 'normal',
    header: demoHeader(),
    toolbar: demoToolbar(),
    collection: demoCollection(end),
    footer: demoFooter(),
  }));
}

function statesStory(end: AssetPreviewEnd): string {
  const header = demoHeader();
  const cases = [
    caseBlock('加载态', h(ListTemplate, { state: 'loading', header })),
    caseBlock('首次空态', h(ListTemplate, { state: 'empty', header, stateAction: h(Button, null, '新建文章') })),
    caseBlock('筛选无结果', h(ListTemplate, { state: 'no-results', header, stateAction: h(Button, { variant: 'plain' }, '清空筛选') })),
    caseBlock('加载失败', h(ListTemplate, { state: 'error', header, stateAction: h(Button, { variant: 'plain', icon: 'refresh-cw' }, '重试') })),
    caseBlock('批量选中（底部操作条）', h(ListTemplate, { state: 'batch', header, toolbar: demoToolbar(), collection: demoCollection(end), footer: demoFooter(true) })),
  ];
  return `<div class="tpl-demo-grid">${cases.join('')}</div>`;
}

/** 由统一应用按 frontendDir 注入资产根；渲染器只消费模板与组件公开入口。 */
export function createTemplateListRenderer(frontendDir: string): AssetPreviewRenderer {
  return (story: AssetPreviewStory, options) => {
    const variant = String(story.props?.variant ?? 'normal');
    return docPage({
      title: '列表页模板 · 实时预览',
      theme: options.theme,
      frontendDir,
      body: variant === 'states' ? statesStory(options.end) : normalStory(options.end),
    });
  };
}
