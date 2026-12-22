// 角色管理：本页面由独立界面演示 /admin-demo/ 提供（client-side 路由 + 自带登录）；此处为声明与兜底提示。
import { view as appShellView } from '#platform/app-shell';
const { h, Button, createPageModel } = appShellView;

export default function view() {
  return createPageModel({
    id: 'admin-demo-roles',
    title: '角色管理',
    requiredSlots: ['main'],
    content: h('div', { class: 'app-card' }, [
    h('h2', {}, '角色管理'),
    h('p', {}, '管理后台演示是独立界面项目，请通过统一入口访问：'),
    h('p', {}, Button({ href: '/admin-demo/' }, '打开管理后台演示')),
  ]),
  });
}
