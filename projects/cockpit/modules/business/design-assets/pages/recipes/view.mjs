import { h } from '#a01';
import { pageHead, card, btnLink, icon } from '../../../../../shared/ui/common.mjs';

export default function view() {
  const recipes = [
    {
      title: '列表 + 搜索 + 增删改',
      desc: '信息中枢 · 项目表：顶部统计、可展开表单、行内编辑与删除确认，全部走同源表单动作。',
      href: '/cockpit/business/registry/projects',
      steps: ['统计卡汇总数字', '新增/编辑复用同一表单', '删除带确认与审计'],
    },
    {
      title: '字典 + 引用保护',
      desc: '类别表：删除前检查是否仍被流水引用，避免孤引用。',
      href: '/cockpit/business/registry/categories',
      steps: ['类别可编辑色调与排序', '引用计数实时算', '被引用时拒绝删除'],
    },
    {
      title: '主从明细 + 隐藏配置页',
      desc: '项目表 → 项目配置：隐藏页不进侧栏，从列表进入，保存后回到当前项目上下文。',
      href: '/cockpit/business/registry/project-config?project=p-cockpit',
      steps: ['隐藏页可路由', '_next 保留筛选上下文', '关联流水/交付物只读明细'],
    },
    {
      title: '只读汇总 + 状态总览',
      desc: '服务总览：跨模块列出当前运行依赖与说明。',
      href: '/cockpit/manage/services/adapters',
      steps: ['按类别展示运行组件', '统一令牌样式', '与系统设置页联动'],
    },
  ];
  return h('div', { class: 'app-page' }, [
    pageHead('组合配方', '把无头组件拼成真实页面范式；下面每张卡片都能一键跳到正在运行的实例。', [
      btnLink('/cockpit/business/design-assets/components', '返回组件中心', { variant: 'ghost', size: 'sm' }),
    ]),
    h('div', { class: 'app-grid app-grid-2' }, recipes.map((r) => card({
      title: [icon('layers', 'app-icon-sm'), r.title],
      sub: r.desc,
      body: [
        h('ol', { class: 'app-prose', style: { paddingLeft: '18px' } }, r.steps.map((s) => h('li', {}, s))),
        h('div', { class: 'app-actions' }, [btnLink(r.href, '打开实例', { variant: 'primary', size: 'sm', iconName: 'arrow-right' })]),
      ],
    }))),
  ]);
}