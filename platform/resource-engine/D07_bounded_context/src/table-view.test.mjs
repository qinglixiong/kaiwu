/**
 * 契约测试：表格视图快照（不碰 DOM / localStorage）。
 * 覆盖：视图归一（显示层 + 查询层）、已自定义判定（含筛选/排序/列序归一）、
 * 内置与用户视图同构合并、用户视图命名/增删改、偏好持久化解析容错。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isViewCustomized, viewDisplayState, } from './view-spec.mjs';
import { addUserView, cloneTableViewState, emptyTableViewState, isTableViewCustomized, nextUserViewId, normalizeTableViewState, normalizeViewPrefs, parseViewPrefs, pickInitialViewId, removeUserView, renameUserView, resolveTableViews, tableViewStateFromSpec, } from './table-view.mjs';
const view = {
    id: 'active',
    label: '未完成',
    sort: { key: 'at', dir: 'desc' },
    hiddenColumns: ['by', 'subject'],
    density: 'compact',
    filters: { status: ['open', 'doing'] },
};
const baseLegacy = {
    hiddenColumns: ['subject', 'by'],
    sort: { key: 'at', dir: 'desc' },
    compact: true,
    columnOrder: [],
    columnWidths: {},
    pinned: null,
};
test('viewDisplayState：兼容旧调用，未声明视图回落默认', () => {
    assert.deepEqual(viewDisplayState(undefined), { hiddenColumns: [], sort: [], compact: false });
    assert.deepEqual(viewDisplayState(view), { hiddenColumns: ['by', 'subject'], sort: [{ key: 'at', dir: 'desc' }], compact: true });
});
test('isViewCustomized：旧调用仍覆盖显示层，并可带 filters', () => {
    assert.equal(isViewCustomized(view, { ...baseLegacy, filters: { status: ['open', 'doing'] } }), false);
    assert.equal(isViewCustomized(view, baseLegacy), true);
    assert.equal(isViewCustomized(view, { ...baseLegacy, filters: { status: ['open'] } }), true);
});
test('tableViewStateFromSpec：视图声明归一为完整快照（显示层 + 查询层）', () => {
    const state = tableViewStateFromSpec({
        ...view,
        columnOrder: ['at', 'summary'],
        columnWidths: { at: { preset: 'datetime', px: 240 }, by: undefined },
        pinnedColumns: { start: ['at'] },
    });
    assert.deepEqual(state, {
        display: {
            hiddenColumns: ['by', 'subject'],
            columnOrder: ['at', 'summary'],
            columnWidths: { at: { preset: 'datetime', px: 240 } },
            pinnedColumns: { start: ['at'], end: [] },
            density: 'compact',
        },
        query: { filters: { status: ['open', 'doing'] }, sort: [{ key: 'at', dir: 'desc' }], groupBy: null },
    });
    assert.deepEqual(tableViewStateFromSpec(undefined), emptyTableViewState());
});
test('cloneTableViewState：深拷贝，改副本不影响原快照', () => {
    const state = tableViewStateFromSpec(view);
    const copy = cloneTableViewState(state);
    copy.display.hiddenColumns.push('at');
    copy.query.filters.status = ['done'];
    copy.query.sort = [{ key: 'at', dir: 'asc' }];
    assert.deepEqual(state.display.hiddenColumns, ['by', 'subject']);
    assert.deepEqual(state.query.filters.status, ['open', 'doing']);
    assert.deepEqual(state.query.sort, [{ key: 'at', dir: 'desc' }]);
});
test('isTableViewCustomized：显示层、排序、筛选任一偏离即自定义', () => {
    const baseline = tableViewStateFromSpec(view);
    const current = cloneTableViewState(baseline);
    assert.equal(isTableViewCustomized(baseline, current, ['at', 'summary', 'subject', 'by']), false);
    assert.equal(isTableViewCustomized(baseline, { ...current, query: { ...current.query, filters: { status: ['open'] } } }), true);
    assert.equal(isTableViewCustomized(baseline, { ...current, query: { filters: {}, sort: [{ key: 'at', dir: 'asc' }], groupBy: null } }), true);
    assert.equal(isTableViewCustomized(baseline, { ...current, display: { ...current.display, hiddenColumns: ['subject', 'by'] } }), false);
    assert.equal(isTableViewCustomized(baseline, { ...current, display: { ...current.display, columnWidths: { at: { preset: 'name-sm' } } } }), true);
    assert.equal(isTableViewCustomized(baseline, { ...current, display: { ...current.display, pinnedColumns: { start: ['at'], end: [] } } }), true);
});
test('isTableViewCustomized：传列声明顺序时，显式列序等于默认顺序不算自定义', () => {
    const baseline = tableViewStateFromSpec({ id: 'all', label: '全部' });
    const movedBack = {
        ...cloneTableViewState(baseline),
        display: { ...cloneTableViewState(baseline).display, columnOrder: ['at', 'summary', 'subject'] },
    };
    assert.equal(isTableViewCustomized(baseline, movedBack), true);
    assert.equal(isTableViewCustomized(baseline, movedBack, ['at', 'summary', 'subject']), false);
    assert.equal(isTableViewCustomized(baseline, { ...movedBack, display: { ...movedBack.display, columnOrder: ['summary', 'at', 'subject'] } }, ['at', 'summary', 'subject']), true);
});
test('resolveTableViews：内置与用户视图同构合并，非法用户视图状态被清洗', () => {
    const user = {
        id: 'user-1',
        label: '我的组合',
        state: { display: { hiddenColumns: ['by'], columnWidths: {}, pinnedColumns: { start: [], end: [] }, columnOrder: [], density: 'compact' }, query: { filters: { status: ['open'] }, sort: [{ key: 'at', dir: 'asc' }], groupBy: null } },
    };
    const resolved = resolveTableViews([{ id: 'all', label: '全部' }, { id: 'active', label: '未完成', filter: () => true }], [user, { ...user, id: 'all', label: '冲突' }, { ...user, id: 'user-bad', state: null }]);
    assert.deepEqual(resolved.map((item) => [item.id, item.builtin]), [['all', true], ['active', true], ['user-1', false], ['user-bad', false]]);
    assert.equal(resolved[1].filter?.({}), true);
    assert.deepEqual(resolved[3].state, emptyTableViewState());
    assert.deepEqual(resolved[2].state.query.filters, { status: ['open'] });
});
test('pickInitialViewId：默认视图有效才用，否则回落到第一个视图', () => {
    const views = [{ id: 'all' }, { id: 'active' }];
    assert.equal(pickInitialViewId(views, { userViews: [] }), 'all');
    assert.equal(pickInitialViewId(views, { defaultId: 'active', userViews: [] }), 'active');
    assert.equal(pickInitialViewId(views, { defaultId: 'gone', userViews: [] }), 'all');
    assert.equal(pickInitialViewId([], { userViews: [] }), '__all__');
});
test('用户视图管理：另存去重命名、唯一 id、重命名去重、删除清理默认', () => {
    const state = tableViewStateFromSpec(view);
    const takenLabels = ['全部', '未完成'];
    const first = addUserView({ userViews: [] }, { label: '未完成', state, takenLabels, now: 1000 });
    assert.equal(first.view.id, `user-${(1000).toString(36)}`);
    assert.equal(first.view.label, '未完成 2');
    assert.notEqual(first.view.state, state);
    const second = addUserView(first.prefs, { label: '未完成', state, takenLabels, now: 1000 });
    assert.equal(second.view.id, `user-${(1000).toString(36)}-1`);
    assert.equal(second.view.label, '未完成 3');
    const prefDefault = { ...second.prefs, defaultId: first.view.id };
    const renamed = renameUserView(prefDefault, second.view.id, '重点', { takenLabels: ['全部', '重点'] });
    assert.equal(renamed.userViews.find((item) => item.id === second.view.id)?.label, '重点 2');
    const optimistic = renameUserView(prefDefault, first.view.id, '  重点跟进  ');
    assert.equal(optimistic.userViews[0].label, '重点跟进');
    const removed = removeUserView(prefDefault, first.view.id);
    assert.equal(removed.defaultId, undefined);
    assert.deepEqual(removed.userViews.map((item) => item.id), [second.view.id]);
});
test('nextUserViewId：同毫秒冲突递增后缀', () => {
    const id = nextUserViewId([], 42);
    assert.equal(nextUserViewId([{ id }], 42), `${id}-1`);
    assert.equal(nextUserViewId([{ id }, { id: `${id}-1` }], 42), `${id}-2`);
});
test('normalizeViewPrefs / parseViewPrefs：坏 JSON 与脏条目被丢弃，不抛错', () => {
    assert.deepEqual(parseViewPrefs(null), { userViews: [] });
    assert.deepEqual(parseViewPrefs('{oops'), { userViews: [] });
    const parsed = normalizeViewPrefs({
        defaultId: 'user-1',
        userViews: [
            { id: 'user-1', label: '  我的视图  ', state: { display: { density: 'compact', hiddenColumns: ['by', 3] }, query: { filters: { status: ['open', '', 2], flag: true, off: false }, sort: { key: 'at', dir: 'asc' } } } },
            { id: 'user-1', label: '重复 id', state: {} },
            { id: '', label: '空 id' },
            'not-an-object',
        ],
    });
    assert.equal(parsed.defaultId, 'user-1');
    assert.equal(parsed.userViews.length, 1);
    assert.equal(parsed.userViews[0].label, '我的视图');
    assert.deepEqual(parsed.userViews[0].state.display.hiddenColumns, ['by']);
    assert.deepEqual(parsed.userViews[0].state.query.filters, { status: ['open'], flag: true });
    assert.deepEqual(parsed.userViews[0].state.query.sort, [{ key: 'at', dir: 'asc' }]);
    assert.equal(normalizeTableViewState({ display: { density: 'weird' }, query: { sort: { key: 'at', dir: 'sideways' } } }).display.density, 'comfortable');
    assert.deepEqual(normalizeTableViewState({ query: { sort: { key: 'at', dir: 'sideways' } } }).query.sort, []);
});
test('视图快照：旧单对象 sort 自动迁移为规则数组，groupBy 缺失归 null', () => {
    const migrated = normalizeTableViewState({
        display: { density: 'compact' },
        query: { filters: {}, sort: { key: 'at', dir: 'desc' } },
    });
    assert.deepEqual(migrated.query.sort, [{ key: 'at', dir: 'desc' }]);
    assert.equal(migrated.query.groupBy, null);
});
test('isTableViewCustomized：分组字段偏离基线算自定义，多键顺序/方向敏感', () => {
    const baseline = tableViewStateFromSpec({ ...view, groupBy: 'status' });
    const current = cloneTableViewState(baseline);
    assert.equal(isTableViewCustomized(baseline, current, ['at', 'summary', 'subject', 'by']), false);
    assert.equal(isTableViewCustomized(baseline, { ...current, query: { ...current.query, groupBy: 'by' } }), true);
    assert.equal(isTableViewCustomized(baseline, { ...current, query: { ...current.query, groupBy: null } }), true);
    const twoKey = { ...current, query: { ...current.query, sort: [{ key: 'at', dir: 'desc' }, { key: 'by', dir: 'asc' }] } };
    assert.equal(isTableViewCustomized(baseline, twoKey), true);
    assert.equal(isTableViewCustomized(baseline, { ...twoKey, query: { ...twoKey.query, sort: [{ key: 'by', dir: 'asc' }, { key: 'at', dir: 'desc' }] } }), true);
});
