/**
 * Node HTTP 宿主：把文档装配接到 `node:http`，长驻监听本机回环地址。
 *
 * 实现就在本目录（`server.ts`），与 `hosts/<runtime>/` 的位一一对应：
 * 加一家宿主＝新增同级目录并实现同形状的 `serve()`，装配点、页面契约与模板不改。
 */
import type { HostRuntime } from '../index.ts';

export { createAppServer, runAppCli, type AppServerHandle } from './server.ts';

export const nodeHttpHost: HostRuntime = {
  runtime: 'node-http',
  status: 'available',
  longRunning: true,
  documentHost: 'platform/app/host.ts',
};
