/** 基础组件的平台预览渲染适配器：与外壳预览同一套 stories / 同一工作台，只把组件公开入口组合成整页。
 *
 * 分工：资产包声明 stories（哪个组件、哪些端与主题、故事变体）；本层负责把同一份组件源码渲染成
 * 可运行页面，并按变体组合成"先看什么、再看什么"的样例——组件代码一变，预览跟着变，不复制外观数值。
 */
import fs from 'node:fs';
import path from 'node:path';
import { ASSET_COMPONENT_STYLESHEETS } from '../assets.ts';
import { renderIconSprite } from '../icons.ts';
import { Button } from '../../frontend/components/button/src/button.ts';
import { Dialog } from '../../frontend/components/dialog/src/component.ts';
import { Input } from '../../frontend/components/input/src/component.ts';
import { Select } from '../../frontend/components/select/src/component.ts';
import { Table } from '../../frontend/components/table/src/table.ts';
import { renderTabs } from '../../frontend/components/tabs/src/tabs.ts';
import { Toast } from '../../frontend/components/toast/src/toast.ts';
import type { AssetPreviewRenderer, AssetPreviewStory } from '../../public/contracts/asset-preview/src/index.ts';
import { escapeHtml, renderVNode } from './vnode-html.ts';

const DOC_CSS = `
html, body { margin: 0; }
body { background: var(--kw-s-color-surface-canvas); color: var(--kw-s-color-label-primary); font: var(--kw-s-weight-body) var(--kw-s-font-body)/var(--kw-s-leading-body) var(--kw-s-font-family-text); }
.demo-page { display: grid; grid-template-columns: repeat(auto-fit, minmax(22rem, 1fr)); align-content: start; gap: var(--kw-s-space-card); padding: var(--kw-s-space-section); box-sizing: border-box; min-block-size: 100vh; }
.demo-group { display: flex; flex-direction: column; gap: var(--kw-s-space-field); min-inline-size: 0; padding: var(--kw-s-space-card); border: var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1); border-radius: var(--kw-s-radius-card); background: var(--kw-s-color-surface-panel); }
.demo-group--wide { grid-column: 1 / -1; }
.demo-group-title { margin: 0; font: var(--kw-s-weight-body) var(--kw-s-font-label)/var(--kw-s-leading-caption) var(--kw-s-font-family-text); color: var(--kw-s-color-label-tertiary); }
.demo-row { display: flex; flex-wrap: wrap; gap: var(--kw-s-space-field); align-items: flex-start; }
.demo-col { display: flex; flex-direction: column; gap: var(--kw-s-space-field); min-inline-size: 0; }
.demo-row > .demo-col { flex: 1 1 14rem; }
.demo-note-block { margin: 0; color: var(--kw-s-color-label-tertiary); font: var(--kw-s-weight-body) var(--kw-s-font-caption)/var(--kw-s-leading-caption) var(--kw-s-font-family-text); }
.demo-note { margin: 0; color: var(--kw-s-color-label-tertiary); font: var(--kw-s-weight-body) var(--kw-s-font-caption)/var(--kw-s-leading-caption) var(--kw-s-font-family-text); }
.demo-toast-stack { display: flex; flex-direction: column; gap: var(--kw-s-space-field); inline-size: min(100%, 22.5rem); }
`;

/** 组件样例共用文档壳：只加载令牌、基础与组件外观，不加载任何外壳布局样式。 */
function docPage(options: { title: string; theme: string; skin: string; body: string; icons: readonly string[]; frontendDir: string }): string {
  const links = ASSET_COMPONENT_STYLESHEETS.map((href) => `<link rel="stylesheet" href="${href}">`).join('\n');
  return `<!doctype html>
<html lang="zh-CN" data-theme="${options.theme === 'dark' ? 'cockpit-dark' : 'cockpit'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(options.title)}</title>
${links}
<style>${DOC_CSS}${options.skin}</style>
</head>
<body>
${options.icons.length > 0 ? renderIconSprite(options.icons, options.frontendDir) : ''}
<main class="demo-page">${options.body}</main>
</body>
</html>`;
}

/** 单元格可以是已渲染的 HTML 片段，也可以是组件产出的 VNode；统一在这里序列化一次。 */
function html(node: unknown): string {
  return typeof node === 'string' ? node : renderVNode(node as never);
}

function group(title: string, body: unknown, note?: string): string {
  return `<section class="demo-group"><h2 class="demo-group-title">${escapeHtml(title)}</h2>${html(body)}${note ? `<p class="demo-note">${escapeHtml(note)}</p>` : ''}</section>`;
}

/** 需要整行铺开的样例（表格、对话框背景）用同一张卡片，只是跨满网格。 */
function wideGroup(title: string, body: unknown, note?: string): string {
  return group(title, body, note).replace('class="demo-group"', 'class="demo-group demo-group--wide"');
}

function row(...cells: unknown[]): string {
  return `<div class="demo-row">${cells.map(html).join('')}</div>`;
}

function col(...cells: unknown[]): string {
  return `<div class="demo-col">${cells.map(html).join('')}</div>`;
}

function note(text: string): string {
  return `<p class="demo-note-block">${escapeHtml(text)}</p>`;
}

const BUTTON_ICONS = ['plus', 'download', 'trash-2', 'filter', 'save', 'refresh-cw', 'circle-check', 'circle-alert', 'info', 'triangle-alert', 'x'];

function buttonScene(variant: string | undefined): SceneResult {
  if (variant === 'states') {
    const body = [
      group('三种形态：实心、描边、纯文字', row(
        Button({ variant: 'solid' }, '实心按钮'),
        Button({ variant: 'plain' }, '描边按钮'),
        Button({ variant: 'text' }, '纯文字按钮'),
      )),
      group('状态：默认、禁用、加载中与链接行为', row(
        Button({}, '默认'),
        Button({ disabled: true }, '禁用'),
        Button({ loading: true }, '保存中'),
        Button({ variant: 'plain', href: '#demo' }, '这是链接'),
      ), '禁用与加载中同时移除点击行为，链接形态保留按钮外观却不伪装 button 语义。'),
      group('图标位置与纯图标', row(
        Button({ icon: 'plus' }, '新建'),
        Button({ icon: 'download', iconPosition: 'end' }, '导出'),
        Button({ icon: 'trash-2', variant: 'plain', tone: 'danger', 'aria-label': '删除' }),
      )),
    ].join('');
    return { body, icons: BUTTON_ICONS, skins: ['button'] };
  }
  const tones = ['brand', 'danger', 'success', 'warning', 'info'] as const;
  const toneLabel: Record<(typeof tones)[number], string> = { brand: '品牌', danger: '危险', success: '成功', warning: '警告', info: '信息' };
  const byVariant = ['solid', 'plain', 'text'] as const;
  const body = [
    ...byVariant.map((variant) => group(`${variant === 'solid' ? '实心' : variant === 'plain' ? '描边' : '纯文字'}（五种语气）`, row(
      ...tones.map((tone) => Button({ variant, tone }, toneLabel[tone])),
    ))),
    group('三种尺寸', row(
      Button({ size: 'sm' }, '小号'),
      Button({ size: 'md' }, '标准'),
      Button({ size: 'lg' }, '大号'),
    ), '尺寸只改高度与内边距，字重、语气与状态不变。'),
  ].join('');
  return { body, icons: BUTTON_ICONS, skins: ['button'] };
}

function inputScene(variant: string | undefined): SceneResult {
  if (variant === 'sizes') {
    const body = [
      group('三种尺寸', col(
        Input({ id: 'in-sm', label: '小号', size: 'sm', placeholder: 'sm' }),
        Input({ id: 'in-md', label: '标准', size: 'md', placeholder: 'md' }),
        Input({ id: 'in-lg', label: '大号', size: 'lg', placeholder: 'lg' }),
      )),
      group('输入类型', col(
        Input({ id: 'in-search', type: 'search', label: '搜索', placeholder: '搜索资产' }),
        Input({ id: 'in-number', type: 'number', label: '数量', value: 12, min: 1, max: 99 }),
        Input({ id: 'in-date', type: 'date', label: '截止日期' }),
      )),
    ].join('');
    return { body, icons: [], skins: ['input'] };
  }
  const body = [
    group('默认与提示', col(
      Input({ id: 'in-name', label: '项目名称', placeholder: '例如：开物平台', hint: '用户能看懂的名字，可随时改' }),
    )),
    group('校验失败与必填', col(
      Input({ id: 'in-email', label: '邮箱', value: 'not-an-email', error: '邮箱格式不正确', required: true }),
    ), '错误文案走 aria-describedby，读屏能听到原因，不只靠红框。'),
    group('禁用与只读', col(
      Input({ id: 'in-ws', label: '工作区 ID', value: 'ws-1024', disabled: true }),
      Input({ id: 'in-token', label: '访问令牌', value: 'kw_live_7f3a…', readonly: true }),
    ), '只读值仍可选中复制，禁用值不参与提交和焦点顺序。'),
  ].join('');
  return { body, icons: [], skins: ['input'] };
}

const SELECT_ICONS = ['chevron-down'];

function selectScene(variant: string | undefined): SceneResult {
  const options = [
    { value: 'draft', label: '草稿' },
    { value: 'review', label: '评审中' },
    { value: 'shipped', label: '已发布' },
  ];
  if (variant === 'sizes') {
    const body = [
      group('三种尺寸', col(
        Select({ id: 'sel-sm', label: '小号', size: 'sm', options, value: 'draft' }),
        Select({ id: 'sel-md', label: '标准', size: 'md', options, value: 'review' }),
        Select({ id: 'sel-lg', label: '大号', size: 'lg', options, value: 'shipped' }),
      )),
      group('异常与禁用', col(
        Select({ id: 'sel-invalid', label: '状态（校验失败）', options, value: 'draft', invalid: true }),
        Select({ id: 'sel-disabled', label: '状态（禁用）', options, value: 'shipped', disabled: true }),
      )),
    ].join('');
    return { body, icons: SELECT_ICONS, skins: ['select'] };
  }
  const body = [
    group('默认与已选', row(
      col(Select({ id: 'sel-empty', label: '项目状态', options, placeholder: '请选择状态' })),
      col(Select({ id: 'sel-picked', label: '项目状态（已选）', options, value: 'review' })),
    )),
    group('展开：当前焦点项与已选项', `${note('展开时列表用 listbox 语义，方向键移动焦点，回车确认。')}${row(
      col(Select({ id: 'sel-open', label: '项目状态（展开）', options, value: 'review', open: true })),
    )}`),
  ].join('');
  return { body, icons: SELECT_ICONS, skins: ['select'] };
}

const TABLE_COLUMNS = [
  { field: 'order', headerName: '订单号' },
  { field: 'customer', headerName: '客户' },
  { field: 'amount', headerName: '金额' },
  { field: 'status', headerName: '状态' },
];

const TABLE_ROWS = [
  { order: 'KW-1001', customer: '岚图设计', amount: '¥ 1,280.00', status: '已支付' },
  { order: 'KW-1002', customer: '云栖工作室', amount: '¥ 560.00', status: '待发货' },
  { order: 'KW-1003', customer: '北岸科技', amount: '¥ 2,400.00', status: '已退款' },
  { order: 'KW-1004', customer: '木星贸易', amount: '¥ 890.00', status: '已支付' },
];

function tableScene(variant: string | undefined): SceneResult {
  const base = { columns: TABLE_COLUMNS, rows: TABLE_ROWS, rowKey: 'order' };
  if (variant === 'variants') {
    const body = [
      wideGroup('描边与斑马纹', col(
        html(Table({ ...base, variant: 'bordered', caption: '描边：列线更清楚' } as never)),
        html(Table({ ...base, variant: 'striped', caption: '斑马纹：行更容易跟读' } as never)),
      )),
      wideGroup('紧凑密度', html(Table({ ...base, density: 'compact', caption: '紧凑：一屏看更多行' } as never))),
    ].join('');
    return { body, icons: [], skins: ['table'] };
  }
  const body = [
    wideGroup('标准表格：表头、行、排序与分页', html(Table({ ...base, caption: '最近订单', defaultSorting: [{ id: 'amount', desc: true }], rowSelection: { mode: 'multiple' }, pagination: { pageSize: 3, pageIndex: 0 } } as never)), '排序、行选择与分页都由组件控制器负责，宿主只声明数据与状态。'),
  ].join('');
  return { body, icons: [], skins: ['table'] };
}

function tabsScene(variant: string | undefined): SceneResult {
  if (variant === 'overflow') {
    const items = ['概览', '项目', '资产', '成员', '部署', '日志', '用量', '设置', '归档', '回收站'].map((label, index) => ({
      id: `tab-${index}`,
      label,
      ...(index === 6 ? { count: 6 } : {}),
      ...(index === 9 ? { disabled: true } : {}),
    }));
    const body = [
      group('多页签：横向滚动与溢出快选', row(renderTabs({ key: 'tabs-overflow', items, value: 'tab-0', ariaLabel: '工作区页签' })), '窄屏时整行保持不换行，右侧出现滚动与"展开全部"快选。'),
    ].join('');
    return { body, icons: [], skins: [] };
  }
  const body = [
    group('一级页签（页内主视图）', row(renderTabs({ key: 'tabs-primary', items: [{ id: 'overview', label: '概览' }, { id: 'usage', label: '用量', count: 3 }, { id: 'settings', label: '设置' }], value: 'overview', ariaLabel: '主导航视图' }))),
    group('二级页签（页内分组）', row(renderTabs({ key: 'tabs-secondary', items: [{ id: 'code', label: '源码' }, { id: 'stories', label: '故事' }, { id: 'evidence', label: '证据' }], value: 'code', ariaLabel: '详情分组', level: 'secondary' }))),
    group('内联页签（工具栏内切换）', row(renderTabs({ key: 'tabs-inline', items: [{ id: 'list', label: '列表' }, { id: 'table', label: '表格' }, { id: 'card', label: '卡片' }], value: 'list', ariaLabel: '视图切换', inline: true }))),
  ].join('');
  return { body, icons: [], skins: [] };
}

function dialogScene(variant: string | undefined): SceneResult {
  const footer = (primary: string, tone?: string): unknown[] => [
    Button({ variant: 'plain' }, '取消'),
    Button(tone === undefined ? {} : { tone }, primary),
  ];
  if (variant === 'destructive') {
    const dialog = Dialog(
      { open: true, title: '删除这个工作区？', size: 'sm', closable: false, dismissible: false, footer: footer('永久删除', 'danger') },
      '工作区里的 12 个项目和 48 个资产会一并删除，删除后无法恢复。',
    );
    return { body: `<div class="demo-screen">${html(dialog)}</div>`, icons: BUTTON_ICONS, skins: ['dialog', 'button', 'input', 'select'] };
  }
  if (variant === 'form') {
    const dialog = Dialog(
      { open: true, title: '新建项目', size: 'lg', footer: footer('创建') },
      [
        Input({ id: 'dlg-name', label: '项目名称', placeholder: '例如：资产中心改版' }),
        Select({ id: 'dlg-visibility', label: '可见范围', options: [{ value: 'team', label: '仅本团队' }, { value: 'org', label: '整个组织' }], value: 'team' }),
      ],
    );
    return { body: `<div class="demo-screen">${html(dialog)}</div>`, icons: BUTTON_ICONS, skins: ['dialog', 'button', 'input', 'select'] };
  }
  const dialog = Dialog(
    { open: true, title: '发布这次改动？', size: 'md', footer: footer('发布') },
    '发布会把当前草稿推到线上环境，访客会立刻看到新版本；随时可以回滚到上一版。',
  );
  return { body: `<div class="demo-screen">${html(dialog)}</div>`, icons: BUTTON_ICONS, skins: ['dialog', 'button', 'input', 'select'] };
}

const TOAST_ICONS = ['circle-check', 'circle-alert', 'triangle-alert', 'info', 'bell'];

/** 提示在真实产品里由浮层宿主给宽度（约 22.5rem）；预览用同样的堆栈宽度，不把它拉成整行。 */
function toastStack(toasts: unknown[]): string {
  return `<div class="demo-toast-stack">${toasts.map(html).join('')}</div>`;
}

function toastScene(variant: string | undefined): SceneResult {
  if (variant === 'states') {
    const body = [
      group('标题与正文（操作结果带上下文）', toastStack([
        Toast({ tone: 'success', title: '已保存', icon: 'circle-check' }, '草稿在 09:12 自动保存。'),
        Toast({ tone: 'danger', title: '保存失败', icon: 'circle-alert' }, '网络中断，改动还在本地，稍后会自动重试。'),
      ])),
      group('不可关闭与可关闭', toastStack([
        Toast({ tone: 'info', title: '正在发布', icon: 'info', dismissible: false }, '大约需要 30 秒，可以继续其它操作。'),
        Toast({ tone: 'warning', title: '用量接近上限', icon: 'triangle-alert' }, '本月预览额度已用 86%。'),
      ]), '成功与信息用 role=status 温和播报；错误与警告升为 role=alert 立即播报。'),
    ].join('');
    return { body, icons: TOAST_ICONS, skins: ['toast'] };
  }
  const tones = ['brand', 'success', 'info', 'warning', 'danger'] as const;
  const label: Record<(typeof tones)[number], string> = { brand: '品牌', success: '成功', info: '信息', warning: '警告', danger: '错误' };
  const body = [
    group('五种语气', toastStack(tones.map((tone) => Toast({ tone, title: label[tone] }, `这是一条${label[tone]}提示，正文说清发生了什么。`)))),
  ].join('');
  return { body, icons: TOAST_ICONS, skins: ['toast'] };
}

type SceneResult = { body: string; icons: readonly string[]; skins: readonly string[] };
type Scene = (variant: string | undefined) => SceneResult;

const SCENES: Readonly<Record<string, Scene>> = Object.freeze({
  button: buttonScene,
  input: inputScene,
  select: selectScene,
  table: tableScene,
  tabs: tabsScene,
  dialog: dialogScene,
  toast: toastScene,
});

/** 页签皮肤已由平台样式栈登记为 /assets/tabs.css；其余组件按场景实际用到的资产内联外观，避免为每个组件再登记一条路由。 */
const ROUTED_SKINS = new Set(['tabs']);

function skinsCss(frontendDir: string, assetIds: readonly string[]): string {
  return assetIds
    .filter((id, index) => assetIds.indexOf(id) === index && !ROUTED_SKINS.has(id))
    .map((id) => {
      try {
        return fs.readFileSync(path.join(frontendDir, 'components', id, 'appearance', 'look.css'), 'utf8');
      } catch {
        return '';
      }
    })
    .join('\n');
}

function rendererFor(assetId: string, frontendDir: string): AssetPreviewRenderer {
  const scene = SCENES[assetId]!;
  return (story, options) => {
    const variant = typeof story.props?.variant === 'string' ? story.props.variant : undefined;
    const rendered = scene(variant);
    return docPage({
      title: story.title,
      theme: options.theme,
      skin: skinsCss(frontendDir, rendered.skins),
      body: rendered.body,
      icons: rendered.icons,
      frontendDir,
    });
  };
}

/** 组件 id → 预览渲染器工厂，与外壳工厂登记在同一张表：缺适配器时工作台如实报出，不做静默降级。 */
export const COMPONENT_PREVIEW_FACTORIES: Readonly<Record<string, (frontendDir: string) => AssetPreviewRenderer>> = Object.freeze(
  Object.fromEntries(Object.keys(SCENES).map((assetId) => [assetId, (frontendDir: string) => rendererFor(assetId, frontendDir)])),
);
