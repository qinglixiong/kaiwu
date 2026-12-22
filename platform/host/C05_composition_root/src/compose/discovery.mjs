/**
 * 结构发现契约（003 发现与装配分离，纯逻辑可测试）：
 * - 目录即清单：`projects/<id>/` 下合规的项目目录就是项目，不建登记表；
 * - 不合规目录安静跳过（不加载、不炸）；
 * - 按 project.ts 的 order 排序，默认进第一个；
 * - 开发态全量发现，交付态只按 shell.config.ts 的 apps.mount 精确装配。
 */
/** 开发态剖面保留标识：不写进 shell.config.ts 的 apps（交付表只放交付入口）。 */
export const DEV_APP_ID = 'dev';
function validateManifest(dirName, manifest) {
    if (!manifest || typeof manifest !== 'object')
        return '缺 project.ts 或未导出 project/manifest';
    if (typeof manifest.id !== 'string' || !manifest.id)
        return '缺少 id';
    if (manifest.id !== dirName)
        return `id=${manifest.id} 必须等于目录名`;
    if (typeof manifest.title !== 'string' || !manifest.title.trim())
        return '缺少 title';
    if (typeof manifest.defaultRoute !== 'string' || !manifest.defaultRoute.startsWith('/')) {
        return 'defaultRoute 必须以 / 开头';
    }
    return manifest;
}
/** 发现结果判定 + 排序：只保留合规项目，其余进 skipped 且不抛错。 */
export function resolveDiscoveredProjects(entries) {
    const projects = [];
    const skipped = [];
    for (const entry of entries) {
        if (entry.reason) {
            skipped.push({ dirName: entry.dirName, reason: entry.reason });
            continue;
        }
        if (entry.hasModules === false) {
            skipped.push({ dirName: entry.dirName, reason: '没有可加载的模块' });
            continue;
        }
        const checked = validateManifest(entry.dirName, entry.manifest);
        if (typeof checked === 'string') {
            skipped.push({ dirName: entry.dirName, reason: checked });
            continue;
        }
        projects.push(checked);
    }
    projects.sort((a, b) => {
        const orderDiff = (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER);
        return orderDiff || a.id.localeCompare(b.id);
    });
    return { projects, skipped };
}
/**
 * 开发态入口：合规项目全量挂载，默认第一个（order 最小）；外壳沿用默认交付入口的 shell。
 * 交付入口另由 shell.config.ts 的 apps 显式声明，两者不共用登记表。
 */
export function devAppEntry(projects, shell) {
    return {
        title: '开发态',
        mount: projects.map((project) => ({ project: project.id })),
        shell,
    };
}
