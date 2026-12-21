import { permissionGranted } from './permission.mjs';
export function isGroup(node) {
    return node.children.length > 0;
}
/** 收起成图标栏时把分组拍平，只留真正能进入的叶子 */
export function flattenLeaves(nodes) {
    return nodes.flatMap((node) => (isGroup(node) ? flattenLeaves(node.children) : [node]));
}
/** 收起成图标栏：一级项各一个图标；分组取它第一个可进入的叶子当落点（一级项 = 模块） */
export function iconLeaves(nodes) {
    return nodes.flatMap((node) => {
        if (!isGroup(node))
            return node.status === 'planned' ? [] : [node];
        const entry = flattenLeaves(node.children).find((leaf) => leaf.path && leaf.status !== 'planned');
        return entry ? [{ ...node, path: entry.path }] : [];
    });
}
/** 分区沉底：业务分区在前，管理分区在后 */
export function splitSections(sections) {
    return {
        business: sections.filter((section) => section.layer !== '管理分区'),
        platform: sections.filter((section) => section.layer === '管理分区'),
    };
}
/** 从分区树里找当前激活项，返回从分区根到该叶子的节点链 */
export function findActivePath(sections, isActive) {
    const walk = (nodes, path) => {
        for (const node of nodes) {
            const next = [...path, node];
            if (isActive(node))
                return next;
            const child = walk(node.children, next);
            if (child)
                return child;
        }
        return null;
    };
    for (const section of sections) {
        const path = walk(section.nodes, []);
        if (path)
            return path;
    }
    return null;
}
/** 分区落点之后的叶子判定：完全相等，或当前路径落在它下面（/assets/components 认 /assets/components/table） */
/** 激活/归属判断用路径：canonical 优先，其次 path，最后分组落地页 landingPath */
export function activationPath(node) {
    return node.canonical ?? node.path ?? node.landingPath;
}
export function isNodeActive(node, path) {
    const target = activationPath(node);
    if (!target)
        return false;
    if (node.match === 'exact')
        return target === path;
    return target === path || path.startsWith(`${target}/`);
}
/** 当前路径最匹配的那条叶子链：相等优先，其次最长前缀；只取最长，避免上层把子层抢走 */
export function activeNavPath(sections, path) {
    let best = null;
    let bestLength = -1;
    const walk = (nodes, trail) => {
        for (const node of nodes) {
            const next = [...trail, node];
            const target = activationPath(node);
            if (isNodeActive(node, path) && target && target.length > bestLength) {
                best = next;
                bestLength = target.length;
            }
            walk(node.children, next);
        }
    };
    for (const section of sections)
        walk(section.nodes, []);
    return best;
}
/** 当前激活项所在分区的第一张可进入页面（面包屑"分区"一级的落点） */
export function sectionEntry(section) {
    return flattenLeaves(section.nodes).find((node) => node.path && node.status !== 'planned');
}
/** 分组是否展开：用户显式状态优先，否则用声明里的默认值 */
export function isOpen(node, openMap) {
    return openMap[node.id] ?? node.navDefaultOpen ?? false;
}
/* ============ v2 标准：三条判定 + 优先级（纯逻辑，供渲染层与测试共用） ============ */
/** 形态判定：显式声明优先；否则有子项即分组，无子项即叶子 */
export function kindOf(node) {
    return node.kind ?? (node.children.length > 0 ? 'group' : 'leaf');
}
/** 行为判定：显式声明优先；否则按 path / href / tool / action 顺序回落 */
export function behaviorOf(node) {
    if (node.behavior)
        return node.behavior;
    if (node.path)
        return 'page';
    if (node.href)
        return 'external';
    if (node.tool)
        return 'tool';
    if (node.action)
        return 'action';
    return 'page';
}
export function blockedOf(node) {
    if (node.attrs?.state === 'disabled')
        return 'disabled';
    if (node.attrs?.state === 'planned' || node.status === 'planned')
        return 'planned';
    return null;
}
/** 可达子项：剔除禁用 / 未开放后，真正能进入的子节点数 */
export function reachableChildren(node) {
    return node.children.filter((child) => {
        if (blockedOf(child))
            return false;
        return isReachable(child);
    }).length;
}
/** 判定 A：是否可折叠 = 形态为分组 且 可达子项 ≥ 2 */
export function canCollapse(node) {
    return kindOf(node) === 'group' && reachableChildren(node) >= 2;
}
/**
 * 分组最终开合状态机。唯一不变式：用户的显式点击永远生效。
 *
 * 优先级（高 → 低）：
 *   1. openMap[id]     用户手动开合（持久化）——点了收起就必须收起，任何默认值都不得覆盖；
 *   2. activeIds       当前激活链——没有手动意见时，默认展开以显示"我在哪"；
 *   3. navDefaultOpen  结构声明默认值；
 *   4. false           兜底收起。
 *
 * 关于 URL：URL 决定 activePath，activePath 经 activeNavPath 算出 activeIds，
 * URL 不引入独立的第四来源。深链接进入收起分组内的页面时，若用户曾手动收起该分组，
 * 仍尊重手动状态——"点击生效"这条铁律优先于"必须看到当前项"。
 */
export function resolvedOpen(node, activeIds, openMap) {
    // 1. 用户显式操作最高：点击立即生效，且持久化
    if (openMap[node.id] !== undefined)
        return openMap[node.id];
    // 2. 激活链：默认展开显示当前位置
    if (activeIds.has(node.id))
        return true;
    // 3. 结构默认 → 4. 兜底收起
    return node.navDefaultOpen ?? false;
}
/** 属性归一：缺省 state = normal、缺省 source = declared */
export function attrsOf(node) {
    return { state: 'normal', source: 'declared', ...node.attrs };
}
/**
 * 从全局导航里提取项目列表。
 * 多项目形态下，每个面的第一层是"项目分组"（其子节点 id 形如 项目:模块）；
 * 单项目形态下第一层就是模块，没有项目分组 → 返回空，切换器不出现。
 */
export function projectOptions(sections) {
    const first = sections.find((section) => section.nodes.length > 0);
    if (!first)
        return [];
    const looksLikeProjects = first.nodes.some((node) => node.children.some((child) => child.id.startsWith(`${node.id}:`)));
    if (!looksLikeProjects)
        return [];
    const seen = new Map();
    for (const section of sections) {
        for (const node of section.nodes) {
            if (!seen.has(node.id)) {
                seen.set(node.id, { id: node.id, title: node.title, icon: node.icon });
            }
        }
    }
    return [...seen.values()];
}
/**
 * 把全局导航投影成"某个项目"的树，供左栏渲染。
 * - 多项目：把该项目分组的 children 提升为面的 nodes，分区结构不变；
 * - 单项目：原样返回；
 * - 找不到该项目：返回空树，调用方据此提示/回退。
 */
export function navForProject(sections, projectId) {
    if (!projectId)
        return sections;
    const isMulti = projectOptions(sections).length > 0;
    if (!isMulti)
        return sections;
    return sections.map((section) => {
        const group = section.nodes.find((node) => node.id === projectId);
        return {
            ...section,
            nodes: group ? group.children : [],
        };
    });
}
/**
 * 路径归属哪个项目：看哪个项目的投影树里含这条路径（精确或前缀）。
 * 用于给标签打归属、点标签时反向切项目，避免项目身份与标签内容错乱。
 * 单项目或匹配不到 → undefined（全局，不强制归属）。
 */
export function projectOfPath(sections, path) {
    const options = projectOptions(sections);
    if (options.length === 0)
        return undefined;
    for (const option of options) {
        const tree = navForProject(sections, option.id);
        const hit = tree.some((section) => {
            const walk = (nodes) => nodes.some((node) => {
                const target = activationPath(node);
                return (target === path || (target && target !== '/' && path.startsWith(`${target}/`))) || walk(node.children);
            });
            return walk(section.nodes);
        });
        if (hit)
            return option.id;
    }
    return undefined;
}
/** 叶子是否合法：路径 / 工具 / 动作三选一；分组不参与 */
export function isReachable(node) {
    if (isGroup(node))
        return true;
    return Boolean(node.path || node.tool || node.action);
}
/** 面包屑：分区 › 分组 › 当前叶子；只取左栏真实可见的层级 */
export function breadcrumbs(sections, activePath) {
    for (const section of sections) {
        const path = activeNavPath([section], activePath);
        if (!path)
            continue;
        const items = [];
        if (section.title) {
            items.push({ label: section.title, path: sectionEntry(section)?.path });
        }
        path.forEach((node, index) => {
            items.push({
                label: node.title,
                path: node.path,
                current: index === path.length - 1,
            });
        });
        return items;
    }
    return [];
}
/**
 * 校验真正渲染的导航：多项目时项目节点是切换器（左栏只显示当前项目的树），
 * 不占侧栏层级，必须先投影再套三级上限；单项目原样校验。
 */
export function validateVisibleNav(sections) {
    const projects = projectOptions(sections);
    if (projects.length === 0)
        return validateNav(sections);
    return [...new Set(projects.flatMap((project) => validateNav(navForProject(sections, project.id))))];
}
/** 校验整棵树：返回人可读的错误清单，空数组 = 合法 */
export function validateNav(sections) {
    const errors = [];
    const walk = (nodes, sectionId, depth) => {
        for (const node of nodes) {
            if (!node.path && !node.tool && !node.action && node.children.length === 0) {
                errors.push(`${sectionId}/${node.id}：叶子必须有 path / tool / action 之一`);
            }
            if (depth >= 2 && node.children.length > 0) {
                errors.push(`${sectionId}/${node.id}：最多三级可见层级，分组下不能再套分组`);
            }
            if (node.tab && node.children.length > 0) {
                errors.push(`${sectionId}/${node.id}：标签 tab 只能声明在叶子上，分组请写在 page.ts`);
            }
            else if (node.tab && !node.path) {
                errors.push(`${sectionId}/${node.id}：只有带 path 的叶子才能声明独立标签 tab`);
            }
            walk(node.children, sectionId, depth + 1);
        }
    };
    for (const section of sections)
        walk(section.nodes, section.id, 0);
    return errors;
}
/* ============ 导航与权限同源：visibleWhen 即权限码（纯逻辑） ============ */
/**
 * 按已授予权限点裁剪导航：节点 attrs.visibleWhen 视为权限码（缺省可见）；
 * 分组被裁空则整组隐藏；不满足权限的叶子消失，而不是显示后点不动。
 * 只读输入，返回新树。
 */
export function filterNavByAccess(sections, granted) {
    const allow = (code) => {
        if (!code)
            return true;
        return permissionGranted(granted, code);
    };
    const walk = (nodes) => {
        const out = [];
        for (const node of nodes) {
            if (!allow(node.attrs?.visibleWhen))
                continue;
            if (node.children.length > 0) {
                const children = walk(node.children);
                if (children.length === 0)
                    continue;
                out.push({ ...node, children });
            }
            else {
                out.push(node);
            }
        }
        return out;
    };
    return sections
        .map((section) => ({ ...section, nodes: walk(section.nodes) }))
        .filter((section) => section.nodes.length > 0);
}
export function deriveNavPermissions(sections) {
    const walk = (nodes) => {
        const out = [];
        for (const node of nodes) {
            const children = walk(node.children);
            const code = node.attrs?.visibleWhen;
            if (code)
                out.push({ code, title: node.title, path: node.path, children });
            else
                out.push(...children);
        }
        return out;
    };
    return sections.flatMap((section) => walk(section.nodes));
}
