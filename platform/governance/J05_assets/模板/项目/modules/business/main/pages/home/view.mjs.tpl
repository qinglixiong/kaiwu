import { view as appShellView } from '#platform/app-shell';
const { h, createPageModel } = appShellView;

export default function view(ctx) {
  const items = ctx.db.list('items');
  return createPageModel({
    id: ctx.page.id,
    title: '首页',
    description: '{{projectTitle}} 脚手架生成的起步页面。',
    ...(ctx.page.icon ? { icon: ctx.page.icon } : {}),
    actions: [],
    requiredSlots: ['main'],
    content: h('div', { class: 'app-page' }, [
      h('section', { class: 'app-card' }, [
        h('h2', {}, {{homeHeadingJs}}),
        h('p', {}, `当前共有 ${items.length} 条示例条目。`),
      ]),
    ]),
  });
}
