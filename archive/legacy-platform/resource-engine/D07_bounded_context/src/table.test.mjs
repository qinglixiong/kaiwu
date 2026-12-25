/**
 * 契约测试：Table 排序纯函数＋窗口化纯函数（不碰 DOM）。
 * 排序稳定性、null _last_、升降序循环、窗口边界与占位高度守恒。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupRows, moveRowIndex, moveSortRule, normalizeSort, rangeSelection, removeSortRule, sortRows, summarizeGroup, summarizeSelection, toggleHidden, toggleKey, toggleKeys, togglePageKeys, toggleSort, toggleSortDir, windowRows, } from './table-model.mjs';
const rows = [
    { name: 'b', qty: 2 },
    { name: 'a', qty: 2 },
    { name: 'c', qty: 1 },
    { name: 'd', qty: null },
];
test('sortRows：null 排序键视为原序', () => {
    assert.deepEqual(sortRows(rows, null), rows);
});
test('sortRows：升序按中文 locale，相等保持原序（稳定）', () => {
    const out = sortRows(rows, { key: 'qty', dir: 'asc' });
    assert.deepEqual(out.map((r) => r.name), ['c', 'b', 'a', 'd']);
});
test('sortRows：降序反转，null 仍排最后', () => {
    const out = sortRows(rows, { key: 'qty', dir: 'desc' });
    assert.deepEqual(out.map((r) => r.name), ['b', 'a', 'c', 'd']);
});
test('sortRows：字符串列走 locale 比较', () => {
    const out = sortRows(rows, { key: 'name', dir: 'asc' });
    assert.deepEqual(out.map((r) => r.name), ['a', 'b', 'c', 'd']);
});
test('windowRows：首屏从 0 起，带 overscan 下界保护', () => {
    const w = windowRows(1000, 30, 0, 300, 6);
    assert.equal(w.start, 0);
    assert.equal(w.end, 16);
    assert.equal(w.padTop, 0);
    assert.equal(w.padBottom, (1000 - 16) * 30);
});
test('windowRows：中段窗口上下占位守恒＝总高－视口渲染高', () => {
    const w = windowRows(1000, 30, 3000, 300, 6);
    assert.equal(w.start, 94);
    assert.equal(w.end, 116);
    assert.equal(w.padTop + (w.end - w.start) * 30 + w.padBottom, 1000 * 30);
});
test('windowRows：尾部不越界', () => {
    const w = windowRows(100, 30, 2900, 300, 6);
    assert.equal(w.end, 100);
    assert.equal(w.padBottom, 0);
});
test('选择模型：toggleKey 增删单行且保持其余', () => {
    assert.deepEqual(toggleKey(['a', 'b'], 'c', true), ['a', 'b', 'c']);
    assert.deepEqual(toggleKey(['a', 'b', 'c'], 'b', false), ['a', 'c']);
});
test('选择模型：togglePageKeys 只影响当前页', () => {
    assert.deepEqual(togglePageKeys(['x'], ['a', 'b'], true), ['x', 'a', 'b']);
    assert.deepEqual(togglePageKeys(['x', 'a', 'b'], ['a', 'b'], false), ['x']);
});
test('选择模型：toggleKeys 全选筛选结果并保留跨页已选', () => {
    assert.deepEqual(toggleKeys(['old'], ['a', 'b', 'c'], true), ['old', 'a', 'b', 'c']);
    assert.deepEqual(toggleKeys(['old', 'a', 'b'], ['a', 'b'], false), ['old']);
});
test('选择模型：rangeSelection 支持正向/反向区间并保留区间外已选', () => {
    const ordered = ['a', 'b', 'c', 'd', 'e'];
    assert.deepEqual(rangeSelection(['x'], ordered, 'b', 'd', true), ['x', 'b', 'c', 'd']);
    assert.deepEqual(rangeSelection(['x'], ordered, 'd', 'b', true), ['x', 'b', 'c', 'd']);
    assert.deepEqual(rangeSelection(['x', 'a', 'b', 'c', 'd'], ordered, 'b', 'd', false), ['x', 'a']);
    assert.deepEqual(rangeSelection(['x'], ordered, 'b', 'z', true), ['x']);
    assert.deepEqual(rangeSelection(['x'], ordered, 'z', 'b', true), ['x']);
});
test('选择模型：summarizeSelection 派生全选/半选与结果全选', () => {
    const summary = summarizeSelection(['a'], ['a', 'b'], ['a', 'b', 'c']);
    assert.deepEqual(summary, {
        selectedCount: 1,
        selectedInPage: 1,
        allPageSelected: false,
        somePageSelected: true,
        selectedInResult: 1,
        allResultSelected: false,
        someResultSelected: true,
    });
    assert.equal(summarizeSelection(['a', 'b'], ['a', 'b'], ['a', 'b']).allPageSelected, true);
    assert.equal(summarizeSelection(['a', 'b'], ['a', 'b'], ['a', 'b', 'c']).allResultSelected, false);
    assert.equal(summarizeSelection([], [], []).someResultSelected, false);
});
test('行导航：上下/首尾/翻页步进与边界收敛', () => {
    assert.equal(moveRowIndex(2, 5, 'ArrowUp'), 1);
    assert.equal(moveRowIndex(2, 5, 'ArrowDown'), 3);
    assert.equal(moveRowIndex(0, 5, 'ArrowUp'), 0);
    assert.equal(moveRowIndex(4, 5, 'ArrowDown'), 4);
    assert.equal(moveRowIndex(2, 5, 'Home'), 0);
    assert.equal(moveRowIndex(2, 5, 'End'), 4);
    assert.equal(moveRowIndex(8, 25, 'PageDown', 10), 18);
    assert.equal(moveRowIndex(3, 25, 'PageUp', 10), 0);
    assert.equal(moveRowIndex(2, 0, 'ArrowDown'), null);
    assert.equal(moveRowIndex(2, 5, 'Enter'), null);
    assert.equal(moveRowIndex(99, 5, 'End'), 4);
});
test('列显隐：toggleHidden 增删且不重复', () => {
    assert.deepEqual(toggleHidden([], 'a'), ['a']);
    assert.deepEqual(toggleHidden(['a', 'b'], 'a'), ['b']);
    assert.deepEqual(toggleHidden(['a'], 'a'), []);
});
test('多键排序：按规则优先级比较，前键相等才看后键', () => {
    const list = [
        { name: 'b', group: 'x', qty: 2 },
        { name: 'a', group: 'y', qty: 1 },
        { name: 'c', group: 'x', qty: 1 },
        { name: 'd', group: 'y', qty: 2 },
    ];
    const out = sortRows(list, [{ key: 'group', dir: 'asc' }, { key: 'qty', dir: 'desc' }]);
    assert.deepEqual(out.map((r) => r.name), ['b', 'c', 'd', 'a']);
});
test('多键排序：稳定且空值始终最后（不受升降序影响）', () => {
    const list = [
        { id: '1', a: 1, b: null },
        { id: '2', a: 1, b: 2 },
        { id: '3', a: 1, b: 1 },
        { id: '4', a: 2, b: 0 },
    ];
    const out = sortRows(list, [{ key: 'a', dir: 'asc' }, { key: 'b', dir: 'desc' }]);
    assert.deepEqual(out.map((r) => r.id), ['2', '3', '1', '4']);
});
test('排序交互：普通点击单键循环，Shift 点击追加/切向/移除', () => {
    assert.deepEqual(toggleSort([], 'qty'), [{ key: 'qty', dir: 'asc' }]);
    assert.deepEqual(toggleSort([{ key: 'qty', dir: 'asc' }], 'qty'), [{ key: 'qty', dir: 'desc' }]);
    assert.deepEqual(toggleSort([{ key: 'qty', dir: 'desc' }], 'qty'), []);
    assert.deepEqual(toggleSort([{ key: 'qty', dir: 'asc' }, { key: 'name', dir: 'asc' }], 'qty'), [{ key: 'qty', dir: 'desc' }]);
    assert.deepEqual(toggleSort([{ key: 'qty', dir: 'desc' }], 'name', true), [{ key: 'qty', dir: 'desc' }, { key: 'name', dir: 'asc' }]);
    assert.deepEqual(toggleSort([{ key: 'qty', dir: 'desc' }, { key: 'name', dir: 'asc' }], 'name', true), [{ key: 'qty', dir: 'desc' }, { key: 'name', dir: 'desc' }]);
    assert.deepEqual(toggleSort([{ key: 'qty', dir: 'desc' }, { key: 'name', dir: 'desc' }], 'name', true), [{ key: 'qty', dir: 'desc' }]);
    assert.deepEqual(normalizeSort({ key: 'qty', dir: 'asc' }), [{ key: 'qty', dir: 'asc' }]);
    assert.deepEqual(normalizeSort([{ key: 'qty', dir: 'asc' }, { key: 'qty', dir: 'desc' }, { key: '', dir: 'asc' }]), [{ key: 'qty', dir: 'asc' }]);
});
test('排序规则管理：方向切换、移动、移除', () => {
    const rules = [{ key: 'a', dir: 'asc' }, { key: 'b', dir: 'desc' }];
    assert.deepEqual(toggleSortDir(rules, 'a'), [{ key: 'a', dir: 'desc' }, { key: 'b', dir: 'desc' }]);
    assert.deepEqual(moveSortRule(rules, 'b', 'up'), [{ key: 'b', dir: 'desc' }, { key: 'a', dir: 'asc' }]);
    assert.deepEqual(moveSortRule(rules, 'a', 'up'), rules);
    assert.deepEqual(removeSortRule(rules, 'a'), [{ key: 'b', dir: 'desc' }]);
});
test('分组与小计：保持首次出现顺序，空值归「（空）」，sum/avg 忽略空与非数值', () => {
    const list = [
        { category: 'B', amount: 10 },
        { category: 'A', amount: 20 },
        { category: 'B', amount: 30 },
        { category: null, amount: null },
        { category: 'A', amount: 'bad' },
    ];
    const groups = groupRows(list, (row) => row.category);
    assert.deepEqual(groups.map((g) => [g.key, g.label, g.rows.length]), [['B', 'B', 2], ['A', 'A', 2], ['', '（空）', 1]]);
    const summary = summarizeGroup(list, [
        { key: 'amount', kind: 'sum', value: (row) => (typeof row.amount === 'number' ? row.amount : null) },
        { key: 'avg', kind: 'avg', value: (row) => (typeof row.amount === 'number' ? row.amount : null) },
    ]);
    assert.deepEqual(summary, { amount: 60, avg: 20 });
    assert.deepEqual(summarizeGroup([{ amount: null }], [{ key: 'amount', kind: 'sum', value: () => null }]), { amount: null });
});
