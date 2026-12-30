/** Projects 模块（第三层）：项目列表、项目概览入口与项目详情检查器（Right Overlay）。 */
import { projectsList } from './page.ts';
import { projectInspector } from './overlay.ts';
import type { KaiwuModule } from '../../app/types.ts';

export const projectsModule: KaiwuModule = {
  registration: {
    id: 'projects',
    titleKey: 'nav.projects',
    slots: ['primary-nav', 'main', 'detail-panel'],
    routes: [{ id: 'projects.list', path: '/projects', titleKey: 'page.projects', iconId: 'folder', tab: 'multi' }],
    navigation: [
      {
        id: 'workspace',
        labelKey: '工作',
        role: 'primary',
        order: 10,
        items: [{ id: 'nav.projects', kind: 'page', labelKey: '我的项目', iconId: 'folder', order: 40, target: { routeId: 'projects.list' } }],
      },
    ],
  },
  pages: { 'projects.list': projectsList },
  overlay: projectInspector,
};
