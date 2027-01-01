/** Assets 模块（第三层）：平台声明投影资产中心（总览 → 主题 → 槽位 → 外壳 → 模板/区块口径 → 组件 → 契约）、多端预览与能力资产目录。
 *
 * 页面本体在 `page.ts`（route module）；本文件只负责注册与导航子树，导航直接投影现行声明。
 */
import { phrase } from '../../app/showcase/model/glossary.ts';
import type { ShowcaseCatalogView } from '../../app/showcase/index.ts';
import { categoryCatalogPath, loadCategoryCatalog } from '../../app/showcase/model/category.ts';
import type { NavigationNodeDef, NavigationSectionDef } from '../../public/contracts/navigation/src/index.ts';
import type { AppContext, KaiwuModule } from '../../app/types.ts';
import { assetsCatalog } from './page.ts';

type CategoryId = 'slot' | 'page-template' | 'block' | 'component' | 'theme' | 'contract' | 'category';

const WORKBENCH_CATEGORIES: readonly { id: CategoryId; title: string; hint: string }[] = [
  { id: 'theme', title: '主题', hint: '界面外观由哪些 CSS 变量组成：按变量类型直接可视化' },
  { id: 'slot', title: '槽位目录', hint: '平台提供哪些标准槽位、每个槽位是什么、放在哪' },
  { id: 'page-template', title: '页面模板', hint: '这类页面该有哪些区、哪些状态（按标准 §7.2 逐类建立）' },
  { id: 'block', title: '业务区块 / 模式', hint: '常见组合怎么拼（目录待建）' },
  { id: 'component', title: '基础组件', hint: '具体控件有哪些、状态矩阵、尺寸、令牌依赖' },
  { id: 'contract', title: '契约与绑定', hint: '这些东西怎么接线：公开契约与依赖声明' },
  { id: 'category', title: '品类', hint: '一类交互问题的标准解：共享契约 + 变体资产 + 样板间' },
];

function slugId(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

function catalogNavNodes(ctx: AppContext, category: CategoryId): NavigationNodeDef[] {
  return ctx.showcase.filter((item) => item.category === category).map((catalog, assetIndex) => ({
    id: `assets.asset.${slugId(catalog.asset)}`,
    kind: 'page' as const,
    labelKey: catalog.title,
    iconId: 'box',
    order: (assetIndex + 1) * 10,
    target: { routeId: 'assets.catalog', params: { asset: catalog.asset } },
    children: catalog.stories.map((story, storyIndex) => ({
      id: `assets.story.${slugId(catalog.asset)}.${slugId(story.id)}`,
      kind: 'page' as const,
      labelKey: story.title,
      iconId: 'file-text',
      subtitle: story.ends.map((end) => end.label).join(' · '),
      order: (storyIndex + 1) * 10,
      target: { routeId: 'assets.catalog', params: { asset: catalog.asset, story: story.id } },
    })),
  }));
}

/** 资产中心主导航子树：总览 → 主题 → 槽位 → 外壳 → 页面模板 → 业务区块 → 基础组件 → 契约与绑定。
 *  按「外观词汇 → 语义承载 → 组合单元 → 交互与接线」的依赖顺序组织；每层声明直接投影，未建目录的分类标待建。 */
export function assetNavigation(ctx: AppContext): readonly NavigationSectionDef[] {
  const projection = ctx.projection;
  const categoryCatalog = loadCategoryCatalog(categoryCatalogPath(ctx.resourcesRoot));
  const counts: Readonly<Record<CategoryId, number>> = {
    theme: projection.themes.length,
    slot: projection.slots.length,
    'page-template': projection.pageTemplates.length,
    block: 0,
    component: projection.components.length,
    contract: projection.contracts.length,
    category: categoryCatalog.categories.length,
  };
  const categories: NavigationNodeDef[] = WORKBENCH_CATEGORIES.map((category, index) => {
    const base = {
      id: `assets.cat.${category.id}`,
      kind: 'group' as const,
      labelKey: category.title,
      iconId: 'folder',
      order: (index + 2) * 10,
      badge: counts[category.id] > 0 ? String(counts[category.id]) : '待建',
    };
    let children: NavigationNodeDef[] = [];
    if (category.id === 'slot') {
      children = [
        { id: 'assets.slot.catalog', kind: 'page', labelKey: '槽位目录总览', iconId: 'layout-grid', order: 5,
          target: { routeId: 'assets.catalog', params: { view: 'catalog' } } },
        ...projection.slots.slice().sort((a, b) => a.id.localeCompare(b.id)).map((slot, slotIndex) => ({
          id: `assets.slot.${slugId(slot.id)}`, kind: 'page' as const, labelKey: slot.label, iconId: 'layout-grid', order: (slotIndex + 1) * 10,
          target: { routeId: 'assets.catalog', params: { slot: slot.id } },
        })),
      ];
    } else if (category.id === 'component') {
      // 一个组件一条主线：父节点是组件详情，子节点是它声明的活样例；不再额外挂一份预览目录。
      children = projection.components.map((component, componentIndex) => ({
        id: `assets.component.${slugId(component.id)}`, kind: 'page' as const, labelKey: component.title, iconId: 'box', order: (componentIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { component: component.id } },
        children: component.previews.map((story, storyIndex) => ({
          id: `assets.story.${slugId(component.id)}.${slugId(story.id)}`, kind: 'page' as const, labelKey: story.title, iconId: 'file-text', order: (storyIndex + 1) * 10,
          subtitle: story.ends.map((end) => phrase('breakpoint', end)).join(' · '),
          target: { routeId: 'assets.catalog', params: { asset: component.id, story: story.id } },
        })),
      }));
    } else if (category.id === 'page-template') {
      // 页面模板一个模板一条主线：父节点是模板的多端活样例，子节点是它声明的故事。
      children = projection.pageTemplates.map((template, templateIndex) => ({
        id: `assets.template.${slugId(template.id)}`, kind: 'page' as const, labelKey: template.title, iconId: 'file-text', order: (templateIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { asset: template.id } },
        children: template.previews.map((story, storyIndex) => ({
          id: `assets.template.${slugId(template.id)}.${slugId(story.id)}`, kind: 'page' as const, labelKey: story.title, iconId: 'file-text', order: (storyIndex + 1) * 10,
          subtitle: story.ends.map((end) => phrase('breakpoint', end)).join(' · '),
          target: { routeId: 'assets.catalog', params: { asset: template.id, story: story.id } },
        })),
      }));
    } else if (category.id === 'theme') {
      children = projection.themes.map((theme, themeIndex) => ({
        id: `assets.theme.${slugId(theme.id)}`, kind: 'page' as const, labelKey: theme.title, iconId: 'sun', order: (themeIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { 'theme-id': theme.id } },
      }));
    } else if (category.id === 'category') {
      children = categoryCatalog.categories.map((item, categoryIndex) => ({
        id: `assets.category.${slugId(item.id)}`, kind: 'page' as const, labelKey: item.title, iconId: 'file-text', order: (categoryIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { view: 'category', category: item.id } },
      }));
    } else if (category.id === 'contract') {
      children = [...catalogNavNodes(ctx, 'contract'), ...projection.contracts.map((contract, contractIndex) => ({
        id: `assets.contract.${slugId(contract.id)}`, kind: 'page' as const, labelKey: contract.id, iconId: 'file-text', order: 100 + (contractIndex + 1) * 10,
        target: { routeId: 'assets.catalog', params: { contract: contract.id } },
      }))];
    } else {
      children = catalogNavNodes(ctx, category.id);
    }
    return children.length === 0 ? { ...base, state: 'planned' } : { ...base, children };
  });
  /** 一级「布局」的子树：13 种形态逐个列开，有活样例的形态把它的故事挂在下面。
   *  「由哪个实现提供」是形态自己的属性（implementation），不再单独占一个导航分类。 */
  const formNodes: NavigationNodeDef[] = projection.shells
    .filter((shell) => shell.form)
    .map((shell, shellIndex) => {
      const delivered = ctx.showcase.find((catalog) => catalog.asset === shell.implementation);
      // 一个实现可能同时承载多种形态：只把「点名这个形态」的样例挂到它下面，不把实现的所有样例重复挂一遍。
      const ownStories = delivered === undefined
        ? []
        : delivered.stories.filter((story) => story.props?.form === undefined || story.props.form === shell.id);
      const base = {
        id: `assets.form.${slugId(shell.id)}`,
        kind: 'page' as const,
        labelKey: shell.title,
        iconId: 'layout-grid',
        order: (shellIndex + 1) * 10,
        subtitle: delivered ? delivered.title : '声明形态',
        target: { routeId: 'assets.catalog', params: { facet: 'layout', shell: shell.id } },
      };
      if (ownStories.length === 0) return base;
      return {
        ...base,
        children: ownStories.map((story, storyIndex) => ({
          id: `assets.story.${slugId(shell.implementation)}.${slugId(story.id)}`,
          kind: 'page' as const,
          labelKey: story.title,
          iconId: 'file-text',
          order: (storyIndex + 1) * 10,
          subtitle: story.ends.map((end) => end.label).join(' · '),
          target: { routeId: 'assets.catalog', params: { asset: shell.implementation, story: story.id } },
        })),
      };
    });
  return [{
    id: 'workspace',
    labelKey: '工作',
    role: 'primary',
    order: 10,
    items: [{
      id: 'nav.assets',
      kind: 'page',
      labelKey: '资产中心',
      iconId: 'box',
      order: 50,
      target: { routeId: 'assets.catalog', params: { view: 'overview' } },
      children: [
        {
          id: 'assets.overview',
          kind: 'page',
          labelKey: '资产总览',
          iconId: 'layout-grid',
          order: 10,
          target: { routeId: 'assets.catalog', params: { view: 'overview' } },
        },
        {
          id: 'assets.layout',
          kind: 'group',
          labelKey: '布局',
          iconId: 'chart-column',
          order: 14,
          badge: String(formNodes.length),
          children: [
            {
              id: 'assets.layout.all',
              kind: 'page',
              labelKey: '全部布局',
              iconId: 'layout-grid',
              order: 5,
              target: { routeId: 'assets.catalog', params: { view: 'layout' } },
            },
            ...formNodes,
          ],
        },
        {
          id: 'assets.models',
          kind: 'page',
          labelKey: '运行与配置',
          iconId: 'layers',
          order: 15,
          target: { routeId: 'assets.catalog', params: { view: 'models' } },
        },
        ...categories,
      ],
    }],
  }];
}

/* ---------------- 页面：只负责取资产与套用登记视图 ---------------- */

export const assetsModule: KaiwuModule = {
  registration: {
    id: 'assets', titleKey: 'nav.assets', slots: ['primary-nav', 'main'],
    routes: [{ id: 'assets.catalog', path: '/assets', titleKey: 'page.assets', iconId: 'box', tab: 'single' }],
    navigation: [{ id: 'workspace', labelKey: '工作', role: 'primary', order: 10, items: [{ id: 'nav.assets', kind: 'page', labelKey: '资产中心', iconId: 'box', order: 50, target: { routeId: 'assets.catalog' } }] }],
  },
  navigationFor: assetNavigation,
  pages: { 'assets.catalog': assetsCatalog },
};
