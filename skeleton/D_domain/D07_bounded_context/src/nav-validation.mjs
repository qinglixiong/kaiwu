// D07 导航可见性校验（由 index.mjs 纯桶重导出；依赖 nav.mjs 的投影与校验函数）。
import { navForProject, projectOptions, validateNav } from './nav.mjs';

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
