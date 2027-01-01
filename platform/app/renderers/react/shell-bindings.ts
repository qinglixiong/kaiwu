/**
 * React 框架下的布局绑定表：把布局自带模型装配器（`shells/<id>/src/model.ts`）与
 * React 壳部件薄绑定（`shells/<id>/src/bindings/react.ts`）组合成统一 `ShellLayoutBinding`。
 */
import * as React from 'react';
import type { NavigationResolution, NavigationTarget } from '../../../public/contracts/navigation/src/index.ts';
import type { ShellLayoutBinding, ShellModelInput, ShellNavigationModel, ShellIconNode } from '../../types.ts';
import { createConsoleShellBinding } from '../../../frontend/shells/implementations/console/src/bindings/react.ts';
import { consoleNavigationModel, buildConsoleShellModel, assertConsolePrimaryNavSlot } from '../../../frontend/shells/implementations/console/src/model.ts';
import { createTopnavShellBinding } from '../../../frontend/shells/implementations/topnav/src/bindings/react.ts';
import { topnavNavigationModel, buildTopnavShellModel, assertTopnavPrimaryNavSlot } from '../../../frontend/shells/implementations/topnav/src/model.ts';

const consoleReact = createConsoleShellBinding(React);
const topnavReact = createTopnavShellBinding(React);

const consoleLayout: ShellLayoutBinding = {
  layoutId: 'console',
  consumesContentTracks: true,
  framework: 'react',
  assertPrimaryNavPlacement: assertConsolePrimaryNavSlot,
  navigationModel: (view: NavigationResolution, hrefFor: (target: NavigationTarget) => string): ShellNavigationModel =>
    consoleNavigationModel(view, hrefFor) as ShellNavigationModel,
  shellModel: (input: ShellModelInput) => buildConsoleShellModel(input),
  shell: (model: Record<string, unknown>) => React.createElement(consoleReact.ConsoleShell as never, model as never),
  navigation: (model, icon) => ({
    primary: [
      model.navContext === undefined ? null : React.createElement(consoleReact.ConsoleNavContext as never, { context: model.navContext, icon }),
      React.createElement(consoleReact.ConsoleNavSections as never, { sections: model.navSections, icon }),
    ],
    drawer: [],
    breadcrumb: [],
  }),
};

const topnavLayout: ShellLayoutBinding = {
  layoutId: 'topnav',
  consumesContentTracks: true,
  framework: 'react',
  assertPrimaryNavPlacement: assertTopnavPrimaryNavSlot,
  navigationModel: (view: NavigationResolution, hrefFor: (target: NavigationTarget) => string): ShellNavigationModel =>
    topnavNavigationModel(view, hrefFor) as ShellNavigationModel,
  shellModel: (input: ShellModelInput) => buildTopnavShellModel(input),
  shell: (model: Record<string, unknown>) => React.createElement(topnavReact.TopnavShell as never, model as never),
  navigation: (model, icon) => {
    const navProps = { sections: model.navSections, icon, ...(model.navContext === undefined ? {} : { context: model.navContext }) };
    return {
      primary: [React.createElement(topnavReact.TopnavNav as never, navProps)],
      drawer: [React.createElement(topnavReact.TopnavDrawerNav as never, navProps)],
      breadcrumb: [React.createElement(topnavReact.TopnavBreadcrumb as never, { context: model.breadcrumbContext, icon })],
    };
  },
};

export const REACT_SHELL_BINDINGS: Readonly<Record<string, ShellLayoutBinding>> = {
  console: consoleLayout,
  topnav: topnavLayout,
};
