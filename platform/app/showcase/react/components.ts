/** 基础组件的平台预览渲染适配器：与外壳预览同一套 stories / 同一工作台，只把组件公开入口组合成整页。
 *
 * 分工：资产包声明 stories（哪个组件、哪些端与主题、故事变体）；本层负责把同一份组件源码渲染成
 * 可运行页面，并按变体组合成"先看什么、再看什么"的样例——组件代码一变，预览跟着变，不复制外观数值。
 */
import { ASSET_COMPONENT_STYLESHEETS } from '../../assets.ts';
import { renderIconSprite } from '../../icons.ts';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReactCascadeDropdown, ReactTabs } from '../../renderers/react/ui.ts';
import { ReactButton, ReactCheckbox, ReactDialog, ReactInput, ReactSelect, ReactSwitch, ReactTable, ReactToast } from '../../renderers/react/ui.ts';
import type { AssetPreviewRenderer, AssetPreviewStory } from '../../../public/contracts/asset-preview/src/index.ts';
const h = React.createElement;
const Button = ReactButton as unknown as React.ComponentType<Record<string, unknown>>;
const Checkbox = ReactCheckbox as unknown as React.ComponentType<Record<string, unknown>>;
const Switch = ReactSwitch as unknown as React.ComponentType<Record<string, unknown>>;
const Dialog = ReactDialog as unknown as React.ComponentType<Record<string, unknown>>;
const Input = ReactInput as unknown as React.ComponentType<Record<string, unknown>>;
const Select = ReactSelect as unknown as React.ComponentType<Record<string, unknown>>;
const Table = ReactTable as unknown as React.ComponentType<Record<string, unknown>>;
const Toast = ReactToast as unknown as React.ComponentType<Record<string, unknown>>;
const escapeHtml = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));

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
.demo-cdrop-stage { position: relative; min-height: 320px; padding: var(--kw-s-space-field); box-sizing: border-box; }
`;

/** 组件样例共用文档壳：只加载令牌、基础与组件外观，不加载任何外壳布局样式。 */
function docPage(options: { title: string; theme: string; body: string; icons: readonly string[]; frontendDir: string }): string {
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
${options.icons.length > 0 ? renderIconSprite(options.icons, options.frontendDir) : ''}
<main class="demo-page">${options.body}</main>
<script type="module" src="/preview-client.js"></script>
</body>
</html>`;
}

/** 单元格可以是已渲染的 HTML 片段，也可以是组件产出的 VNode；统一在这里序列化一次。 */
function html(node: unknown): string {
  return typeof node === 'string' ? node : renderToStaticMarkup(node as React.ReactElement);
}

/**
 * 需要客户端行为（选中、展开、键盘与指针状态）的样例：服务端用同一个绑定出首屏标记，
 * 客户端按 `data-kw-mount` 用同一个绑定接管，不注入任何页面级字符串脚本。
 */
function mounted(component: string, props: Record<string, unknown>, node: unknown): string {
  const serializable = Object.fromEntries(Object.entries(props).filter(([, value]) => typeof value !== 'function'));
  return `<div data-kw-mount="${component}" data-kw-props="${escapeHtml(JSON.stringify(serializable))}">${renderToStaticMarkup(node as React.ReactElement)}</div>`;
}

/** Select 样例统一走「绑定出标记 + 客户端挂载」，和统一应用的用法一致。 */
function select(props: Record<string, unknown>): string {
  return mounted('select', props, (h as (type: unknown, props: Record<string, unknown>) => unknown)(Select, props));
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
        h(Button, { variant: 'solid' }, '实心按钮'),
        h(Button, { variant: 'plain' }, '描边按钮'),
        h(Button, { variant: 'text' }, '纯文字按钮'),
      )),
      group('状态：默认、禁用、加载中与链接行为', row(
        h(Button, {}, '默认'),
        h(Button, { disabled: true }, '禁用'),
        h(Button, { loading: true }, '保存中'),
        h(Button, { variant: 'plain', href: '#demo' }, '这是链接'),
      ), '禁用与加载中同时移除点击行为，链接形态保留按钮外观却不伪装 button 语义。'),
      group('图标位置与纯图标', row(
        h(Button, { icon: 'plus' }, '新建'),
        h(Button, { icon: 'download', iconPosition: 'end' }, '导出'),
        h(Button, { icon: 'trash-2', variant: 'plain', tone: 'danger', 'aria-label': '删除' }),
      )),
    ].join('');
    return { body, icons: BUTTON_ICONS };
  }
  const tones = ['brand', 'danger', 'success', 'warning', 'info'] as const;
  const toneLabel: Record<(typeof tones)[number], string> = { brand: '品牌', danger: '危险', success: '成功', warning: '警告', info: '信息' };
  const byVariant = ['solid', 'plain', 'text'] as const;
  const body = [
    ...byVariant.map((variant) => group(`${variant === 'solid' ? '实心' : variant === 'plain' ? '描边' : '纯文字'}（五种语气）`, row(
      ...tones.map((tone) => h(Button, { variant, tone }, toneLabel[tone])),
    ))),
    group('三种尺寸', row(
      h(Button, { size: 'sm' }, '小号'),
      h(Button, { size: 'md' }, '标准'),
      h(Button, { size: 'lg' }, '大号'),
    ), '尺寸只改高度与内边距，字重、语气与状态不变。'),
  ].join('');
  return { body, icons: BUTTON_ICONS };
}

function inputScene(variant: string | undefined): SceneResult {
  if (variant === 'multiline') {
    const body = [
      group('多行文本域', col(
        h(Input, { id: 'in-requirement', multiline: true, label: '需求描述', name: 'requirement', placeholder: '例如：我想做一个个人博客官网，展示文章并支持搜索' }),
        h(Input, { id: 'in-requirement-hint', multiline: true, label: '补充说明', name: 'notes', hint: '同一套标签、提示与校验语义，只是把输入区换成可拉伸的文本域。', value: '支持搜索与标签筛选' }),
      )),
      group('校验失败与必填', col(
        h(Input, { id: 'in-requirement-error', multiline: true, label: '需求描述', value: '太短', error: '需求描述至少写 10 个字', required: true }),
      )),
    ].join('');
    return { body, icons: [] };
  }
  if (variant === 'sizes') {
    const body = [
      group('三种尺寸', col(
        h(Input, { id: 'in-sm', label: '小号', size: 'sm', placeholder: 'sm' }),
        h(Input, { id: 'in-md', label: '标准', size: 'md', placeholder: 'md' }),
        h(Input, { id: 'in-lg', label: '大号', size: 'lg', placeholder: 'lg' }),
      )),
      group('输入类型', col(
        h(Input, { id: 'in-search', type: 'search', label: '搜索', placeholder: '搜索资产' }),
        h(Input, { id: 'in-number', type: 'number', label: '数量', value: 12, min: 1, max: 99 }),
        h(Input, { id: 'in-date', type: 'date', label: '截止日期' }),
      )),
    ].join('');
    return { body, icons: [] };
  }
  const body = [
    group('默认与提示', col(
      h(Input, { id: 'in-name', label: '项目名称', placeholder: '例如：开物平台', hint: '用户能看懂的名字，可随时改' }),
    )),
    group('校验失败与必填', col(
      h(Input, { id: 'in-email', label: '邮箱', value: 'not-an-email', error: '邮箱格式不正确', required: true }),
    ), '错误文案走 aria-describedby，读屏能听到原因，不只靠红框。'),
    group('禁用与只读', col(
      h(Input, { id: 'in-ws', label: '工作区 ID', value: 'ws-1024', disabled: true }),
      h(Input, { id: 'in-token', label: '访问令牌', value: 'kw_live_7f3a…', readonly: true }),
    ), '只读值仍可选中复制，禁用值不参与提交和焦点顺序。'),
  ].join('');
  return { body, icons: [] };
}

const SELECT_ICONS = ['chevron-down'];


const CASCADE_DROPDOWN_DATA = {
  key: 'demo-cascade',
  ariaLabel: '资产定位',
  levels: [
    {
      id: 'scope',
      ariaLabel: '资产类别',
      options: [
        { id: 'frontend', label: '前端能力' },
        { id: 'contract', label: '契约与绑定' },
      ],
    },
    {
      id: 'item',
      ariaLabel: '具体资产',
      options: [],
      transitions: {
        frontend: [
          { id: 'select', label: '选择器 select' },
          { id: 'tabs', label: '页签 tabs' },
          { id: 'cascade-dropdown', label: '下拉级联 cascade-dropdown' },
        ],
        contract: [
          { id: 'shell-slots', label: '槽位契约 shell-slots' },
          { id: 'navigation', label: '导航契约 navigation' },
        ],
      },
    },
  ],
  browse: [],
  open: [],
};

function cascadeDropdownScene(variant: string | undefined): SceneResult {
  const props: Record<string, unknown> = {
    ...CASCADE_DROPDOWN_DATA,
    dropdownKey: CASCADE_DROPDOWN_DATA.key,
    level: 0,
  };
  const body = group(
    '两级级联：hover 预览、click 钉住',
    `<div class="demo-cdrop-stage" data-kw-cdrop-host>${mounted('cascade-dropdown', props, h(ReactCascadeDropdown as unknown as React.ComponentType<Record<string, unknown>>, props)).replace('data-kw-mount="cascade-dropdown"', variant === 'open' ? 'data-kw-mount="cascade-dropdown" data-kw-open="trigger"' : 'data-kw-mount="cascade-dropdown"')}</div>`,
    '点行末触发器展开第一级；hover 选项只预览下一级，click 钉住并派发 kw:cascade-change；Esc、点外部或再点触发器收起。',
  );
  return { body, icons: [] };
}

function selectScene(variant: string | undefined): SceneResult {
  const options = [
    { value: 'draft', label: '草稿' },
    { value: 'review', label: '评审中' },
    { value: 'shipped', label: '已发布' },
  ];
  if (variant === 'search') {
    const many = [
      ...options,
      { value: 'archived', label: '已归档' },
      { value: 'blocked', label: '阻塞中' },
      { value: 'verified', label: '已验收' },
      { value: 'planning', label: '规划中' },
      { value: 'rejected', label: '已驳回' },
    ];
    const body = [
      group('可搜索浮层', `${note('展开后先输入关键字过滤，列表受控替换 options；收起态仍保留隐藏 listbox 供 aria-controls 引用。')}${row(
        col(select({ id: 'sel-search', label: '项目状态（可搜索）', size: 'sm', options: many, value: 'review', searchable: true, searchPlaceholder: '搜索状态' })),
        col(select({ id: 'sel-search-open', label: '项目状态（展开搜索）', size: 'sm', options: many, value: 'review', searchable: true, searchPlaceholder: '搜索状态', open: true })),
      )}`),
    ].join('');
    return { body, icons: SELECT_ICONS };
  }
  if (variant === 'sizes') {
    const body = [
      group('三种尺寸', col(
        select({ id: 'sel-sm', label: '小号', size: 'sm', options, value: 'draft' }),
        select({ id: 'sel-md', label: '标准', size: 'md', options, value: 'review' }),
        select({ id: 'sel-lg', label: '大号', size: 'lg', options, value: 'shipped' }),
      )),
      group('异常与禁用', col(
        select({ id: 'sel-invalid', label: '状态（校验失败）', options, value: 'draft', invalid: true }),
        select({ id: 'sel-disabled', label: '状态（禁用）', options, value: 'shipped', disabled: true }),
      )),
    ].join('');
    return { body, icons: SELECT_ICONS };
  }
  const body = [
    group('默认与已选', row(
      col(select({ id: 'sel-empty', label: '项目状态', options, placeholder: '请选择状态' })),
      col(select({ id: 'sel-picked', label: '项目状态（已选）', options, value: 'review' })),
    )),
    group('展开：当前焦点项与已选项', `${note('展开时列表用 listbox 语义，方向键移动焦点，回车确认。')}${row(
      col(select({ id: 'sel-open', label: '项目状态（展开）', options, value: 'review', open: true })),
    )}`),
  ].join('');
  return { body, icons: SELECT_ICONS };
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
        html(h(Table, { ...base, variant: 'bordered', caption: '描边：列线更清楚' } as never)),
        html(h(Table, { ...base, variant: 'striped', caption: '斑马纹：行更容易跟读' } as never)),
      )),
      wideGroup('紧凑密度', html(h(Table, { ...base, density: 'compact', caption: '紧凑：一屏看更多行' } as never))),
    ].join('');
    return { body, icons: [] };
  }
  const body = [
    wideGroup('标准表格：表头、行、排序与分页', html(h(Table, { ...base, caption: '最近订单', defaultSorting: [{ id: 'amount', desc: true }], rowSelection: { mode: 'multiple' }, pagination: { pageSize: 3, pageIndex: 0 } } as never)), '排序、行选择与分页都由组件控制器负责，宿主只声明数据与状态。'),
  ].join('');
  return { body, icons: [] };
}

function tabs(props: Record<string, unknown>): string {
  return mounted('tabs', props, h(ReactTabs as unknown as React.ComponentType<Record<string, unknown>>, props));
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
      group('多页签：横向滚动与溢出快选', row(tabs({ tabsKey: 'tabs-overflow', items, ariaLabel: '工作区页签' })), '窄屏时整行保持不换行，右侧出现滚动与"展开全部"快选。'),
    ].join('');
    return { body, icons: [] };
  }
  const body = [
    group('一级页签（页内主视图）', row(tabs({ tabsKey: 'tabs-primary', items: [{ id: 'overview', label: '概览' }, { id: 'usage', label: '用量', count: 3 }, { id: 'settings', label: '设置' }], ariaLabel: '主导航视图' }))),
    group('二级页签（页内分组）', row(tabs({ tabsKey: 'tabs-secondary', items: [{ id: 'code', label: '源码' }, { id: 'stories', label: '故事' }, { id: 'evidence', label: '证据' }], ariaLabel: '详情分组', level: 'secondary' }))),
    group('内联页签（工具栏内切换）', row(tabs({ tabsKey: 'tabs-inline', items: [{ id: 'list', label: '列表' }, { id: 'table', label: '表格' }, { id: 'card', label: '卡片' }], ariaLabel: '视图切换', inline: true }))),
  ].join('');
  return { body, icons: [] };
}

function dialogScene(variant: string | undefined): SceneResult {
  const footer = (primary: string, tone?: string): unknown[] => [
    h(Button, { variant: 'plain' }, '取消'),
    h(Button, tone === undefined ? {} : { tone }, primary),
  ];
  if (variant === 'destructive') {
    const dialog = h(Dialog, 
      { open: true, title: '删除这个工作区？', size: 'sm', closable: false, dismissible: false, footer: footer('永久删除', 'danger') },
      '工作区里的 12 个项目和 48 个资产会一并删除，删除后无法恢复。',
    );
    return { body: `<div class="demo-screen">${html(dialog)}</div>`, icons: BUTTON_ICONS };
  }
  if (variant === 'form') {
    const dialog = h(Dialog, 
      { open: true, title: '新建项目', size: 'lg', footer: footer('创建') },
      [
        h(Input, { id: 'dlg-name', label: '项目名称', placeholder: '例如：资产中心改版' }),
        select({ id: 'dlg-visibility', label: '可见范围', options: [{ value: 'team', label: '仅本团队' }, { value: 'org', label: '整个组织' }], value: 'team' }),
      ],
    );
    return { body: `<div class="demo-screen">${html(dialog)}</div>`, icons: BUTTON_ICONS };
  }
  const dialog = h(Dialog, 
    { open: true, title: '发布这次改动？', size: 'md', footer: footer('发布') },
    '发布会把当前草稿推到线上环境，访客会立刻看到新版本；随时可以回滚到上一版。',
  );
  return { body: `<div class="demo-screen">${html(dialog)}</div>`, icons: BUTTON_ICONS };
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
        h(Toast, { tone: 'success', title: '已保存', icon: 'circle-check' }, '草稿在 09:12 自动保存。'),
        h(Toast, { tone: 'danger', title: '保存失败', icon: 'circle-alert' }, '网络中断，改动还在本地，稍后会自动重试。'),
      ])),
      group('不可关闭与可关闭', toastStack([
        h(Toast, { tone: 'info', title: '正在发布', icon: 'info', dismissible: false }, '大约需要 30 秒，可以继续其它操作。'),
        h(Toast, { tone: 'warning', title: '用量接近上限', icon: 'triangle-alert' }, '本月预览额度已用 86%。'),
      ]), '成功与信息用 role=status 温和播报；错误与警告升为 role=alert 立即播报。'),
    ].join('');
    return { body, icons: TOAST_ICONS };
  }
  const tones = ['brand', 'success', 'info', 'warning', 'danger'] as const;
  const label: Record<(typeof tones)[number], string> = { brand: '品牌', success: '成功', info: '信息', warning: '警告', danger: '错误' };
  const body = [
    group('五种语气', toastStack(tones.map((tone) => h(Toast, { tone, title: label[tone] }, `这是一条${label[tone]}提示，正文说清发生了什么。`)))),
  ].join('');
  return { body, icons: TOAST_ICONS };
}


function checkboxScene(variant: string | undefined): SceneResult {
  if (variant === 'sizes') {
    const body = [
      group('三种尺寸', col(
        h(Checkbox, { id: 'cb-sm', name: 'sm', value: '1', size: 'sm', label: '小号' }),
        h(Checkbox, { id: 'cb-md', name: 'md', value: '1', size: 'md', label: '标准', checked: true }),
        h(Checkbox, { id: 'cb-lg', name: 'lg', value: '1', size: 'lg', label: '大号' }),
      )),
      group('成组多选（表单提交需要 name / value）', col(
        h(Checkbox, { id: 'cb-scope-1', name: 'scope', value: 'web', label: '网页应用' }),
        h(Checkbox, { id: 'cb-scope-2', name: 'scope', value: 'cli', label: '命令行工具', checked: true }),
        h(Checkbox, { id: 'cb-scope-3', name: 'scope', value: 'worker', label: '后台任务' }),
      ), '勾选状态、Space 切换与提交都走原生 input，组件不加运行时。'),
    ].join('');
    return { body, icons: [] };
  }
  const body = [
    group('基本状态', col(
      h(Checkbox, { id: 'cb-default', name: 'ids', value: 'a', label: '默认（未勾选）' }),
      h(Checkbox, { id: 'cb-checked', name: 'ids', value: 'b', label: '已勾选', checked: true }),
      h(Checkbox, { id: 'cb-disabled', name: 'ids', value: 'c', label: '禁用', disabled: true }),
      h(Checkbox, { id: 'cb-disabled-checked', name: 'ids', value: 'd', label: '禁用且已勾选', disabled: true, checked: true }),
    )),
    group('提示与校验', col(
      h(Checkbox, { id: 'cb-hint', name: 'ids', value: 'e', label: '带提示', hint: '勾选后会同步到工作区成员。' }),
      h(Checkbox, { id: 'cb-invalid', name: 'ids', value: 'f', label: '校验失败', invalid: true, error: '必须勾选后才能继续', required: true }),
      h(Checkbox, { id: 'cb-rich', name: 'ids', value: 'g' }, [h('span', { className: 'demo-badge' }, '建议'), ' 需求 <script> 与模板建议']),
    ), 'label 或 content 提供可见文案；error 同时关联 aria-describedby 与 role=alert。'),
  ].join('');
  return { body, icons: [] };
}

function switchScene(variant: string | undefined): SceneResult {
  if (variant === 'sizes') {
    const body = [
      group('三种尺寸', col(
        h(Switch, { id: 'sw-sm', name: 'sm', size: 'sm', label: '小号' }),
        h(Switch, { id: 'sw-md', name: 'md', size: 'md', label: '标准', checked: true }),
        h(Switch, { id: 'sw-lg', name: 'lg', size: 'lg', label: '大号' }),
      )),
    ].join('');
    return { body, icons: [] };
  }
  const body = [
    group('基本状态', col(
      h(Switch, { id: 'sw-off', name: 'auto', label: '自动发布（关）' }),
      h(Switch, { id: 'sw-on', name: 'auto', label: '自动发布（开）', checked: true }),
      h(Switch, { id: 'sw-disabled', name: 'auto', label: '禁用', disabled: true }),
      h(Switch, { id: 'sw-disabled-on', name: 'auto', label: '禁用且开启', disabled: true, checked: true }),
    )),
    group('状态文案、提示与校验', col(
      h(Switch, { id: 'sw-state', name: 'preview', label: '预览环境', checkedLabel: '已开启', uncheckedLabel: '已关闭' }),
      h(Switch, { id: 'sw-hint', name: 'sync', label: '自动同步', hint: '开启后变更会在保存时同步到成员项目。' }),
      h(Switch, { id: 'sw-invalid', name: 'publish', label: '发布开关', invalid: true, error: '需要先批准规划' }),
    ), '原生 checkbox + role=switch 承担状态与键盘；状态文案由皮肤按 :checked 切换显隐。'),
  ].join('');
  return { body, icons: [] };
}

type SceneResult = { body: string; icons: readonly string[] };
type Scene = (variant: string | undefined) => SceneResult;

const SCENES: Readonly<Record<string, Scene>> = Object.freeze({
  button: buttonScene,
  'cascade-dropdown': cascadeDropdownScene,
  input: inputScene,
  select: selectScene,
  table: tableScene,
  tabs: tabsScene,
  dialog: dialogScene,
  toast: toastScene,
  checkbox: checkboxScene,
  switch: switchScene,
});

function rendererFor(assetId: string, frontendDir: string): AssetPreviewRenderer {
  const scene = SCENES[assetId]!;
  return (story, options) => {
    const variant = typeof story.props?.variant === 'string' ? story.props.variant : undefined;
    const rendered = scene(variant);
    return docPage({
      title: story.title,
      theme: options.theme,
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
