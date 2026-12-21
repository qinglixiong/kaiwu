/**
 * 端口与后端进程契约（地基唯一知识）：
 * 端口不再是“浏览器面 / API 面”两套教义，而是：
 * - DEV_ENTRY_PORT：默认对外开发入口端口（一体化=应用端口；分离=前端端口）；
 * - FULL_SERVER_PORT：full-server 独立运行 / 前后端分离时后端进程的默认端口；
 * - 分类纯函数描述独立后端进程的健康复用/清场/拒绝规则（真实探测在 tools/api-face.mjs）。
 */
/** 默认对外开发入口端口（一体化=应用服务端口；分离=前端开发端口）。 */
export const DEV_ENTRY_PORT = 5173;
/** full-server 独立运行 / 分离形态后端进程的默认端口（可用 PORT 覆盖）。 */
export const FULL_SERVER_PORT = 18090;
export const devEntryUrl = (port = DEV_ENTRY_PORT) => `http://localhost:${port}`;
export const backendUrl = (port = FULL_SERVER_PORT) => `http://localhost:${port}`;
/**
 * 独立后端进程启动分类（纯函数）：
 * - 健康 → 复用（已有常驻不被误关）；
 * - 端口上有外来进程 → 拒绝（不擅自杀）；
 * - 只有本仓库遗留/僵死进程 → 清场重启；
 * - 端口空闲 → 启动。
 */
export function classifyBackendListener(input) {
    if (input.healthy)
        return { action: 'reuse', stalePids: [], foreignPids: [] };
    const foreignPids = input.listeners.filter((item) => !item.ours).map((item) => item.pid);
    if (foreignPids.length)
        return { action: 'reject', stalePids: [], foreignPids };
    const stale = new Set();
    for (const item of input.listeners)
        stale.add(item.pid);
    if (input.pidFilePid)
        stale.add(input.pidFilePid);
    return stale.size
        ? { action: 'restart', stalePids: [...stale], foreignPids: [] }
        : { action: 'start', stalePids: [], foreignPids: [] };
}
