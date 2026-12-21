import { h, renderComponent } from '#a01';
import { pageHead, card, btnLink } from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  return h('div', { class: 'app-page' }, [
    pageHead('数据与内容', '展示文本、代码块、空态与加载骨架。', [btnLink('/cockpit/business/design-assets/components', '返回组件中心', { variant: 'ghost', size: 'sm' })]),
    card({ title: 'Text 文本', body: h('div', { class: 'app-prose' }, [h('p', {}, '正文用于页面说明；次要信息使用弱化色。'), h('p', { style: { fontWeight: 600 } }, '加粗文本用于关键数字与结论。')]) }),
    card({
      title: 'Codeview 代码块',
      body: renderComponent('codeview', { props: { language: 'js', copyable: false, code: "import { h } from '#a01';\nexport default (ctx) => h('div', { class: 'app-card' }, ctx.page.title);" } }),
    }),
    h('div', { class: 'app-grid app-grid-2' }, [
      card({ title: 'Empty 空态', body: renderComponent('empty', { props: { title: '暂无数据', description: '新增一条记录后会出现在这里' } }) }),
      card({ title: 'Skeleton 骨架屏', body: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, [
        renderComponent('skeleton', { props: { width: '100%' } }),
        renderComponent('skeleton', { props: { width: '80%' } }),
        renderComponent('skeleton', { props: { width: '60%' } }),
      ]) }),
    ]),
  ]);
}
