// 参数设置：由独立界面演示 /admin-scaffold/ 提供（client-side 路由 + 自带登录）；此处为声明与兜底提示。
import { view as appShellView } from '#platform/app-shell';
const { h, Button, createPageModel } = appShellView;

export default function view() {
  return createPageModel({
    id: 'admin-scaffold-configs',
    title: '参数设置',
    requiredSlots: ['main'],
    content: h('div', { class: 'app-card' }, [
    h('h2', {}, '参数设置'),
    h('p', {}, 'Scaffold 管理后台是独立界面项目，请通过统一入口访问：'),
    h('p', {}, Button({ href: '/admin-scaffold/' }, '打开 Scaffold 管理后台')),
  ]),
  });
}
