/** 静态导出宿主：`platform/tools/export-static.ts` 在构建期把每个路由与视图状态写成目录索引。 */
import type { HostRuntime } from '../index.ts';

export const staticExportHost: HostRuntime = {
  runtime: 'static-export',
  status: 'available',
  longRunning: false,
  documentHost: 'platform/app/host.ts',
};
