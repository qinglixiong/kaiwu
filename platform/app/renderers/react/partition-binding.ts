/**
 * partition 实现的应用侧绑定：13 种形态共用这一份绑定，形态只决定「盒子怎么摆」。
 *
 * 槽位内容全部取自真实数据（导航、账号、页签、状态、页面），与 console 走同一份模型装配，
 * 所以切换形态只换布局，不换数据源，也不会冒出一块 demo 内容。
 *
 * 每个槽位按算法算出的**呈现形态**（`context.slot.presentation`）交付表现：
 * 完整树、紧凑树、图标条、顶栏横排、顶栏菜单、底栏图标、内容区悬浮按钮……
 * 收拢容器一律用原生 `details/summary`：可访问、零额外状态、首屏与客户端同一份标记。
 */
import * as React from 'react';
import type { ShellLayoutBinding, ShellLayoutSource, ShellModelInput, ShellNavigationModel, ShellIconNode } from '../../types.ts';
import { createConsoleShellBinding } from '../../../frontend/shells/implementations/console/src/bindings/react.ts';
import { buildConsoleShellModel, consoleNavigationModel } from '../../../frontend/shells/implementations/console/src/model.ts';
import { createPartitionShellBinding, type PartitionSlotContext } from '../../../frontend/shells/implementations/partition/src/bindings/react.ts';
import { algorithmOfLayout, partitionLayoutOf, type PartitionLayout } from '../../../frontend/shells/implementations/partition/src/declaration.ts';
import { minWidthAt } from '../../../frontend/shells/implementations/partition/src/breakpoint.ts';
import { presentationById } from '../../../public/contracts/shell-slots/src/index.ts';

const consoleReact = createConsoleShellBinding(React);
const PartitionShell = createPartitionShellBinding(React as never);

type NavItem = { readonly id: string; readonly label?: string; readonly href?: string; readonly iconId?: string };
type NavSection = { readonly id: string; readonly label?: string; readonly items?: readonly NavItem[] };
type ShellFacts = Record<string, unknown> & { readonly icon: ShellIconNode };

const h = (type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown =>
  React.createElement(type as never, props as never, ...(children as never[]));

/** 档位由客户端实测宽算出（`ShellClientController`），绑定只翻译，不再写死桌面档。 */
function breakpointOfModel(model: Record<string, unknown>): 'desktop' | 'tablet' | 'mobile' | undefined {
  const value = model.breakpoint;
  return value === 'desktop' || value === 'tablet' || value === 'mobile' ? value : undefined;
}

const asArray = <T,>(value: unknown): readonly T[] => (Array.isArray(value) ? (value as readonly T[]) : []);

function navItems(facts: ShellFacts): readonly NavItem[] {
  return asArray<NavSection>(facts.navSections).flatMap((section) => section.items ?? []);
}

/** 导航项 → 链接；href 由统一导航解析给出，外壳不自己拼地址。 */
function navLink(item: NavItem, facts: ShellFacts, mode: 'icon' | 'both'): unknown {
  const icon = facts.icon;
  // 图标是节点，不是组件类型：直接作为子节点用。
  const iconNode = item.iconId === undefined ? null : icon(item.iconId, { size: 'sm' });
  const label = h('span', { className: 'kw-pt-nav-label' }, item.label ?? '');
  return h('a', { className: 'kw-btn is-ghost is-md', href: item.href ?? '#', title: item.label ?? '' },
    mode === 'icon' ? iconNode : h('span', { className: 'kw-pt-nav-item' }, iconNode as never, label as never));
}

/** 收拢容器：原生 details，点开即用，不依赖客户端状态。 */
function disclosure(className: string, summary: unknown, children: readonly unknown[], summaryClass = 'kw-btn is-ghost is-md'): unknown {
  return h('details', { className }, h('summary', { className: summaryClass }, summary as never), h('div', { className: `${className}-panel` }, ...(children as never[])));
}

function slotContent(context: PartitionSlotContext, facts: ShellFacts): unknown {
  const icon = facts.icon;
  const presentation = context.slot.presentation;
  const list = navItems(facts);
  switch (context.slot.id) {
    case 'project-switcher':
      return presentation === 'switcher-icon'
        ? h('button', { type: 'button', className: 'kw-btn is-ghost is-md', title: '项目' }, icon('package', { size: 'sm' }) as never)
        : h('span', { className: 'kw-pt-switcher' },
          h('strong', null, typeof facts.workspaceName === 'string' ? facts.workspaceName : ''),
          typeof facts.projectCount === 'number' && facts.projectCount > 0 ? h('span', { className: 'kw-pt-switcher-count' }, String(facts.projectCount)) : null);
    case 'brand':
      return h('span', { className: 'kw-pt-brand' }, typeof facts.appTitle === 'string' ? facts.appTitle : '');
    case 'search':
      return presentation === 'search-icon'
        ? disclosure('kw-pt-search-pop', icon('search', { size: 'sm' }) as never, [h('input', { className: 'kw-input', type: 'search', placeholder: '搜索', 'aria-label': '搜索' })])
        : h('input', { className: 'kw-input kw-pt-search', type: 'search', placeholder: '搜索', 'aria-label': '搜索' });
    case 'notifications':
      return presentation === 'notifications-dot'
        ? h('button', { type: 'button', className: 'kw-btn is-ghost is-md', title: '通知' }, icon('bell', { size: 'sm' }) as never)
        : h('button', { type: 'button', className: 'kw-btn is-ghost is-md' }, icon('bell', { size: 'sm' }) as never, h('span', null, '通知'));
    case 'help':
      return presentation === 'help-icon'
        ? h('button', { type: 'button', className: 'kw-btn is-ghost is-md', title: '帮助' }, icon('circle-help', { size: 'sm' }) as never)
        : h('button', { type: 'button', className: 'kw-btn is-ghost is-md' }, icon('circle-help', { size: 'sm' }) as never, h('span', null, '帮助'));
    case 'settings':
      return presentation === 'settings-icon'
        ? h('button', { type: 'button', className: 'kw-btn is-ghost is-md', title: '设置' }, icon('settings', { size: 'sm' }) as never)
        : h('button', { type: 'button', className: 'kw-btn is-ghost is-md' }, icon('settings', { size: 'sm' }) as never, h('span', null, '设置'));
    case 'user-menu': {
      const initial = typeof facts.accountInitial === 'string' ? facts.accountInitial : '';
      const name = typeof facts.accountName === 'string' ? facts.accountName : '';
      if (presentation === 'account-avatar') {
        return disclosure('kw-pt-account-pop', h('span', { className: 'kw-pt-avatar' }, initial), [h('span', { className: 'kw-pt-account-name' }, name)]);
      }
      return h('span', { className: 'kw-pt-account' }, h('span', { className: 'kw-pt-avatar' }, initial), h('span', { className: 'kw-pt-account-name' }, name));
    }
    case 'primary-nav':
      switch (presentation) {
        case 'nav-rail':
          // 图标轨：竖条只够放图标，标签收进 title 与 aria。
          return h('nav', { className: 'kw-pt-rail', 'aria-label': '主导航' }, ...list.map((item) => navLink(item, facts, 'icon')));
        case 'nav-bar': {
          // 横排导航：明面只留到契约声明的可点区域上限（`overflowItemLimit`），其余收进「更多」。
          // 不按项数全摊开：带子宽度是声明给的，项数一旦超过上限就会把内容顶出带外，那是撑破而不是排布。
          const cap = presentationById('nav-bar')?.overflowItemLimit ?? list.length;
          const head = list.slice(0, cap);
          const rest = list.slice(cap);
          return h('nav', { className: 'kw-pt-nav-inline', 'aria-label': '主导航' },
            ...head.map((item) => navLink(item, facts, 'both')),
            rest.length === 0 ? null : disclosure('kw-pt-navmenu', h('span', { className: 'kw-pt-nav-summary' }, icon('menu', { size: 'sm' }), h('span', null, '更多')), rest.map((item) => navLink(item, facts, 'both'))));
        }
        case 'nav-bar-icons': {
          // 底栏明面只放前 5 项，其余收进「更多」：可点区域上限是行业取值，不是各套自定。
          const head = list.slice(0, 5);
          const rest = list.slice(5);
          return h('nav', { className: 'kw-pt-bottomnav', 'aria-label': '主导航' },
            ...head.map((item) => navLink(item, facts, 'both')),
            rest.length === 0 ? null : disclosure('kw-pt-navmenu is-up', h('span', { className: 'kw-pt-nav-summary' }, icon('menu', { size: 'sm' }), h('span', null, '更多')), rest.map((item) => navLink(item, facts, 'both'))));
        }
        case 'nav-entry': {
          // 入口按钮：这个区放不下任何就地展开的形态，收成一个入口，内容进承载位。
          // 落顶带时贴带内，落内容区时浮在内容之上——同一形态、两种定位，不算两种形态。
          const className = context.main ? 'kw-pt-navmenu kw-pt-float-nav' : 'kw-pt-navmenu';
          return disclosure(className, h('span', { className: 'kw-pt-nav-summary' }, icon('menu', { size: 'sm' }), h('span', null, '导航')), list.map((item) => navLink(item, facts, 'both')), context.main ? 'kw-btn is-secondary is-md' : 'kw-btn is-ghost is-md');
        }
        default:
          // nav-tree：完整树，一级分组可折叠、二级直接可点。侧栏、面板、抽屉共用这一个形态。
          return h(consoleReact.ConsoleNavSections as never, { sections: asArray(facts.navSections), icon });
      }
    case 'secondary-nav':
      if (facts.navContext === undefined) return null;
      // 二级导航只有一种形态：窄容器里的条目列表，落在侧栏、面板、抽屉都是它。
      return h('div', { className: 'kw-pt-subnav' },
        h(consoleReact.ConsoleNavContext as never, { context: facts.navContext, icon }));
    case 'topbar':
      return h(consoleReact.ConsoleTopActions as never, { items: asArray(facts.topActions), icon });
    case 'tabs': {
      const tabs = asArray<{ label?: string }>(facts.tabs);
      if (tabs.length === 0) return null; // 没有打开任何页签是合法状态：整条带不渲染，而不是抛错。
      if (presentation === 'tab-trigger') {
        const current = tabs[0];
        return disclosure('kw-pt-tabs-pop', h('span', null, typeof current?.label === 'string' ? current.label : '页签'), [h(consoleReact.ConsoleTabs as never, { tabs: asArray(facts.tabs), icon })]);
      }
      return h(consoleReact.ConsoleTabs as never, { tabs: asArray(facts.tabs), icon });
    }
    case 'page-header':
      if (facts.navContext === undefined) return null;
      return presentation === 'page-head-compact'
        ? h('div', { className: 'kw-pt-pagehead is-compact' }, h('strong', null, typeof facts.pageTitle === 'string' ? facts.pageTitle : ''))
        // 页面自带页头，外壳只补面包屑，避免两层页头叠在一起。
        : h(consoleReact.ConsoleContentBreadcrumb as never, { context: facts.navContext, icon });
    case 'main':
      return facts.page === undefined || facts.page === null ? null : h(React.Fragment, null, facts.page);
    case 'detail-panel':
      // 页面级从区：内容由页面自己声明，外壳只提供容器；无内容时不占位。
      return null;
    case 'footer':
      return h(consoleReact.ConsoleStatuses as never, { statuses: asArray(facts.statuses), icon });
    case 'overlay':
      return null;
    default:
      return null;
  }
}

/**
 * 由形态声明创建应用侧绑定。`layoutId` 是形态 id（form id），声明本身就是资产，
 * 所以同一个绑定工厂服务全部由 partition 渲染的形态。
 */
export function createPartitionLayoutBinding(source: ShellLayoutSource, layoutId: string): ShellLayoutBinding {
  const layout: PartitionLayout = partitionLayoutOf(source.record, source.algorithms);
  return {
    layoutId,
    consumesContentTracks: true,
    framework: 'react',
    // 导航模型由 console 的框架无关装配给出（navSections / navContext / local）；
    // 形态只决定这些导航落在哪个槽位、以哪种呈现形态交付，不另算一份导航。
    navigationModel: (view, hrefFor): ShellNavigationModel => consoleNavigationModel(view, hrefFor) as unknown as ShellNavigationModel,
    /**
     * 形态只决定摆放：真实数据由 console 模型装配后摊平交给各槽位。
     * 摊平（而不是包一层）是为了与客户端同一套：客户端按 `payload.model` 重建时注入 page/tabs/nav，
     * 形状一致才能同一份绑定在首屏与客户端都成立。
     */
    shellModel: (input: ShellModelInput) => ({
      ...buildConsoleShellModel(input),
      layout,
      layoutRecord: source.record,
      // 算法档跟着模型走：首屏渲染与客户端重建读同一份，切换后刷新不会悄悄回默认档。
      algorithm: input.algorithm ?? layout.defaultLayout,
    }),
    shell: (model: Record<string, unknown>) => {
      // 客户端重建的模型从载荷来，layout 以模型里的为准（两端口径一致）。
      const shellLayout = (model.layout as PartitionLayout | undefined) ?? layout;
      const facts: ShellFacts = { ...model, icon: model.icon as ShellIconNode };
      const algorithm = algorithmOfLayout(shellLayout, typeof model.algorithm === 'string' ? model.algorithm : undefined);
      return React.createElement(PartitionShell as never, {
        layout: shellLayout,
        algorithm: model.algorithm as string | undefined,
        breakpoint: breakpointOfModel(model),
        // 首屏还没有实测宽：外壳不宣称档位，页面壳按最小可用宽决定先藏还是先显示。
        bootPending: breakpointOfModel(model) === undefined,
        minWidth: minWidthAt(shellLayout, algorithm, 'desktop'),
        renderSlot: (context: PartitionSlotContext) => slotContent(context, facts),
      });
    },
    // 外壳外的导航标记与 console 同一份装配：形态换的是槽位落位，不是导航内容。
    navigation: (model, icon) => ({
      primary: [
        model.navContext === undefined ? null : React.createElement(consoleReact.ConsoleNavContext as never, { context: model.navContext, icon }),
        React.createElement(consoleReact.ConsoleNavSections as never, { sections: model.navSections, icon }),
      ],
      drawer: [],
      breadcrumb: [],
    }),
  };
}
