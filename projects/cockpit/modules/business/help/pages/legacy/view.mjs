import { h } from '#a01';
import { pageHead, card, btnLink } from '../../../../../shared/ui/common.mjs';
export default function view() {
  return h('div', { class: 'app-page' }, [
    pageHead('帮助文档旧入口', '隐藏兼容页：旧地址统一归到「地基架构手册」。'),
    card({ body: btnLink('/cockpit/business/help/architecture', '前往地基架构手册', { variant: 'primary', size: 'md' }) }),
  ]);
}
