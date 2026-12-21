import { h, renderComponent } from '#a01';
import { pageHead, card, btnLink } from '../../../../../shared/ui/common.mjs';

const noop = () => false;
export default function view(ctx) {
  const tabs = renderComponent('tabs', {
    props: { id: 'demo-tabs', items: [{ value: 'overview', label: '概览' }, { value: 'config', label: '配置' }], panels: { overview: h('div', {}, '当前选中的是「概览」面板。') } },
    state: { value: 'overview', focused: 'overview' },
    dispatch: noop,
  });
  const tree = renderComponent('tree', {
    props: {
      nodes: [{ id: 'root', label: '开物', children: [{ id: 'projects', label: 'projects/ 交付项目' }, { id: 'skeleton', label: 'skeleton/ 地基' }] }],
      selected: ['projects'],
    },
    state: { expanded: ['root'], selected: ['projects'] },
    dispatch: noop,
  });
  const pag = renderComponent('pagination', { props: { count: 42, pageSize: 10, page: 2 }, state: {}, dispatch: noop });
  return h('div', { class: 'app-page' }, [
    pageHead('导航与定位', '标签页、树、分页、菜单与提示。', [btnLink('/cockpit/business/design-assets/components', '返回组件中心', { variant: 'ghost', size: 'sm' })]),
    h('div', { class: 'app-grid app-grid-2' }, [
      card({ title: 'Tabs 标签页', body: tabs }),
      card({ title: 'Tree 树', body: tree }),
      card({ title: 'Pagination 分页', body: pag }),
      card({ title: 'Menu / Tooltip', body: h('div', { class: 'app-actions' }, [
        renderComponent('menu', { props: { trigger: '更多操作', items: [{ id: 'edit', label: '编辑' }, { id: 'copy', label: '复制' }, { id: 'del', label: '删除', danger: true }] }, state: { open: false }, dispatch: noop }),
        renderComponent('tooltip', { props: { content: '提示信息', children: '悬停提示' }, state: { open: false }, dispatch: noop }),
      ]) }),
    ]),
  ]);
}
