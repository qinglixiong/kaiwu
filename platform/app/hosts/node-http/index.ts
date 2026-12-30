/** Node HTTP 宿主：`server.ts` 的 `createAppServer` / `runAppCli` 把文档装配接到 `node:http`。 */
import type { HostRuntime } from '../index.ts';

export const nodeHttpHost: HostRuntime = {
  runtime: 'node-http',
  status: 'available',
  longRunning: true,
  documentHost: 'platform/app/host.ts',
};
