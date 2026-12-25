// C05 应用宿主 · 统一 HTTP 运行时入口（唯一进程、同源页面 + /api；项目按目录发现、按剖面挂载）
// 零框架、零构建：Node 原生 http + A01 VNode + A08 字符串宿主 + A10 设计令牌 CSS + F04/D09 会话权限。
// 本文件只保留公开导出与 createAppHost 装配；HTTP/HTML 助手见 server-http.mjs，
// 宿主上下文与动作/页面处理见 server-host-context.mjs，路由分发见 server-host-router.mjs，
// 浏览器端脚本见 server-client-js.mjs，项目数据后端选择见 server-project-store.mjs。
import http from 'node:http';
import { send } from './server-http.mjs';
import { buildHostContext } from './server-host-context.mjs';
import { createHostRequestHandler } from './server-host-router.mjs';

export { HostError } from './server-http.mjs';
export { resolveProfile } from './server-host-context.mjs';
export { createProjectStore } from './server-project-store.mjs';

export async function createAppHost({
  rootDir, config, profileName = 'dev', dataDir, projectDataRoot,
  host = '0.0.0.0', port, onlyExisting = false, quiet = false,
  initialAdminPassword, requireInitialPasswordChange, now,
  projectsRoot,
} = {}) {
  const h = await buildHostContext({
    rootDir, config, profileName, dataDir, projectDataRoot, host, port,
    onlyExisting, quiet, initialAdminPassword, requireInitialPasswordChange, now,
    projectsRoot,
  });

  // /healthz 须返回 root（仓库根），供启动器只复用同仓统一开发服务（发布链路门禁按字面量校验本文件）。
  const healthz = (ctx) => {
    if (ctx.pathname === '/healthz') {
      send(ctx.res, 200, 'application/json; charset=utf-8', JSON.stringify({
        ok: true,
        profile: h.profile.profileName,
        projects: h.mounted.map((p) => p.id),
        root: rootDir,
      }));
      return true;
    }
    return false;
  };

  const server = http.createServer(createHostRequestHandler(h, { healthz }));

  function listen() {
    return new Promise((resolve, reject) => {
      const p = port ?? config.dev?.port ?? 5180;
      server.once('error', reject);
      server.listen(p, host, () => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : p;
        resolve({ port: actualPort, host });
      });
    });
  }

  function close() {
    return new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    server,
    listen,
    close,
    auth: h.auth,
    discovery: h.discovery,
    mounted: h.mounted,
    profile: h.profile,
    stores: h.stores,
    servers: h.servers,
    config: h.config,
    initialAdminPassword: h.auth.initialAdminPassword,
  };
}
