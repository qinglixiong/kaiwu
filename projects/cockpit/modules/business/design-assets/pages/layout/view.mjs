import { h, renderComponent } from '#a01';
import { pageHead, card, btnLink } from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const table = renderComponent('table', {
    props: {
      rowKey: 'id',
      columns: [
        { key: 'name', title: '项目' },
        { key: 'status', title: '状态' },
        { key: 'progress', title: '进度', align: 'right' },
      ],
      rows: [
        { id: '1', name: '驾驶舱', status: '进行中', progress: '65%' },
        { id: '2', name: '商城前台', status: '进行中', progress: '40%' },
      ],
    },
    state: {},
    dispatch: () => false,
  });
  return h('div', { class: 'app-page' }, [
    pageHead('布局与操作', '表面卡片、工具条、栅格与表格。', [btnLink('/cockpit/business/design-assets/components', '返回组件中心', { variant: 'ghost', size: 'sm' })]),
    card({
      title: 'Toolbar 工具条',
      body: h('div', { class: 'app-actions' }, [
        btnLink('/cockpit/business/design-assets/components', '新建', { variant: 'primary' }),
        btnLink('/cockpit/business/design-assets/components', '导出', { variant: 'secondary' }),
        btnLink('/cockpit/business/design-assets/components', '更多', { variant: 'ghost' }),
      ]),
    }),
    card({ title: 'Table 表格', body: table }),
    card({ title: 'Surface / Stack 表面与堆叠', body: h('div', { class: 'app-grid app-grid-3' }, [
      card({ title: '表面 A', body: '统一圆角、发丝边与面板底色。' }),
      card({ title: '表面 B', body: '卡片内部纵向堆叠，间距来自令牌。' }),
      card({ title: '表面 C', body: '窄屏自动降为单列。' }),
    ]) }),
  ]);
}
