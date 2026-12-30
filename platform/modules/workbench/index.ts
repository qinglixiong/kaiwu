/** 工作台模块（第三层）：进入统一应用后的首页，只展示真实工作区与项目数据。 */
import type { KaiwuModule } from '../../app/types.ts';
import { workbenchHome } from './page.ts';

export const workbenchModule: KaiwuModule = {
  registration: {
    id: 'workbench',
    titleKey: 'nav.workbench',
    slots: ['primary-nav', 'main'],
    routes: [{ id: 'workbench.home', path: '/', titleKey: 'page.workbench', iconId: 'home', tab: 'single' }],
    navigation: [
      {
        id: 'workspace',
        labelKey: '工作',
        role: 'primary',
        order: 10,
        items: [{ id: 'nav.workbench', kind: 'page', labelKey: '工作台', iconId: 'home', order: 10, target: { routeId: 'workbench.home' } }],
      },
    ],
  },
  pages: { 'workbench.home': workbenchHome },
};
