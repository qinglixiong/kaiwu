/**
 * 模块契约（纯逻辑，零 React）：交付项目 › 导航分区 › 模块 › 页面。
 * 导航分区不靠声明字段，由目录表达：projects/<项目>/modules/{business,manage}/<模块>/module.ts。
 * 导航分区可以缺：只有业务分区的项目不补空的管理分区；各分区共用的代码住 projects/<项目>/shared/。
 * 依赖方向单向：分区 → shared → 地基；shared 不引用任何分区，两个分区之间也不互相引用。
 * 模块只通过 module.ts 暴露；manifest.id 必须等于目录名。
 */
/** 导航分区的唯一事实：顺序即界面顺序（业务在前，管理沉底）。 */
const SECTIONS = [
    { id: 'business', title: '业务', layer: '业务分区' },
    { id: 'manage', title: '后台管理', layer: '管理分区' },
];
/**
 * 全局导航：项目（多项目时）› 导航分区（业务在前、管理沉底）› 模块 › 页面。
 * **只生成真正有模块的分区**：只有一个分区的项目只有一栏，且不给分区标题（直接列页面）；
 * 两个分区齐全时才出现「业务 / 管理」两栏。永远不补空栏。
 * 单项目时项目这一层不占行：项目名就是应用名。
 * 「模块成组」是结构判定，不是视觉判定：
 *   单页且页面无 children → 模块与页面合并成一行（历史约定，模块本身无需成组）；
 *   多页，或单页但页面带 children → 模块必定是分组，页面是它的子项；
 *   页面再带 children → 页面也是分组，叶子落到第三级；第四级才用 rail。
 */
export function buildAppNav(placements) {
    const projects = [...new Map(placements.map((item) => [item.project.id, item.project])).values()]
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
    const nested = projects.length > 1;
    const modulesOf = (section, projectId) => placements
        .filter((item) => item.section === section && (projectId === undefined || item.project.id === projectId))
        .sort((a, b) => a.module.order - b.module.order || a.module.id.localeCompare(b.module.id));
    const sectionNodes = (section) => {
        if (!nested)
            return modulesOf(section).flatMap((item) => moduleNodes(item.module, ''));
        return projects
            .map((project) => ({
            id: project.id,
            title: project.title,
            icon: project.icon,
            children: modulesOf(section, project.id).flatMap((item) => moduleNodes(item.module, `${project.id}:`)),
        }))
            .filter((node) => node.children.length > 0);
    };
    const sections = SECTIONS
        .map((section) => ({ ...section, nodes: sectionNodes(section.id) }))
        .filter((section) => section.nodes.length > 0);
    // 只有一个分区：不显示分区标题；两个分区齐全才需要「业务 / 后台管理」两行。分区不是功能分组，是产品的两面（前台业务 / 后台管理），入口轴按分区组装形态。
    const labelled = sections.length > 1;
    return sections.map((section) => ({
        id: section.id,
        title: labelled ? section.title : undefined,
        layer: section.layer,
        nodes: section.nodes,
    }));
}
function moduleNodes(module, prefix) {
    const visible = module.pages
        .filter((page) => !page.hidden)
        .sort((a, b) => (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id));
    if (visible.length === 0)
        return [];
    // 页面 → 导航节点：page.children 存在则页面自成分组（不路由），否则是叶子。
    const pageNode = (page, id) => ({
        id,
        title: page.title,
        icon: page.icon,
        ...(page.navDefaultOpen === undefined ? {} : { navDefaultOpen: page.navDefaultOpen }),
        ...(page.match ? { match: page.match } : {}),
        ...(page.children?.length
            ? { landingPath: page.path, children: page.children }
            : { path: page.path, children: [] }),
    });
    // 唯一可拍平的情况：单页且页面没有子项。此时模块与页面本来就同义，合并成一行。
    // 单页但页面带子项时必须保留「模块 › 页面 › 子项」——模块成组要由结构表达，
    // 不能靠抬升 children 冒充；否则 L2 全是模块、L3 时而页面时而条目，层级必乱。
    if (visible.length === 1 && !visible[0].children?.length) {
        const page = visible[0];
        return [{
                id: `${prefix}${module.id}`,
                title: module.title,
                icon: module.icon ?? page.icon,
                ...(module.navDefaultOpen === undefined ? {} : { navDefaultOpen: module.navDefaultOpen }),
                ...(page.match ? { match: page.match } : {}),
                path: page.path,
                children: [],
            }];
    }
    return [{
            id: `${prefix}${module.id}`,
            title: module.title,
            icon: module.icon,
            ...(module.navDefaultOpen === undefined ? {} : { navDefaultOpen: module.navDefaultOpen }),
            children: visible.map((page) => pageNode(page, `${prefix}${module.id}:${page.id}`)),
        }];
}
/**
 * 结构校验：id/order/pages 合法，且导航结构与模块声明对齐。
 * 重点守住「模块成组是结构属性」：需要成组时 pages 必须是模块节点的子项，
 * 不允许把 page.children 抬升到模块节点冒充分组。
 */
export function validateModules(modules) {
    const errors = [];
    for (const module of modules) {
        if (!module.id)
            errors.push('模块缺少 id');
        if (!module.title)
            errors.push(`${module.id} 缺少 title`);
        if (!Number.isFinite(module.order))
            errors.push(`${module.id} 的 order 非法`);
        const paths = new Set();
        for (const page of module.pages) {
            if (!page.path.startsWith('/'))
                errors.push(`${module.id}/${page.id} path 必须以 / 开头`);
            if (paths.has(page.path) && page.match !== 'prefix')
                errors.push(`${module.id} 页面 path 重复：${page.path}`);
            paths.add(page.path);
        }
        const visible = module.pages.filter((page) => !page.hidden);
        if (visible.length === 0)
            continue;
        const root = moduleNodes(module, '')[0];
        const needsGroup = visible.length > 1 || visible.some((page) => page.children?.length);
        if (!needsGroup) {
            const page = visible[0];
            if (root.path !== page.path || root.children.length > 0) {
                errors.push(`${module.id}：单页无子项时模块与页面应合并为一行`);
            }
            continue;
        }
        if (root.path || root.children.length !== visible.length) {
            errors.push(`${module.id}：模块需要成组，但 pages 没有成为模块节点的子项`);
        }
        for (const page of visible) {
            const pageNode = root.children.find((node) => node.id === `${module.id}:${page.id}`);
            if (!pageNode) {
                errors.push(`${module.id}/${page.id}：页面没有成为模块子项`);
                continue;
            }
            if (page.children?.length) {
                if (pageNode.path || pageNode.children.length !== page.children.length) {
                    errors.push(`${module.id}/${page.id}：页面带 children 时必须是分组，不能拍平到模块节点`);
                }
                for (const node of page.children) {
                    if (node.children.length > 0) {
                        errors.push(`${module.id}/${page.id}/${node.id}：页面 children 只能一层，再深用 rail`);
                    }
                    if (!node.path && !node.tool && !node.action) {
                        errors.push(`${module.id}/${page.id}/${node.id}：页面子项叶子必须有 path / tool / action`);
                    }
                    if (node.tab && !node.path) {
                        errors.push(`${module.id}/${page.id}/${node.id}：只有带 path 的子项才能声明独立标签 tab`);
                    }
                }
            }
            else if (!pageNode.path || pageNode.children.length > 0) {
                errors.push(`${module.id}/${page.id}：无 children 的页面必须是叶子`);
            }
        }
    }
    return errors;
}
/**
 * 落位校验：导航分区由目录决定（只有 business / manage 两个，可以缺）。模块 id 在项目内唯一。
 */
export function validatePlacements(placements) {
    const errors = [];
    const seen = new Set();
    const projects = new Set();
    for (const { project, section, module } of placements) {
        if (!project.id)
            errors.push('项目缺少 id');
        if (!project.title)
            errors.push(`项目 ${project.id} 缺少 title`);
        if (project.order !== undefined && !Number.isFinite(project.order))
            errors.push(`项目 ${project.id} 的 order 非法`);
        projects.add(project.id);
        if (!['business', 'manage'].includes(section))
            errors.push(`${project.id}/${module.id} 的导航分区非法：${section}`);
        const key = `${project.id}/${module.id}`;
        if (seen.has(key))
            errors.push(`同一项目内模块 id 重复：${key}`);
        seen.add(key);
    }
    return errors;
}
/** 精确匹配优先；其次最长前缀（match: 'prefix'）。页面 children 里的叶子也算本页。 */
export function findModulePage(modules, path) {
    const candidates = [];
    const add = (module, page, length) => {
        candidates.push({ module, page, length });
    };
    for (const module of modules) {
        for (const page of module.pages) {
            if (page.match !== 'prefix' && page.path === path)
                return { module, page };
            // 页面自带子树：叶子有独立 path，归属仍然是这页
            const walk = (nodes) => {
                for (const node of nodes) {
                    if (node.path === path)
                        add(module, page, node.path.length);
                    walk(node.children);
                }
            };
            walk(page.children ?? []);
        }
    }
    for (const module of modules) {
        for (const page of module.pages) {
            if (page.match === 'prefix' && (path === page.path || path.startsWith(`${page.path}/`))) {
                add(module, page, page.path.length);
            }
        }
    }
    candidates.sort((a, b) => b.length - a.length);
    return candidates[0] ?? null;
}
/** 模块自带的 resolveTab 优先，其次页面 / 子项 tab。 */
function childLeafOf(page, path) {
    return page.children?.find((node) => node.path === path || node.canonical === path);
}
export function resolveModuleTab(modules, path) {
    for (const module of modules) {
        const tab = module.resolveTab?.(path);
        if (tab)
            return tab;
    }
    const match = findModulePage(modules, path);
    if (!match)
        return null;
    const { page, module } = match;
    const leaf = childLeafOf(page, path);
    const rail = page.rail ?? module.nav;
    const declared = page.tab;
    const leafDeclared = leaf?.tab;
    const baseMode = declared?.mode ?? (declared?.id || (page.children?.length ?? 0) > 0 ? 'switch' : 'document');
    const mode = leafDeclared?.mode ?? baseMode;
    const icon = leafDeclared?.icon ?? declared?.icon ?? leaf?.icon ?? page.icon;
    const title = leafDeclared?.title ?? declared?.title ?? leaf?.title ?? page.title;
    if (mode === 'switch') {
        // 同一 id 的页面 / 子项共用一个标签；子项可单独指定 title/icon 覆盖跟随值。
        return { id: leafDeclared?.id ?? declared?.id ?? page.path, title, path, icon, rail, mode };
    }
    // 独立型：叶子显式独立时按实际路径开标签，不继承父页面切换型 id（避免被并回父标签）。
    const id = leafDeclared ? (leafDeclared.id ?? path) : (declared?.id ?? path);
    return { id, title, path, icon, rail, mode };
}
