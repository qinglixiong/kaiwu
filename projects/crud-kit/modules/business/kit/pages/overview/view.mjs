import { view as appShellView } from '#platform/app-shell';
const { h, createPageModel } = appShellView;

/** 业务装配套总览页元信息（独立界面项目由 /crud-kit/ 自带界面承载，此页供项目发现与文档入口）。 */
export default function view() {
  return createPageModel({
    id: 'crud-kit-overview',
    title: '业务装配套标准项目',
    requiredSlots: ['main'],
    content: h('div', { class: 'meta' }, [
      h('p', {}, ['统一入口打开 ', h('a', { href: '/crud-kit/' }, ['/crud-kit/']), '；登录后按资源契约自动生成通用页、权限、数据范围、校验、审计与 AI/离线能力。']),
      h('p', {}, ['业务声明在 shared/products.mjs、shared/business.mjs、shared/retail-module.mjs；HTTP 适配在 shared/business-server.mjs；测试在 tests/。']),
    ]),
  });
}
