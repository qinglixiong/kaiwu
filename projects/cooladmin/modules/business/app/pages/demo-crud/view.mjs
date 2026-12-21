// CRUD 示例：由独立界面演示 /cooladmin/ 提供（client-side 路由 + 自带登录）；此处为声明与兜底提示。
import { h } from '#a01';

export default function view() {
  return h('div', { class: 'app-card' }, [
    h('h2', {}, 'CRUD 示例'),
    h('p', {}, 'CoolAdmin 内化版是独立界面项目，请通过统一入口访问：'),
    h('p', {}, h('a', { class: 'hs-btn is-primary', href: '/cooladmin/' }, '打开 CoolAdmin 内化版')),
  ]);
}
