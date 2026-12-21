import { h, renderComponent, COMPONENT_NAMES } from '#a01';
import { pageHead, card, btnLink, icon } from '../../../../../shared/ui/common.mjs';

const GROUPS = [
  { id: 'content', title: '数据与内容', desc: '文本、代码块、空态、骨架屏', icon: 'file', items: ['text', 'codeview', 'empty', 'skeleton'] },
  { id: 'input', title: '录入与选择', desc: '字段、输入框、复选、开关、下拉', icon: 'edit', items: ['field', 'input', 'checkbox', 'switch', 'select'] },
  { id: 'navigation', title: '导航与定位', desc: '标签页、树、分页、菜单', icon: 'panel-left', items: ['tabs', 'tree', 'pagination', 'menu', 'tooltip'] },
  { id: 'feedback', title: '反馈与浮层', desc: '提示、进度、通知、浮层', icon: 'bell', items: ['alert', 'progress', 'toast', 'dialog', 'sheet', 'popover'] },
  { id: 'layout', title: '布局与操作', desc: '表面、堆叠、工具条、表格', icon: 'columns', items: ['surface', 'stack', 'toolbar', 'table'] },
  { id: 'recipes', title: '组合配方', desc: '把组件拼成页面范式', icon: 'layers', items: [] },
];

export default function view(ctx) {
  return h('div', { class: 'app-page' }, [
    pageHead('组件中心', `一份契约 · 27 个无头组件（${COMPONENT_NAMES.length} 个已登记）；外观走 A10 令牌，外壳可换 React / Vue / Web Components 薄绑定。`, [
      btnLink('/cockpit/business/design-assets/recipes', '看组合配方', { variant: 'primary', iconName: 'layers' }),
    ]),
    card({
      title: '基础演示',
      body: h('div', { class: 'app-demo-box app-demo-row' }, [
        renderComponent('button', { props: { variant: 'primary', size: 'md', children: '主按钮' } }),
        renderComponent('button', { props: { variant: 'secondary', size: 'md', children: '次按钮' } }),
        renderComponent('button', { props: { variant: 'ghost', size: 'md', children: '幽灵按钮' } }),
        renderComponent('badge', { props: { tone: 'success', children: '通过' } }),
        renderComponent('badge', { props: { tone: 'warning', children: '待处理' } }),
        renderComponent('badge', { props: { tone: 'danger', children: '异常' } }),
      ]),
    }),
    h('div', { class: 'app-grid app-grid-3' }, GROUPS.map((g) => card({
      title: [icon(g.icon, 'app-icon-sm'), g.title],
      sub: g.desc,
      body: [
        g.items.length ? h('div', { class: 'app-chip-list' }, g.items.map((n) => h('span', { class: 'app-tag' }, n))) : h('div', { class: 'app-card-sub' }, '实际页面范式组合'),
        h('div', { class: 'app-actions' }, [btnLink(`/cockpit/business/design-assets/${g.id}`, '打开分组', { variant: 'ghost', size: 'sm', iconName: 'arrow-right' })]),
      ],
    }))),
  ]);
}
