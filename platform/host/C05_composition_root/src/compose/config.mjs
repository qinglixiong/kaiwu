/**
 * 切换机制的核心契约（纯逻辑，可测试）：ShellConfig 类型 + validateConfig 纯函数。
 * kernel/ 永远不认识具体选择——切换是组合根（入口绑定与 deploys/<目标>）的职责。
 *
 * 约定：轴成员的名字就是它的目录名/口径键，没有别名表要维护。
 *   design.shell   → platform/design-system/A10_design_system/shells/<shell>
 *   design.theme   → platform/design-system/A10_design_system/themes/<theme>
 *   backends.data  → 数据后端适配器口径（file / sqlite）
 *   backends.auth  → 认证后端适配器口径（local / memory）
 *   deploy.target  → 部署目标（hotbox / full-server / static / edge）
 *   apps[<app>]    → 交付装配清单：同一份地基，按入口精确声明装哪些项目的哪些分区
 * 项目不设登记轴：projects/<id>/ 下合规目录即项目（开发态由目录扫描自动发现，交付态只认 apps.mount）。
 * 加一个后端/部署目标 = 在对应选择器登记口径，并在 shell.config.mjs 写它的名字。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEV_APP_ID } from './discovery.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../../..');
const A10_DIR = path.join(repoRoot, 'platform/design-system/A10_design_system');

const SECTIONS = ['business', 'manage'];

/* 后端适配器口径（与宿主选择器保持一致：app/server-project-store.mjs、app/server-auth-selector.mjs） */
const DATA_BACKENDS = new Set(['file', 'sqlite']);
const AUTH_BACKENDS = new Set(['local', 'memory', 'kv']);
/* 部署目标口径（部署期 overlay；contracts/B07 server.md 登记） */
const DEPLOY_TARGETS = new Set(['hotbox', 'full-server', 'static', 'edge']);

function validateDesign(config, exists, errors) {
    const design = config.design ?? {};
    if (design.shell) {
        if (!exists(path.join(A10_DIR, 'shells', design.shell, 'passport.json')))
            errors.push(`外壳套不存在：platform/design-system/A10_design_system/shells/${design.shell}`);
    }
    if (design.theme) {
        if (!exists(path.join(A10_DIR, 'themes', design.theme, 'theme.json')))
            errors.push(`主题不存在：platform/design-system/A10_design_system/themes/${design.theme}`);
    }
}

function validateBackends(config, errors) {
    const backends = config.backends ?? {};
    if (backends.data && !DATA_BACKENDS.has(backends.data))
        errors.push(`数据后端不支持：${String(backends.data)}（可选：${[...DATA_BACKENDS].join(' / ')}）`);
    if (backends.auth && !AUTH_BACKENDS.has(backends.auth))
        errors.push(`认证后端不支持：${String(backends.auth)}（可选：${[...AUTH_BACKENDS].join(' / ')}）`);
}

function validateCors(config, errors) {
    const cors = config.cors ?? {};
    if (cors.allowedOrigins === undefined) return;
    if (!Array.isArray(cors.allowedOrigins)) {
        errors.push('cors.allowedOrigins 必须是 Origin 字符串数组');
        return;
    }
    for (const origin of cors.allowedOrigins) {
        if (typeof origin !== 'string' || !origin.trim() || !/^[a-z][a-z0-9+.-]*:\/\//i.test(origin)) {
            errors.push(`cors.allowedOrigins 含非法 Origin：${String(origin)}（须为 scheme://host[:port]）`);
        }
    }
}

function validateDeploy(config, errors) {
    const target = config.deploy?.target;
    if (target && !DEPLOY_TARGETS.has(target))
        errors.push(`部署目标不支持：${String(target)}（可选：${[...DEPLOY_TARGETS].join(' / ')}）`);
}

function validateDevShape(config, errors) {
    const dev = config.dev;
    const isPort = (port) => typeof port === 'number' && Number.isInteger(port) && port > 0 && port < 65536;
    if (!dev || (dev.topology !== 'integrated' && dev.topology !== 'separated')) {
        errors.push(`dev.topology 只能是 integrated 或 separated：${String(dev?.topology)}`);
        return;
    }
    if (!isPort(dev.port))
        errors.push(`dev.port 非法：${String(dev.port)}`);
    if (dev.topology === 'integrated' && dev.backend) {
        errors.push('一体化形态不得声明 dev.backend（页面与后端同进程同入口）');
    }
    if (dev.topology === 'separated') {
        if (!isPort(dev.backend?.port))
            errors.push('前后端分离形态必须声明合法的 dev.backend.port');
        else if (dev.backend?.port === dev.port)
            errors.push('dev.backend.port 不能与 dev.port 相同');
    }
}

function validateApps(config, exists, errors) {
    const appIds = Object.keys(config.apps ?? {});
    if (appIds.length === 0)
        errors.push('入口轴 apps 至少要声明一个入口');
    if (!config.app || (config.app !== DEV_APP_ID && !appIds.includes(config.app))) {
        errors.push(`当前入口 app=${config.app} 必须是 apps 的 key（或开发剖面 ${DEV_APP_ID}）`);
    }
    if (appIds.includes(DEV_APP_ID))
        errors.push('入口 dev 是开发态保留标识（按 projects/ 自动发现），不得写进 apps');
    const activeDelivery = config.app !== DEV_APP_ID && appIds.includes(config.app) ? config.app : null;
    for (const [appId, entry] of Object.entries(config.apps ?? {})) {
        if (appId === 'dev')
            continue;
        if (!entry.title)
            errors.push(`入口 ${appId} 缺少 title`);
        if (!Array.isArray(entry.mount) || entry.mount.length === 0) {
            errors.push(`入口 ${appId} 至少要挂一个项目`);
            continue;
        }
        if (entry.shell?.defaultRoute && !entry.shell.defaultRoute.startsWith('/')) {
            errors.push(`入口 ${appId} 的 defaultRoute 必须以 / 开头`);
        }
        for (const mount of entry.mount) {
            for (const section of mount.sections ?? []) {
                if (!SECTIONS.includes(section))
                    errors.push(`入口 ${appId} 挂载的导航分区非法：${section}（只允许 ${SECTIONS.join(' / ')}）`);
            }
            if (appId === activeDelivery) {
                if (!exists(`projects/${mount.project}/project.json`))
                    errors.push(`入口 ${appId} 挂载的项目 ${mount.project} 不存在：projects/${mount.project}/project.json`);
            }
        }
    }
}

/**
 * 切换机制的有效性校验：config 里引用的每一个选项都必须真实存在/属于已登记口径。
 * exists 是注入的（真实场景传 fs.existsSync，测试传伪造函数）。
 * 返回错误清单；空数组 = 切换有效。
 */
export function validateConfig(config, exists) {
    const errors = [];
    validateDesign(config, exists, errors);
    validateBackends(config, errors);
    validateCors(config, errors);
    validateDeploy(config, errors);
    validateDevShape(config, errors);
    validateApps(config, exists, errors);
    return errors;
}
