/**
 * partition 实现的应用侧 Vue 绑定：与 `renderers/react/partition-binding.ts` 一一对应。
 *
 * 形态只决定「盒子怎么摆」，数据仍由 console 的框架无关装配给出，所以两套绑定交出同一份
 * `shellModel` / `navigationModel`（测试守着这条），差别只在建节点的 API。
 * 这里不 import 任何 React；壳与槽位都走 Vue 原生 `h`。
 */
import { h, type VNode } from 'vue';
import type { ShellLayoutBinding, ShellLayoutSource, ShellModelInput, ShellNavigationModel, ShellIconNode } from '../../types.ts';
import { createConsoleShellVueBinding } from '../../../frontend/shells/implementations/console/src/bindings/vue.ts';
import { buildConsoleShellModel, consoleNavigationModel } from '../../../frontend/shells/implementations/console/src/model.ts';
import { createPartitionShellVueBinding, type PartitionSlotContext } from '../../../frontend/shells/implementations/partition/src/bindings/vue.ts';
import { algorithmOfLayout, partitionLayoutOf, type PartitionLayout } from '../../../frontend/shells/implementations/partition/src/declaration.ts';
import { minWidthAt } from '../../../frontend/shells/implementations/partition/src/breakpoint.ts';
import { presentationById } from '../../../public/contracts/shell-slots/src/index.ts';

const consoleVue = createConsoleShellVueBinding();
const PartitionShell = createPartitionShellVueBinding();

type NavItem = { readonly id: string; readonly label?: string; readonly href?: string; readonly iconId?: string };
type NavSection = { readonly id: string; readonly label?: string; readonly items?: readonly NavItem[] };
type ShellFacts = Record<string, unknown> & { readonly icon: ShellIconNode };

const el = (type: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown =>
  h(type as never, (props ?? {}) as never, (children.filter((child) => child !== null && child !== undefined && child !== false) as never[]));

/** 档位由客户端实测宽算出（`ShellClientController`），绑定只翻译，不再写死桌面档。 */
function breakpointOfModel(model: Record<string, unknown>): 'desktop' | 'tablet' | 'mobile' | undefined {
  const value = model.breakpoint;
  return value === 'desktop' || value === 'tablet' || value === 'mobile' ? value : undefined;
}

const asArray = <T,>(value: unknown): readonly T[] => (Array.isArray(value) ? (value as readonly T[]) : []);

function navItems(facts: ShellFacts): readonly NavItem[] {
  return asArray<NavSection>(facts.navSections).flatMap((section) => section.items ?? []);
}

function navLink(item: NavItem, facts: ShellFacts, mode: 'icon' | 'both'): unknown {
  const icon = facts.icon;
  const iconNode = item.iconId === undefined ? null : icon(item.iconId, { size: 'sm' });
  const label = el('span', { class: 'kw-pt-nav-label' }, item.label ?? '');
  return el('a', { class: 'kw-btn is-ghost is-md', href: item.href ?? '#', title: item.label ?? '' },
    mode === 'icon' ? iconNode : el('span', { class: 'kw-pt-nav-item' }, iconNode, label));
}

function disclosure(className: string, summary: unknown, children: readonly unknown[], summaryClass = 'kw-btn is-ghost is-md'): unknown {
  return el('details', { class: className }, el('summary', { class: summaryClass }, summary), el('div', { class: `${className}-panel` }, ...children));
}

/** 页签带：class 与 console 的 React 版一致，外观 CSS 一份。 */
function tabsOf(tabs: readonly { id?: string; title?: string; label?: string; href?: string; iconId?: string; active?: boolean; pinned?: boolean }[], icon: ShellIconNode): unknown[] {
  return tabs.map((tab) => el('div', {
    key: tab.id, class: `kw-tab${tab.active ? ' is-active' : ''}`, 'data-tab': tab.id, title: tab.title,
  },
    el('a', { class: 'kw-tab-main', href: tab.href ?? '#', ...(tab.active ? { 'aria-current': 'page' } : {}) },
      icon(tab.iconId ?? 'house', { size: 'sm' }), el('span', { class: 'kw-tab-name' }, tab.title ?? tab.label ?? '')),
    tab.pinned ? null : el('button', {
      type: 'button', class: 'kw-btn is-sm is-ghost is-icon-only kw-tab-close', 'aria-label': `关闭 ${tab.title ?? tab.label ?? ''}`,
    }, icon('x', { size: 'xs' }))));
}

/** 状态栏：与 console 的 React 版同结构。 */
function statusesOf(statuses: readonly { label?: string; detail?: string; level?: string; stale?: boolean; iconId?: string }[], icon: ShellIconNode): unknown[] {
  return statuses.flatMap((item, index) => [
    index > 0 ? el('span', { key: `sep-${index}`, class: 'kw-status-sep', 'aria-hidden': 'true' }, '·') : null,
    el('span', {
      key: `status-${index}`, class: 'kw-status-item', 'data-level': item.level, 'data-stale': String(item.stale === true),
      title: item.detail, 'aria-label': `${item.label ?? ''}：${item.detail ?? ''}`,
    }, icon(item.iconId ?? 'circle-help', { size: 'sm' }), el('span', { class: 'kw-status-label' }, item.label ?? '')),
  ]);
}

/** 顶栏动作：与 console 的 React 版同结构，省略的是客户端测量后的溢出菜单。 */
function topActionsOf(items: readonly { id?: string; label?: string; href?: string; iconId?: string; active?: boolean }[], icon: ShellIconNode): unknown[] {
  if (items.length === 0) return [];
  return items.map((item) => {
    const inner = [item.iconId ? icon(item.iconId, { size: 'sm' }) : null, el('span', { class: 'label kw-toolbar-label' }, item.label ?? '')];
    const attrs: Record<string, unknown> = {
      class: `kw-btn is-ghost is-sm${item.active ? ' is-active' : ''}`, 'data-top-action': item.id, 'data-action-id': item.id,
      title: item.label ?? '', 'aria-label': item.label ?? '',
    };
    return el('span', { key: item.id, class: 'kw-top-action-slot' }, item.href ? el('a', { ...attrs, href: item.href }, ...inner) : el('button', { ...attrs, type: 'button' }, ...inner));
  });
}

function slotContent(context: PartitionSlotContext, facts: ShellFacts): unknown {
  const icon = facts.icon;
  const presentation = context.slot.presentation;
  const list = navItems(facts);
  switch (context.slot.id) {
    case 'project-switcher':
      return presentation === 'switcher-icon'
        ? el('button', { type: 'button', class: 'kw-btn is-ghost is-md', title: '项目' }, icon('package', { size: 'sm' }))
        : el('span', { class: 'kw-pt-switcher' },
          el('strong', null, typeof facts.workspaceName === 'string' ? facts.workspaceName : ''),
          typeof facts.projectCount === 'number' && facts.projectCount > 0 ? el('span', { class: 'kw-pt-switcher-count' }, String(facts.projectCount)) : null);
    case 'brand':
      return el('span', { class: 'kw-pt-brand' }, typeof facts.appTitle === 'string' ? facts.appTitle : '');
    case 'search':
      return presentation === 'search-icon'
        ? disclosure('kw-pt-search-pop', icon('search', { size: 'sm' }), [el('input', { class: 'kw-input', type: 'search', placeholder: '搜索', 'aria-label': '搜索' })])
        : el('input', { class: 'kw-input kw-pt-search', type: 'search', placeholder: '搜索', 'aria-label': '搜索' });
    case 'notifications':
      return presentation === 'notifications-dot'
        ? el('button', { type: 'button', class: 'kw-btn is-ghost is-md', title: '通知' }, icon('bell', { size: 'sm' }))
        : el('button', { type: 'button', class: 'kw-btn is-ghost is-md' }, icon('bell', { size: 'sm' }), el('span', null, '通知'));
    case 'help':
      return presentation === 'help-icon'
        ? el('button', { type: 'button', class: 'kw-btn is-ghost is-md', title: '帮助' }, icon('circle-help', { size: 'sm' }))
        : el('button', { type: 'button', class: 'kw-btn is-ghost is-md' }, icon('circle-help', { size: 'sm' }), el('span', null, '帮助'));
    case 'settings':
      return presentation === 'settings-icon'
        ? el('button', { type: 'button', class: 'kw-btn is-ghost is-md', title: '设置' }, icon('settings', { size: 'sm' }))
        : el('button', { type: 'button', class: 'kw-btn is-ghost is-md' }, icon('settings', { size: 'sm' }), el('span', null, '设置'));
    case 'user-menu': {
      const initial = typeof facts.accountInitial === 'string' ? facts.accountInitial : '';
      const name = typeof facts.accountName === 'string' ? facts.accountName : '';
      if (presentation === 'account-avatar') {
        return disclosure('kw-pt-account-pop', el('span', { class: 'kw-pt-avatar' }, initial), [el('span', { class: 'kw-pt-account-name' }, name)]);
      }
      return el('span', { class: 'kw-pt-account' }, el('span', { class: 'kw-pt-avatar' }, initial), el('span', { class: 'kw-pt-account-name' }, name));
    }
    case 'primary-nav':
      switch (presentation) {
        case 'nav-rail':
          return el('nav', { class: 'kw-pt-rail', 'aria-label': '主导航' }, ...list.map((item) => navLink(item, facts, 'icon')));
        case 'nav-bar': {
          // 与 React 绑定同一口径：明面留到 `overflowItemLimit`，其余进「更多」承载位。
          const cap = presentationById('nav-bar')?.overflowItemLimit ?? list.length;
          const head = list.slice(0, cap);
          const rest = list.slice(cap);
          return el('nav', { class: 'kw-pt-nav-inline', 'aria-label': '主导航' },
            ...head.map((item) => navLink(item, facts, 'both')),
            rest.length === 0 ? null : disclosure('kw-pt-navmenu', el('span', { class: 'kw-pt-nav-summary' }, icon('menu', { size: 'sm' }), el('span', null, '更多')), rest.map((item) => navLink(item, facts, 'both'))));
        }
        case 'nav-bar-icons': {
          const head = list.slice(0, 5);
          const rest = list.slice(5);
          return el('nav', { class: 'kw-pt-bottomnav', 'aria-label': '主导航' },
            ...head.map((item) => navLink(item, facts, 'both')),
            rest.length === 0 ? null : disclosure('kw-pt-navmenu is-up', el('span', { class: 'kw-pt-nav-summary' }, icon('menu', { size: 'sm' }), el('span', null, '更多')), rest.map((item) => navLink(item, facts, 'both'))));
        }
        case 'nav-entry': {
          const className = context.main ? 'kw-pt-navmenu kw-pt-float-nav' : 'kw-pt-navmenu';
          return disclosure(className, el('span', { class: 'kw-pt-nav-summary' }, icon('menu', { size: 'sm' }), el('span', null, '导航')), list.map((item) => navLink(item, facts, 'both')), context.main ? 'kw-btn is-secondary is-md' : 'kw-btn is-ghost is-md');
        }
        default:
          return el(consoleVue.ConsoleNavSections as never, { sections: asArray(facts.navSections), icon });
      }
    case 'secondary-nav':
      if (facts.navContext === undefined) return null;
      return el('div', { class: 'kw-pt-subnav' }, el(consoleVue.ConsoleNavContext as never, { context: facts.navContext, icon }));
    case 'topbar':
      return topActionsOf(asArray(facts.topActions), icon);
    case 'tabs': {
      const tabs = asArray<{ label?: string; title?: string }>(facts.tabs);
      if (tabs.length === 0) return null;
      if (presentation === 'tab-trigger') {
        const current = tabs[0];
        return disclosure('kw-pt-tabs-pop', el('span', null, typeof current?.label === 'string' ? current.label : current?.title ?? '页签'), tabsOf(asArray(facts.tabs), icon));
      }
      return tabsOf(asArray(facts.tabs), icon);
    }
    case 'page-header':
      if (facts.navContext === undefined) return null;
      return presentation === 'page-head-compact'
        ? el('div', { class: 'kw-pt-pagehead is-compact' }, el('strong', null, typeof facts.pageTitle === 'string' ? facts.pageTitle : ''))
        : el(consoleVue.ConsoleContentBreadcrumb as never, { context: facts.navContext, icon });
    case 'main':
      return facts.page === undefined || facts.page === null ? null : facts.page;
    case 'detail-panel':
      return null;
    case 'footer':
      return statusesOf(asArray(facts.statuses), icon);
    case 'overlay':
      return null;
    default:
      return null;
  }
}

/** 由形态声明创建应用侧 Vue 绑定：同一个工厂服务全部由 partition 渲染的形态。 */
export function createPartitionLayoutBinding(source: ShellLayoutSource, layoutId: string): ShellLayoutBinding {
  const layout: PartitionLayout = partitionLayoutOf(source.record, source.algorithms);
  return {
    layoutId,
    consumesContentTracks: true,
    framework: 'vue',
    navigationModel: (view, hrefFor): ShellNavigationModel => consoleNavigationModel(view, hrefFor) as unknown as ShellNavigationModel,
    shellModel: (input: ShellModelInput) => ({
      ...buildConsoleShellModel(input),
      layout,
      layoutRecord: source.record,
      algorithm: input.algorithm ?? layout.defaultLayout,
    }),
    shell: (model: Record<string, unknown>) => {
      const shellLayout = (model.layout as PartitionLayout | undefined) ?? layout;
      const facts: ShellFacts = { ...model, icon: model.icon as ShellIconNode };
      const algorithm = algorithmOfLayout(shellLayout, typeof model.algorithm === 'string' ? model.algorithm : undefined);
      return el(PartitionShell as never, {
        layout: shellLayout,
        algorithm: model.algorithm as string | undefined,
        breakpoint: breakpointOfModel(model),
        bootPending: breakpointOfModel(model) === undefined,
        minWidth: minWidthAt(shellLayout, algorithm, 'desktop'),
        renderSlot: (context: PartitionSlotContext) => slotContent(context, facts),
      }) as VNode;
    },
    navigation: (model, icon) => ({
      primary: [
        model.navContext === undefined ? null : el(consoleVue.ConsoleNavContext as never, { context: model.navContext, icon }),
        el(consoleVue.ConsoleNavSections as never, { sections: model.navSections, icon }),
      ],
      drawer: [],
      breadcrumb: [],
    }),
  };
}
