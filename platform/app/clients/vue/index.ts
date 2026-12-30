/**
 * Vue 控制台客户端入口：平台自身 Vue 形态时挂载到 `#kaiwu-root`。
 * 与 React 客户端注入控制台 React JSX 页面不同，这里用 Vue 页面登记 + `/api/page` 片段回退，
 * 未以 Vue 编写的模块视图不会硬塞进 Vue 渲染器。
 */
import { mountVueApp, mountVueShellClient } from './app.ts';
import { VUE_CONSOLE_PAGES } from './pages.ts';

export { mountVueApp, mountVueShellClient } from './app.ts';

export function mountVueConsoleClient(): void {
  mountVueApp({ pages: VUE_CONSOLE_PAGES, overlays: {}, htmlFallback: true });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  mountVueConsoleClient();
}
