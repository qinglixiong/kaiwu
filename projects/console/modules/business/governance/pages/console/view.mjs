// 工程验收台：内容由地基派生项目生成器按导航片生成，产物在 projects/console/out/，经宿主 /console/ 挂载直接提供；此处为声明与兜底提示。
import { view as appShellView } from '#platform/app-shell';
const { h, Button, createPageModel } = appShellView;

export default function view() {
  return createPageModel({
    id: 'console-console',
    title: '工程验收台',
    requiredSlots: ['main'],
    content: h('div', { class: 'app-card' }, [
    h('h2', {}, '工程验收台'),
    h('p', {}, '验收台是派生项目（由地基生成器按目录树/文档树/组件展台/设计系统/契约与依赖/验收与交付等导航片生成），请通过统一入口访问：'),
    h('p', {}, Button({ href: '/console/' }, '打开验收台')),
  ]),
  });
}
