/**
 * Vue 框架下的布局绑定表：复用布局自带模型装配器（与 React 完全同一份 `model.ts`），
 * 配上原生 Vue 布局薄绑定（`bindings/vue.ts`），不经过任何 React 兼容垫片。
 */
import { h } from 'vue';

export function vueShellIcon(symbolName: string, options?: { size?: string; className?: string }): unknown {
  const className = options?.className === undefined ? 'kw-icon' : `kw-icon ${options.className}`;
  return h('svg', {
    class: className, 'data-size': options?.size ?? 'md', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', focusable: 'false',
  }, [h('use', { href: `#icon-${symbolName}` })]);
}

import type { NavigationResolution, NavigationTarget } from '../../../public/contracts/navigation/src/index.ts';
import type { ShellLayoutBinding, ShellModelInput, ShellNavigationModel } from '../../types.ts';
import { createConsoleShellVueBinding } from '../../../frontend/shells/implementations/console/src/bindings/vue.ts';
import { consoleNavigationModel, buildConsoleShellModel, assertConsolePrimaryNavSlot } from '../../../frontend/shells/implementations/console/src/model.ts';
import { createTopnavShellVueBinding } from '../../../frontend/shells/implementations/topnav/src/bindings/vue.ts';
import { topnavNavigationModel, buildTopnavShellModel, assertTopnavPrimaryNavSlot } from '../../../frontend/shells/implementations/topnav/src/model.ts';

const consoleVue = createConsoleShellVueBinding();
const topnavVue = createTopnavShellVueBinding();

const consoleLayout: ShellLayoutBinding = {
  layoutId: 'console',
  consumesContentTracks: true,
  framework: 'vue',
  assertPrimaryNavPlacement: assertConsolePrimaryNavSlot,
  navigationModel: (view: NavigationResolution, hrefFor: (target: NavigationTarget) => string): ShellNavigationModel =>
    consoleNavigationModel(view, hrefFor) as ShellNavigationModel,
  shellModel: (input: ShellModelInput) => buildConsoleShellModel(input),
  shell: (model: Record<string, unknown>) => h(consoleVue.ConsoleShell as never, model),
  navigation: (model, icon) => ({
    primary: [
      model.navContext === undefined ? null : h(consoleVue.ConsoleNavContext as never, { context: model.navContext, icon }),
      h(consoleVue.ConsoleNavSections as never, { sections: model.navSections, icon }),
    ],
    drawer: [],
    breadcrumb: [],
  }),
};

const topnavLayout: ShellLayoutBinding = {
  layoutId: 'topnav',
  consumesContentTracks: true,
  framework: 'vue',
  assertPrimaryNavPlacement: assertTopnavPrimaryNavSlot,
  navigationModel: (view: NavigationResolution, hrefFor: (target: NavigationTarget) => string): ShellNavigationModel =>
    topnavNavigationModel(view, hrefFor) as ShellNavigationModel,
  shellModel: (input: ShellModelInput) => buildTopnavShellModel(input),
  shell: (model: Record<string, unknown>) => h(topnavVue.TopnavShell as never, model),
  navigation: (model, icon) => {
    const navProps: Record<string, unknown> = {
      sections: model.navSections, icon,
      ...(model.navContext === undefined ? {} : { context: model.navContext }),
    };
    return {
      primary: [h(topnavVue.TopnavNav as never, navProps)],
      drawer: [h(topnavVue.TopnavDrawerNav as never, navProps)],
      breadcrumb: [h(topnavVue.TopnavBreadcrumb as never, { context: model.breadcrumbContext, icon })],
    };
  },
};

export const VUE_SHELL_BINDINGS: Readonly<Record<string, ShellLayoutBinding>> = {
  console: consoleLayout,
  topnav: topnavLayout,
};
