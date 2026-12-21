// 工程验收台：内容由 J10 验收台层构建为单文件产物，经宿主 /console/ 挂载直接提供；此处为声明与兜底提示。
import { h } from '#a01';

export default function view() {
  return h('div', { class: 'app-card' }, [
    h('h2', {}, '工程验收台'),
    h('p', {}, '验收台是独立单页控制台（由 J10 验收台层扫描骨架生成），请通过统一入口访问：'),
    h('p', {}, h('a', { class: 'hs-btn is-primary', href: '/console/' }, '打开验收台')),
  ]);
}
