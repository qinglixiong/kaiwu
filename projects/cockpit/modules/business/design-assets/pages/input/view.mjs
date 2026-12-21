import { h, renderComponent } from '#a01';
import { pageHead, card, btnLink } from '../../../../../shared/ui/common.mjs';

const noop = () => false;
export default function view(ctx) {
  const textInput = renderComponent('input', { props: { value: '驾驶舱', placeholder: '请输入名称' }, state: { value: '驾驶舱', revealed: false }, dispatch: noop });
  const passwordInput = renderComponent('input', { props: { value: 'admin123', type: 'password', revealable: true, value: 'admin123' }, state: { value: 'admin123', revealed: false }, dispatch: noop });
  return h('div', { class: 'app-page' }, [
    pageHead('录入与选择', '字段、输入框、复选、开关与下拉。', [btnLink('/cockpit/business/design-assets/components', '返回组件中心', { variant: 'ghost', size: 'sm' })]),
    h('div', { class: 'app-grid app-grid-2' }, [
      card({ title: 'Field + Input', body: h('div', { class: 'app-form' }, [
        renderComponent('field', { props: { label: '项目名称', helper: '输入后随表单一起提交', children: textInput } }),
        renderComponent('field', { props: { label: '密码', error: '密码至少 6 位', children: passwordInput } }),
      ]) }),
      card({ title: 'Checkbox / Switch / Select', body: h('div', { class: 'app-form' }, [
        h('div', { class: 'hs-toggle-row' }, [
          renderComponent('checkbox', { props: { label: '记住我', name: 'remember' }, state: { checked: true }, dispatch: noop }),
          renderComponent('switch', { props: { label: '启用公告', name: 'notice' }, state: { checked: true }, dispatch: noop }),
        ]),
        renderComponent('select', { props: { name: 'status', placeholder: '请选择状态', items: [{ value: 'active', label: '进行中' }, { value: 'done', label: '已交付' }] }, state: { value: 'active', open: false }, dispatch: noop }),
        h('textarea', { class: 'app-textarea', placeholder: '多行文本示例（textarea）' }, '多行文本示例'),
      ]) }),
    ]),
  ]);
}
