/**
 * 视图声明契约（纯类型，零框架、零 JSX、零 IO）。
 *
 * 一个列表页/表单页"显示什么"是产品事实：哪些列、什么标题、什么顺序、值怎么取、
 * 怎么格式化、导出成什么、有哪些动作、表单有哪些字段。这些住在 projects/<项目>/shared/ui/views/。
 * "怎么渲染成组件"住在 frontends/<框架>/renderers/。换前端 = 换渲染器，声明一行不改。
 *
 * 声明里只有取值函数与字面量，没有任何组件引用——这是它能跨框架的原因。
 */
import { normalizeSort } from './table-model.mjs';
import { isTableViewCustomized, tableViewStateFromSpec } from './table-view.mjs';
/** 视图预设 → 显示状态（兼容旧调用；新代码直接用 table-view 的完整快照） */
export function viewDisplayState(view) {
    const state = tableViewStateFromSpec(view);
    return {
        hiddenColumns: state.display.hiddenColumns,
        sort: state.query.sort,
        compact: state.display.density === 'compact',
    };
}
function pinnedFromLegacy(pinned) {
    if (!pinned || typeof pinned !== 'object')
        return { start: [], end: [] };
    const value = pinned;
    if (typeof value.key === 'string' && (value.side === 'start' || value.side === 'end')) {
        return value.side === 'start' ? { start: [value.key], end: [] } : { start: [], end: [value.key] };
    }
    const list = (input) => (Array.isArray(input) ? input.filter((item) => typeof item === 'string' && item !== '') : []);
    return { start: list(value.start), end: list(value.end) };
}
/**
 * 兼容旧调用：当前显示状态是否偏离某视图预设。
 * 新代码用 table-view 的 isTableViewCustomized（同时覆盖筛选与列序归一）。
 */
export function isViewCustomized(view, current) {
    const baseline = tableViewStateFromSpec(view);
    const snapshot = {
        display: {
            hiddenColumns: [...current.hiddenColumns],
            columnOrder: [...current.columnOrder],
            columnWidths: { ...current.columnWidths },
            pinnedColumns: pinnedFromLegacy(current.pinned),
            density: current.compact ? 'compact' : 'comfortable',
        },
        query: { filters: current.filters ?? {}, sort: normalizeSort(current.sort), groupBy: current.groupBy ?? null },
    };
    return isTableViewCustomized(baseline, snapshot);
}
