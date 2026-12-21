import { h, renderComponent } from '#a01';
import { pageHead, card, btnLink } from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  return h('div', { class: 'app-page' }, [
    pageHead('反馈与浮层', '提示、进度、通知与骨架加载。', [btnLink('/cockpit/business/design-assets/components', '返回组件中心', { variant: 'ghost', size: 'sm' })]),
    card({ title: 'Alert 提示', body: h('div', { class: 'app-form' }, [
      renderComponent('alert', { props: { tone: 'info', title: '信息', children: '当前数据保存在本地 JSON 文件里。' } }),
      renderComponent('alert', { props: { tone: 'success', title: '保存成功', children: '写入走临时文件 + 原子改名，重启不丢。' } }),
      renderComponent('alert', { props: { tone: 'danger', title: '没有权限', children: '当前角色只读，请向管理员申请编辑角色。' } }),
    ]) }),
    h('div', { class: 'app-grid app-grid-2' }, [
      card({ title: 'Progress 进度', body: h('div', { class: 'app-form' }, [
        renderComponent('progress', { props: { value: 64, max: 100, label: '项目进度' } }),
        renderComponent('progress', { props: { value: 28, max: 100, label: '交付物完成度' } }),
      ]) }),
      card({ title: 'Toast 通知', body: renderComponent('toast', { props: { placement: 'bottom-end' }, state: { toasts: [{ id: 't1', type: 'success', title: '已保存', description: '项目记录已写入本地文件' }] }, dispatch: () => false }) }),
    ]),
  ]);
}
