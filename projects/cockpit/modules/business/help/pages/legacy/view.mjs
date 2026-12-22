import { view as appShellView } from '#platform/app-shell';
const { h } = appShellView;
import { btn, pageModel, stack } from '../../../../../shared/ui/kit.mjs';

export default function view(ctx) {
  return pageModel(ctx, {
    title: '帮助文档旧入口',
    desc: '隐藏兼容页：旧地址统一归到「地基架构手册」。',
    children: stack([h('div', {}, btn('前往地基架构手册', { variant: 'primary', size: 'md', href: '/cockpit/business/help/architecture', icon: 'arrow-right' }))]),
  });
}
