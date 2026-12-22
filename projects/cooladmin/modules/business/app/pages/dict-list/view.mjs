// 字典列表：由独立界面演示 /cooladmin/ 提供（client-side 路由 + 自带登录）；此处为声明与兜底提示。
import { view as appShellView } from '#platform/app-shell';
const { h, Button, createPageModel } = appShellView;

export default function view() {
  return createPageModel({
    id: 'cooladmin-dict-list',
    title: '字典列表',
    requiredSlots: ['main'],
    content: h('div', { class: 'app-card' }, [
    h('h2', {}, '字典列表'),
    h('p', {}, 'CoolAdmin 内化版是独立界面项目，请通过统一入口访问：'),
    h('p', {}, Button({ href: '/cooladmin/' }, '打开 CoolAdmin 内化版')),
  ]),
  });
}
