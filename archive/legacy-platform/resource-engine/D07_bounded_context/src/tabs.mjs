/**
 * 标签模型（纯逻辑）：页面标签是"文档"，不是路由。
 *
 * 关键规则（与家具站"我的户型 + 每个户型一个标签"一致）：
 * - 一个固定标签（首页/总览），不可关闭；
 * - 打开一个具体对象（项目/户型…）= 新增一个标签，标签自带侧栏（rail）；
 * - 全局导航叶子（决策/设置…）同样各自成标签；关闭当前标签落到邻居；
 * - 当前标签由 URL 决定：先精确匹配，再按路径前缀匹配，最长前缀优先；
 * - 关闭活动标签后回到相邻标签，没有就回首页；
 * - 侧栏解析：当前标签自带 rail 用它，否则用全局导航。
 *
 * 这里不碰 DOM、不碰框架；只做数据与规则。
 */
/** 标签是否属于某项目：全局标签（无 projectId）归属任何项目 */
export function tabBelongsTo(tab, projectId) {
    if (!tab.projectId)
        return true;
    return tab.projectId === projectId;
}
/**
 * 切换项目后的标签集：保留全局标签（首页）+ 目标项目的标签，清掉其他项目的。
 * 目标项目若一个标签都没有，由调用方据落点补一个——本函数只做过滤，不臆造落点。
 */
export function tabsForProject(tabs, projectId) {
    return tabs.filter((tab) => tabBelongsTo(tab, projectId));
}
/** 当前路径属于哪个标签：精确优先；对象标签按前缀匹配，最长前缀优先 */
export function matchTab(tabs, path) {
    const exact = tabs.find((tab) => tab.path === path);
    if (exact)
        return exact;
    const prefixed = tabs
        .filter((tab) => tab.path !== '/' && path.startsWith(`${tab.path}/`))
        .sort((a, b) => b.path.length - a.path.length);
    return prefixed[0];
}
/** 打开标签：同 id/path 已存在就更新（保留 pinned），否则追加 */
export function openTab(tabs, next) {
    const index = tabs.findIndex((tab) => tab.id === next.id || tab.path === next.path);
    if (index === -1)
        return [...tabs, next];
    const existing = tabs[index];
    const merged = { ...existing, ...next, pinned: existing.pinned ?? next.pinned };
    return tabs.map((tab, i) => (i === index ? merged : tab));
}
/**
 * 路径变化时把解析结果同步进标签集（壳只做状态调度，规则住这里）：
 * 1. 先按稳定 id 匹配：切换型标签会带着当前子项路径移动，不能只靠路径前缀；
 * 2. 再按路径匹配：覆盖文档型标签与普通页面；
 * 3. 切换型：路径、标题、图标、侧栏都跟随解析结果（当前项是谁，标签就叫谁）；
 * 4. 独立型：保留已加载的动态标题（setTitle），不让路径还原覆盖真名。
 */
export function syncResolvedTab(tabs, path, resolved, owner) {
    if (!resolved)
        return tabs;
    const ownerId = resolved.pinned ? undefined : (resolved.projectId ?? owner);
    const incoming = { ...resolved, projectId: ownerId };
    const byId = tabs.find((tab) => tab.id === incoming.id);
    const matched = byId ?? matchTab(tabs, path);
    if (!matched)
        return openTab(tabs, incoming);
    // 路径前缀撞上了另一份标签（如总览文档标签 /design-assets 覆盖到子页）：身份不同就开新标签，
    // 不能拿身份不同的旧标签硬顶，否则切换型分组会被顶层的文档标签吞掉。
    if (matched.id !== incoming.id)
        return openTab(tabs, incoming);
    const mode = incoming.mode ?? matched.mode ?? 'document';
    if (mode === 'switch') {
        const next = { ...matched, ...incoming, mode, pinned: matched.pinned ?? incoming.pinned };
        if (next.path === matched.path &&
            next.title === matched.title &&
            next.icon === matched.icon &&
            next.rail === matched.rail &&
            next.projectId === matched.projectId)
            return tabs;
        return openTab(tabs, next);
    }
    const next = { ...matched, ...incoming, mode, title: matched.title, pinned: matched.pinned ?? incoming.pinned };
    if (next.path === matched.path &&
        next.title === matched.title &&
        next.icon === matched.icon &&
        next.rail === matched.rail &&
        next.projectId === matched.projectId)
        return tabs;
    return openTab(tabs, next);
}
/**
 * 关闭标签：固定标签不可关。
 * 返回新标签列表与关闭后的落点（关的不是活动标签时 nextPath 为 null）。
 */
export function closeTab(tabs, id, activePath) {
    const index = tabs.findIndex((tab) => tab.id === id);
    const tab = tabs[index];
    if (!tab || tab.pinned)
        return { tabs, nextPath: null };
    const next = tabs.filter((item) => item.id !== id);
    const wasActive = tab.path === activePath || activePath.startsWith(`${tab.path}/`);
    if (!wasActive)
        return { tabs: next, nextPath: null };
    const fallback = next[Math.min(index, next.length - 1)] ?? next[0];
    return { tabs: next, nextPath: fallback?.path ?? '/' };
}
/** 关闭全部：只留当前项目的 pinned 入口标签，落点回该项目默认入口 */
export function closeAllTabs(tabs, projectId) {
    const kept = tabs.filter((tab) => tab.pinned && tabBelongsTo(tab, projectId));
    return { tabs: kept, nextPath: kept[0]?.path ?? '/' };
}
/** 标签侧栏：当前标签自带 rail 优先，否则回全局导航 */
export function resolveRail(tabs, path, fallback) {
    return matchTab(tabs, path)?.rail ?? fallback;
}
/** 更新标签标题（对象加载完成后把 id 换成真名） */
export function renameTab(tabs, path, title) {
    const target = matchTab(tabs, path);
    if (!target || target.title === title)
        return tabs;
    return tabs.map((tab) => (tab.id === target.id ? { ...tab, title } : tab));
}
