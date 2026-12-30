/**
 * 静态导出宿主：构建期把每个路由与视图状态写成目录索引，产物托管在任意静态主机。
 *
 * 实现就在本目录（`export.ts`），与 `hosts/<runtime>/` 的位一一对应。
 */
import type { HostRuntime } from '../index.ts';

export { exportStatic } from './export.ts';

export const staticExportHost: HostRuntime = {
  runtime: 'static-export',
  status: 'available',
  longRunning: false,
  documentHost: 'platform/app/host.ts',
};
