/**
 * 切换机制的核心契约（纯逻辑，可测试）：ShellConfig 类型 + validateConfig 纯函数。
 * kernel/ 永远不认识具体选择——切换是组合根（frontends/<框架>/entry 与 deploys/<目标>）的职责。
 *
 * 约定：轴成员的名字就是它的目录名，没有别名表要维护。
 *   frontend       → frontends/<形态>/<框架>/（如 web/react、app/react-native）
 *   backends.data  → backends/<data>/data.ts
 *   backends.auth  → backends/<auth>/auth.ts
 *   deploy.target  → deploys/<target>/
 *   apps[<app>]    → 交付装配清单：同一份地基，按入口精确声明装哪些项目的哪些分区
 * 项目不设登记轴：projects/<id>/ 下合规目录即项目（开发态由目录扫描自动发现，交付态只认 apps.mount）。
 * 加一个端/后端/部署目标 = 加一个文件夹 + 在 shell.config.ts 写它的名字。
 */
import { DEV_APP_ID } from './discovery.mjs';
const SECTIONS = ['business', 'manage'];
/**
 * 切换机制的有效性校验：config 里引用的每一个选项都必须真实存在。
 * exists 是注入的（真实场景传 fs.existsSync，测试传伪造函数）。
 * 返回错误清单；空数组 = 切换有效。
 */
export function validateConfig(config, exists) {
    const errors = [];
    const check = (path, label) => {
        if (!exists(path))
            errors.push(`${label} 不存在：${path}`);
    };
    check(`foundation/kernel/design/tokens/${config.design.tokens}/tokens.css`, '令牌');
    check(`foundation/kernel/design/themes/${config.design.theme}/theme.css`, '主题');
    for (const [component, name] of Object.entries(config.design.uiSpecs)) {
        if (component === 'primitives')
            check(`foundation/kernel/design/primitives/${name}/spec.ts`, '原语');
        else if (component === 'shell')
            check(`foundation/kernel/design/shell/${name}/spec.ts`, '外壳');
        else
            check(`foundation/kernel/design/components/${component}/${name}/spec.ts`, `组件长相 ${component}`);
    }
    check(`foundation/frontends/${config.frontend}/shell/layouts/${config.design.layout}/Layout.tsx`, '布局');
    check(`foundation/backends/${config.backends.data}/data.ts`, '数据后端');
    check(`foundation/backends/${config.backends.auth}/auth.ts`, '认证后端');
    check(`foundation/deploys/${config.deploy.target}`, '部署目标');
    // 开发服务形态：一体化只有一个入口端口；分离才允许/要求独立后端端口
    const dev = config.dev;
    const isPort = (port) => typeof port === 'number' && Number.isInteger(port) && port > 0 && port < 65536;
    if (!dev || (dev.topology !== 'integrated' && dev.topology !== 'separated')) {
        errors.push(`dev.topology 只能是 integrated 或 separated：${String(dev?.topology)}`);
    }
    else {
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
    // 交付装配轴：当前入口必须是 apps 的 key；每个入口至少挂一个真实存在的项目；
    // `dev` 保留给开发态（目录自动发现），不得写进交付表。
    const appIds = Object.keys(config.apps ?? {});
    if (appIds.length === 0)
        errors.push('入口轴 apps 至少要声明一个入口');
    // 开发剖面 dev 不是 apps 里的交付入口（按 projects/ 目录自动发现），运行时允许作为当前剖面；
    // 其余入口必须是 apps 的 key。
    if (!config.app || (config.app !== DEV_APP_ID && !appIds.includes(config.app))) {
        errors.push(`当前入口 app=${config.app} 必须是 apps 的 key（或开发剖面 ${DEV_APP_ID}）`);
    }
    if (appIds.includes(DEV_APP_ID))
        errors.push('入口 dev 是开发态保留标识（按 projects/ 自动发现），不得写进 apps');
    // 「地基随项目走」：工作区可能只拉了部分项目。配置的结构合法性（title/mount 非空/sections 合法）
    // 对所有入口都校验；但「挂载的项目必须存在」只对当前生效的交付剖面校验——
    // 开发态（app=dev）或切到别的剖面时，不该因为某个没拉下来的项目报错。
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
            // 只在当前生效的交付剖面里要求项目存在；其它剖面缺项目是「未拉入」，不是错误。
            // 「当前剖面自己也未拉全」由调用方（门禁/构建）判断——纯函数不具备工作区上下文。
            if (appId === activeDelivery) {
                check(`projects/${mount.project}/project.ts`, `入口 ${appId} 挂载的项目 ${mount.project}`);
            }
        }
    }
    return errors;
}
