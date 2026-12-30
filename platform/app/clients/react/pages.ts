/**
 * 客户端页面登记：登记已数据化的路由页面（`load` + `view`），供客户端导航直接渲染。
 *
 * 约束：这里只能引用浏览器可用的页面模块——页面文件不得 import `react-dom/server`、
 * `node:*` 或服务端能力；`load` 也不会在客户端执行（数据由 `/api/data` 提供）。
 */
import type { ModuleRouteView } from '../../types.ts';
import { assetsCatalog } from '../../../modules/assets/page.ts';
import { projectsList } from '../../../modules/projects/page.ts';
import { studioPageView } from '../../../modules/studio/page.ts';
import { workbenchHome } from '../../../modules/workbench/page.ts';
import { workspaceOverview } from '../../../modules/workspace/page.ts';

export const CLIENT_PAGES: Record<string, ModuleRouteView<never>> = {
  'workbench.home': workbenchHome as unknown as ModuleRouteView<never>,
  'workspace.overview': workspaceOverview as unknown as ModuleRouteView<never>,
  'projects.list': projectsList as unknown as ModuleRouteView<never>,
  'studio.start': studioPageView as unknown as ModuleRouteView<never>,
  'assets.catalog': assetsCatalog as unknown as ModuleRouteView<never>,
};
