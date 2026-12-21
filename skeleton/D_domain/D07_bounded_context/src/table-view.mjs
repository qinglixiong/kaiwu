/**
 * 表格视图快照纯模型（内核域，零框架、零 DOM、零 IO）。
 *
 * 一份视图 = 可序列化的完整配置快照：
 *   display：字段显隐 / 列序 / 列宽 / 固定列 / 行高；
 *   query：筛选值 / 排序。
 * 内置视图（页面声明）与用户视图（本机保存）同构：都是这份快照。
 * 切换视图 = 原子载入快照；「已自定义」= 当前快照与基线任一项偏离；持久化解析与命名也在这里。
 * 说明：关键字搜索是临时检索，不随视图保存（不属于视图快照）。
 */
import { COL_WIDTH_PRESETS } from './col-width.mjs';
import { normalizeSort, sortRulesEqual } from './table-model.mjs';
import { cloneFilterValues } from './table-filter.mjs';
export const VIEW_LABEL_MAX = 24;
function uniqueStrings(values) {
    if (!Array.isArray(values))
        return [];
    return [...new Set(values.filter((value) => typeof value === 'string' && value !== ''))];
}
function normalizeWidthValue(raw) {
    if (!raw || typeof raw !== 'object')
        return undefined;
    const value = raw;
    const spec = {};
    if (typeof value.preset === 'string' && value.preset in COL_WIDTH_PRESETS)
        spec.preset = value.preset;
    if (typeof value.fit === 'boolean')
        spec.fit = value.fit;
    if (typeof value.min === 'number' && Number.isFinite(value.min))
        spec.min = value.min;
    if (typeof value.max === 'number' && Number.isFinite(value.max))
        spec.max = value.max;
    if (typeof value.px === 'number' && Number.isFinite(value.px) && value.px > 0)
        spec.px = Math.round(value.px);
    return Object.keys(spec).length > 0 ? spec : undefined;
}
function normalizeWidths(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object')
        return out;
    for (const [key, value] of Object.entries(raw)) {
        const spec = normalizeWidthValue(value);
        if (spec)
            out[key] = spec;
    }
    return out;
}
function normalizeGroupBy(raw) {
    return typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : null;
}
export function emptyTableViewState() {
    return {
        display: {
            hiddenColumns: [],
            columnOrder: [],
            columnWidths: {},
            pinnedColumns: { start: [], end: [] },
            density: 'comfortable',
        },
        query: { filters: {}, sort: [], groupBy: null },
    };
}
export function cloneTableViewState(state) {
    return {
        display: {
            hiddenColumns: [...state.display.hiddenColumns],
            columnOrder: [...state.display.columnOrder],
            columnWidths: normalizeWidths(state.display.columnWidths),
            pinnedColumns: {
                start: [...state.display.pinnedColumns.start],
                end: [...state.display.pinnedColumns.end],
            },
            density: state.display.density,
        },
        query: {
            filters: cloneFilterValues(state.query.filters),
            sort: normalizeSort(state.query.sort),
            groupBy: normalizeGroupBy(state.query.groupBy),
        },
    };
}
/** 视图声明 → 完整快照（缺省字段回落默认值） */
export function tableViewStateFromSpec(spec) {
    const base = emptyTableViewState();
    if (!spec)
        return base;
    return {
        display: {
            hiddenColumns: uniqueStrings(spec.hiddenColumns),
            columnOrder: uniqueStrings(spec.columnOrder),
            columnWidths: normalizeWidths(spec.columnWidths),
            pinnedColumns: {
                start: uniqueStrings(spec.pinnedColumns?.start),
                end: uniqueStrings(spec.pinnedColumns?.end),
            },
            density: spec.density === 'compact' ? 'compact' : 'comfortable',
        },
        query: {
            filters: cloneFilterValues(spec.filters),
            sort: normalizeSort(spec.sort),
            groupBy: normalizeGroupBy(spec.groupBy),
        },
    };
}
/** 任意反序列化输入 → 合法快照（坏字段丢弃，永不抛错） */
export function normalizeTableViewState(input) {
    if (!input || typeof input !== 'object')
        return emptyTableViewState();
    const raw = input;
    const display = raw.display && typeof raw.display === 'object' ? raw.display : {};
    const query = raw.query && typeof raw.query === 'object' ? raw.query : {};
    const pinned = display.pinnedColumns && typeof display.pinnedColumns === 'object'
        ? display.pinnedColumns
        : {};
    const filters = query.filters && typeof query.filters === 'object' && !Array.isArray(query.filters)
        ? cloneFilterValues(query.filters)
        : {};
    return {
        display: {
            hiddenColumns: uniqueStrings(display.hiddenColumns),
            columnOrder: uniqueStrings(display.columnOrder),
            columnWidths: normalizeWidths(display.columnWidths),
            pinnedColumns: { start: uniqueStrings(pinned.start), end: uniqueStrings(pinned.end) },
            density: display.density === 'compact' ? 'compact' : 'comfortable',
        },
        query: { filters, sort: normalizeSort(query.sort), groupBy: normalizeGroupBy(query.groupBy) },
    };
}
function canonicalOrder(order, columnKeys) {
    if (!columnKeys || columnKeys.length === 0)
        return [...order];
    const allowed = new Set(columnKeys);
    const picked = order.filter((key, index) => allowed.has(key) && order.indexOf(key) === index);
    const rest = columnKeys.filter((key) => !picked.includes(key));
    return [...picked, ...rest];
}
function canonicalWidths(widths) {
    const entries = Object.entries(widths)
        .filter((entry) => entry[1] !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, spec]) => [key, normalizeWidthValue(spec) ?? null]);
    return JSON.stringify(entries);
}
function canonicalFilters(filters) {
    const entries = Object.entries(cloneFilterValues(filters)).sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify(entries);
}
function samePinned(a, b) {
    return a.start.length === b.start.length && a.end.length === b.end.length
        && a.start.every((key, index) => key === b.start[index])
        && a.end.every((key, index) => key === b.end[index]);
}
/**
 * 当前快照是否偏离视图基线：显示层（隐列/列序/列宽/固定/行高）与查询层（筛选/排序）任一项不同即已自定义。
 * columnKeys 传入列声明顺序时，显式列序与「默认顺序」视为等价（移回原位不算自定义）。
 */
export function isTableViewCustomized(baseline, current, columnKeys) {
    if (baseline.display.density !== current.display.density)
        return true;
    if (canonicalWidths(baseline.display.columnWidths) !== canonicalWidths(current.display.columnWidths))
        return true;
    if (!samePinned(baseline.display.pinnedColumns, current.display.pinnedColumns))
        return true;
    const orderA = canonicalOrder(baseline.display.columnOrder, columnKeys);
    const orderB = canonicalOrder(current.display.columnOrder, columnKeys);
    if (orderA.length !== orderB.length || orderA.some((key, index) => key !== orderB[index]))
        return true;
    const hiddenA = [...new Set(baseline.display.hiddenColumns)].sort();
    const hiddenB = [...new Set(current.display.hiddenColumns)].sort();
    if (hiddenA.length !== hiddenB.length || hiddenA.some((key, index) => key !== hiddenB[index]))
        return true;
    if (!sortRulesEqual(baseline.query.sort, current.query.sort))
        return true;
    if ((baseline.query.groupBy ?? null) !== (current.query.groupBy ?? null))
        return true;
    return canonicalFilters(baseline.query.filters) !== canonicalFilters(current.query.filters);
}
/** 内置视图 + 用户视图合并为统一列表（用户视图 id 与内置冲突时丢弃） */
export function resolveTableViews(specs, userViews = []) {
    const builtin = (specs ?? []).map((spec) => ({
        id: spec.id,
        label: spec.label,
        builtin: true,
        filter: spec.filter,
        state: tableViewStateFromSpec(spec),
    }));
    const taken = new Set(builtin.map((view) => view.id));
    const users = userViews
        .filter((view) => !taken.has(view.id))
        .map((view) => ({ id: view.id, label: view.label, builtin: false, state: normalizeTableViewState(view.state) }));
    return [...builtin, ...users];
}
/** 进入页面时打开哪个视图：默认视图有效则用之，否则第一个视图 */
export function pickInitialViewId(views, prefs) {
    if (prefs.defaultId && views.some((view) => view.id === prefs.defaultId))
        return prefs.defaultId;
    return views[0]?.id ?? '__all__';
}
export function trimViewLabel(label) {
    return label.trim().slice(0, VIEW_LABEL_MAX);
}
/** 视图命名去重：重名则追加 2、3… */
export function nextViewLabel(takenLabels, base) {
    const clean = trimViewLabel(base) || '我的视图';
    const taken = new Set(takenLabels.map((label) => trimViewLabel(label)));
    if (!taken.has(clean))
        return clean;
    for (let index = 2; index < 100; index += 1) {
        const suffix = ` ${index}`;
        const candidate = `${clean.slice(0, VIEW_LABEL_MAX - suffix.length).trimEnd()}${suffix}`;
        if (!taken.has(candidate))
            return candidate;
    }
    return clean;
}
/** 生成唯一用户视图 id（纯函数，时间可注入便于测试） */
export function nextUserViewId(existing, now) {
    const seed = now.toString(36);
    let suffix = 0;
    for (;;) {
        const id = suffix === 0 ? `user-${seed}` : `user-${seed}-${suffix}`;
        if (!existing.some((view) => view.id === id))
            return id;
        suffix += 1;
    }
}
/** 另存为新的用户视图（去重命名 + 生成 id + 克隆快照） */
export function addUserView(prefs, input) {
    const taken = [...(input.takenLabels ?? []), ...prefs.userViews.map((view) => view.label)];
    const label = nextViewLabel(taken, input.label);
    const id = nextUserViewId(prefs.userViews, input.now);
    const view = { id, label, state: cloneTableViewState(input.state) };
    return { prefs: { ...prefs, userViews: [...prefs.userViews, view] }, view };
}
export function renameUserView(prefs, id, label, input = {}) {
    const target = prefs.userViews.find((view) => view.id === id);
    const clean = trimViewLabel(label);
    if (!target || !clean)
        return prefs;
    const taken = [...(input.takenLabels ?? []), ...prefs.userViews.filter((view) => view.id !== id).map((view) => view.label)];
    const unique = nextViewLabel(taken, clean);
    return {
        ...prefs,
        userViews: prefs.userViews.map((view) => (view.id === id ? { ...view, label: unique } : view)),
    };
}
export function removeUserView(prefs, id) {
    const next = prefs.userViews.filter((view) => view.id !== id);
    return {
        defaultId: prefs.defaultId === id ? undefined : prefs.defaultId,
        userViews: next,
    };
}
/** 任意持久化输入 → 合法偏好（坏条目丢弃，永不抛错） */
export function normalizeViewPrefs(input) {
    let raw = input;
    if (typeof input === 'string') {
        try {
            raw = JSON.parse(input);
        }
        catch {
            return { userViews: [] };
        }
    }
    if (!raw || typeof raw !== 'object')
        return { userViews: [] };
    const record = raw;
    const seen = new Set();
    const userViews = [];
    if (Array.isArray(record.userViews)) {
        for (const item of record.userViews) {
            if (!item || typeof item !== 'object')
                continue;
            const entry = item;
            if (typeof entry.id !== 'string' || entry.id === '' || seen.has(entry.id))
                continue;
            seen.add(entry.id);
            const label = typeof entry.label === 'string' && trimViewLabel(entry.label) ? trimViewLabel(entry.label) : '未命名视图';
            userViews.push({ id: entry.id, label, state: normalizeTableViewState(entry.state) });
        }
    }
    const defaultId = typeof record.defaultId === 'string' && record.defaultId !== '' ? record.defaultId : undefined;
    return { defaultId, userViews };
}
export function parseViewPrefs(raw) {
    if (!raw)
        return { userViews: [] };
    return normalizeViewPrefs(raw);
}
