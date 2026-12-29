/** Workspace 模块（第三层）：工作空间与成员状态。 */
import { workspaceOverview } from './page.ts';
import type { KaiwuModule } from '../../app/types.ts';

export const workspaceModule: KaiwuModule = {
  registration: {
    id: 'workspace',
    titleKey: 'nav.workspace',
    slots: ['primary-nav', 'main'],
    routes: [{ id: 'workspace.overview', path: '/workspace', titleKey: 'page.workspace', iconId: 'layers', tab: 'single' }],
    navigation: [
      {
        id: 'workspace',
        labelKey: '工作',
        role: 'primary',
        order: 10,
        items: [{ id: 'nav.workspace', kind: 'page', labelKey: '工作空间', iconId: 'layers', order: 30, target: { routeId: 'workspace.overview' } }],
      },
    ],
  },
  pages: { 'workspace.overview': workspaceOverview },
};
