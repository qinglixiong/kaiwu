/** Studio 模块入口（第三层）：在统一应用内完成需求 → 规划 → 显式批准 → 按方案创建独立项目。 */
import type { KaiwuModule, ModuleRoutePage } from '../../app/types.ts';
import { loadStudioStart } from './loader.ts';
import { studioPageView, type StudioData } from './page.ts';

const studioStart: ModuleRoutePage<StudioData> = { ...studioPageView, title: '创建应用', load: loadStudioStart };

export const studioModule: KaiwuModule = {
  registration: {
    id: 'studio',
    titleKey: 'nav.studio',
    slots: ['primary-nav', 'main'],
    routes: [{ id: 'studio.start', path: '/studio', titleKey: 'page.studio', iconId: 'plus', tab: 'single' }],
    navigation: [
      {
        id: 'workspace',
        labelKey: '工作',
        role: 'primary',
        order: 10,
        items: [{ id: 'nav.studio', kind: 'page', labelKey: '创建应用', iconId: 'plus', order: 20, target: { routeId: 'studio.start' } }],
      },
    ],
  },
  pages: { 'studio.start': studioStart },
};
