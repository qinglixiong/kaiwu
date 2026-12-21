/**
 * 开发态契约（组合根机制）：
 * 1) 项目形态与开发编排方案（纯逻辑，dev.mjs 与 vite 配置只读这里的结果）；
 * 2) 呈现形态自己的 dev.config.ts 形状（前端怎么起、端口怎么扫描）。
 *
 * 一个产品只有一个对外入口：
 * - integrated（一体化）：页面与后端 API/认证同进程同源，开发态直接跑源码、无需构建，只有一个端口；
 * - separated（前后端分离）：前端与后端是独立进程，用户只访问前端入口，/api 由前端转发到后端。
 */
const validPort = (port) => typeof port === 'number' && Number.isInteger(port) && port > 0 && port < 65536;
/** dev.mjs / Vite 配置共用：把配置解析为确定的开发方案（不读环境、不做 IO）。 */
export function resolveDevPlan(dev) {
    if (!validPort(dev.port))
        throw new Error(`dev.port 非法：${String(dev.port)}`);
    if (dev.topology === 'integrated') {
        if (dev.backend)
            throw new Error('一体化形态不得声明 dev.backend（页面与后端同进程同入口）');
        return { topology: 'integrated', entryPort: dev.port, backendPort: null, proxyTarget: null };
    }
    if (dev.topology === 'separated') {
        const backendPort = dev.backend?.port;
        if (!validPort(backendPort) || backendPort === undefined)
            throw new Error('前后端分离形态必须声明合法的 dev.backend.port');
        if (backendPort === dev.port)
            throw new Error('dev.backend.port 不能与 dev.port 相同');
        return {
            topology: 'separated',
            entryPort: dev.port,
            backendPort,
            proxyTarget: `http://localhost:${backendPort}`,
        };
    }
    throw new Error(`未知的项目形态：${String(dev.topology)}`);
}
