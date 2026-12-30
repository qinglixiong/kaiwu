/**
 * 控制台（平台自身应用）的模块清单（第三层）。
 *
 * 平台运行时（`registry`/`render`/`host`）不认识这里任何模块；控制台入口在自己的组合根里
 * 安装这份清单，产品项目安装自己的清单。顺序由导航树节点 order 决定，不在页面里拼装。
 */
import { assetsModule } from '../modules/assets/index.ts';
import { projectsModule } from '../modules/projects/index.ts';
import { studioModule } from '../modules/studio/index.ts';
import { workbenchModule } from '../modules/workbench/index.ts';
import { workspaceModule } from '../modules/workspace/index.ts';
import { appModules, configureAppModules } from './registry.ts';
import type { KaiwuModule } from './types.ts';

export const KAIWU_MODULES: readonly KaiwuModule[] = Object.freeze([
  workbenchModule,
  studioModule,
  workspaceModule,
  projectsModule,
  assetsModule,
]);

/** 控制台组合根：仅在应用清单尚未装配时安装，产品入口已经装配过就不覆盖。 */
export function installConsoleModules(): void {
  if (appModules().length === 0) configureAppModules(KAIWU_MODULES);
}
