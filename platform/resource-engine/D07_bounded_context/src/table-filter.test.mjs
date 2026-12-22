/**
 * 契约测试：表格筛选纯模型（不碰 DOM）。
 * 覆盖清洗、计数、描述、按值 chips、操作符（包含/区间/为空）、条件组 AND/OR、选项计数、
 * 客户端行匹配与服务端下推同语义互证。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeFilterFacets, activeFilterCount, describeFilterValue, filtersToQuerySpec, matchFilterCondition, normalizeFilterValues, optionCounts, removeFilterFacet, rowMatchesFilters, } from './table-filter.mjs';
import { matchesSpec, runQueryInMemory } from './query.mjs';
const fields = [
    { key: 'status', label: '状态', kind: 'select', options: [{ value: 'open', label: '待办', count: 3 }, { value: 'done', label: '完成' }] },
    { key: 'tag', label: '标签', kind: 'multi', options: [{ value: 'a', label: '甲' }, { value: 'b', label: '乙' }] },
    { key: 'starred', label: '仅看星标', kind: 'toggle', match: (row, value) => (value === true ? row.starred === true : true) },
    { key: 'amount', label: '金额', kind: 'number', valueOf: (row) => row.amount },
    { key: 'note', label: '备注', kind: 'text', valueOf: (row) => row.note ?? '' },
];
const rows = [
    { id: 'r1', name: '一', status: 'open', tag: 'a', starred: true, amount: 10, note: '铜线 2.5 平方' },
    { id: 'r2', name: '二', status: 'done', tag: 'b', starred: false, amount: 30, note: '' },
    { id: 'r3', name: '三', status: 'open', tag: 'b', starred: false, amount: 50, note: '开关面板' },
];
test('normalizeFilterValues：空值清洗、多选去重、条件清洗、OR 组合仅在有时才保留', () => {
    assert.deepEqual(normalizeFilterValues(fields, undefined), {});
    assert.deepEqual(normalizeFilterValues(fields, { status: '', tag: [], starred: false }), {});
    assert.deepEqual(normalizeFilterValues(fields, { status: 'open', tag: ['a', 'a', '', 'b'], starred: true }), { status: 'open', tag: ['a', 'b'], starred: true });
    assert.deepEqual(normalizeFilterValues(fields, { note: { op: 'contains', value: ' 铜线 ' }, amount: { op: 'between', from: '', to: '' } }), { note: { op: 'contains', value: '铜线' } });
    assert.deepEqual(normalizeFilterValues(fields, { tag: ['a'], __logic: 'or' }), { tag: ['a'], __logic: 'or' });
    assert.deepEqual(normalizeFilterValues(fields, { __logic: 'or', tag: [] }), {});
});
test('activeFilterCount：按 chips 数量计（multi 每个选中值一条）', () => {
    assert.equal(activeFilterCount(fields, {}), 0);
    assert.equal(activeFilterCount(fields, { status: 'done', tag: ['a', 'b'], starred: true }), 4);
    assert.equal(activeFilterCount(fields, { tag: ['a', 'b'] }), 2);
    assert.equal(activeFilterCount(fields, { note: { op: 'contains', value: '铜线' } }), 1);
});
test('describeFilterValue：select / multi / toggle 与操作符人话', () => {
    assert.equal(describeFilterValue(fields[0], 'open'), '待办');
    assert.equal(describeFilterValue(fields[1], ['a', 'b']), '甲、乙');
    assert.equal(describeFilterValue(fields[2], true), '仅看星标');
    assert.equal(describeFilterValue(fields[4], { op: 'contains', value: '铜线' }), '包含「铜线」');
    assert.equal(describeFilterValue(fields[4], { op: 'notContains', value: '墙' }), '不包含「墙」');
    assert.equal(describeFilterValue(fields[3], { op: 'between', from: '10', to: '30' }), '10 ~ 30');
    assert.equal(describeFilterValue(fields[3], { op: 'between', from: '10' }), '10 ~ 不限');
    assert.equal(describeFilterValue(fields[4], { op: 'isEmpty' }), '为空');
    assert.equal(describeFilterValue(fields[0], { op: 'isNot', value: 'done' }), '不等于 完成');
});
test('activeFilterFacets：按值 chips（multi 每值一条）+ 条件描述', () => {
    assert.deepEqual(activeFilterFacets(fields, {}), []);
    assert.deepEqual(activeFilterFacets(fields, { status: '', tag: [] }), []);
    const facets = activeFilterFacets(fields, { tag: ['a', 'b'], status: 'open', starred: true, note: { op: 'contains', value: '铜线' } });
    assert.deepEqual(facets.map((facet) => [facet.key, facet.fieldKey, facet.optionValue ?? '', facet.label, facet.value]), [
        ['status', 'status', '', '状态', '待办'],
        ['tag::a', 'tag', 'a', '标签', '甲'],
        ['tag::b', 'tag', 'b', '标签', '乙'],
        ['starred', 'starred', '', '仅看星标', '仅看星标'],
        ['note', 'note', '', '备注', '包含「铜线」'],
    ]);
});
test('removeFilterFacet：按值移除 multi 单个选中值，其他条件保留', () => {
    const values = { tag: ['a', 'b'], status: 'open', note: { op: 'contains', value: '铜线' } };
    assert.deepEqual(removeFilterFacet(fields, values, 'tag::a'), { tag: ['b'], status: 'open', note: { op: 'contains', value: '铜线' } });
    assert.deepEqual(removeFilterFacet(fields, values, 'tag::b'), { tag: ['a'], status: 'open', note: { op: 'contains', value: '铜线' } });
    assert.deepEqual(removeFilterFacet(fields, values, 'note'), { tag: ['a', 'b'], status: 'open' });
    assert.deepEqual(removeFilterFacet(fields, { tag: ['a'], __logic: 'or' }, 'tag::a'), {});
});
test('rowMatchesFilters：字段间 AND、multi 字段内 OR、toggle 走 match', () => {
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { status: 'open' }, r)).map((r) => r.name), ['一', '三']);
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { tag: ['a', 'b'] }, r)).map((r) => r.name), ['一', '二', '三']);
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { status: 'open', tag: ['b'] }, r)).map((r) => r.name), ['三']);
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { starred: true }, r)).map((r) => r.name), ['一']);
});
test('rowMatchesFilters：操作符（包含/不包含/区间/为空/不等于）', () => {
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { note: { op: 'contains', value: '铜线' } }, r)).map((r) => r.name), ['一']);
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { note: { op: 'notContains', value: '铜线' } }, r)).map((r) => r.name), ['二', '三']);
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { amount: { op: 'between', from: '20', to: '50' } }, r)).map((r) => r.name), ['二', '三']);
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { amount: { op: 'between', from: '20' } }, r)).map((r) => r.name), ['二', '三']);
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { amount: { op: 'between', to: '20' } }, r)).map((r) => r.name), ['一']);
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { note: { op: 'isEmpty' } }, r)).map((r) => r.name), ['二']);
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { note: { op: 'isNotEmpty' } }, r)).map((r) => r.name), ['一', '三']);
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, { status: { op: 'isNot', value: 'done' } }, r)).map((r) => r.name), ['一', '三']);
    assert.equal(matchFilterCondition(fields[4], rows[0], { op: 'contains', value: '2.5' }), true);
});
test('rowMatchesFilters：条件组 OR（任一满足）与 AND 对照', () => {
    const orValues = { __logic: 'or', status: 'open', starred: true };
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, orValues, r)).map((r) => r.name), ['一', '三']);
    const orMixed = { __logic: 'or', tag: ['a'], amount: { op: 'between', from: '40', to: '50' } };
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, orMixed, r)).map((r) => r.name), ['一', '三']);
    const andMixed = { status: 'open', amount: { op: 'between', from: '40', to: '50' } };
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(fields, andMixed, r)).map((r) => r.name), ['三']);
});
test('optionCounts：与当前筛选语义一致（其它条件参与、本字段替换选项后计数）', () => {
    assert.deepEqual(optionCounts(fields, { status: 'open' }, rows, 'tag'), { a: 1, b: 1 });
    assert.deepEqual(optionCounts(fields, { tag: ['a'] }, rows, 'status'), { open: 1, done: 0 });
    assert.deepEqual(optionCounts(fields, { __logic: 'or', tag: ['a'], status: 'done' }, rows, 'status'), { open: 2, done: 2 });
});
test('filtersToQuerySpec：下推条件映射（eq/in/like/notLike/between/gte/lte/isEmpty/isNotEmpty + queryField）', () => {
    assert.deepEqual(filtersToQuerySpec(fields, {}), {});
    assert.deepEqual(filtersToQuerySpec(fields, { status: 'open', tag: ['a', 'b'], starred: true }), {
        filters: [
            { field: 'status', op: 'eq', value: 'open' },
            { field: 'tag', op: 'in', value: ['a', 'b'] },
            { field: 'starred', op: 'eq', value: true },
        ],
    });
    assert.deepEqual(filtersToQuerySpec(fields, { note: { op: 'contains', value: '铜线' }, amount: { op: 'between', from: '10', to: '30' } }), {
        filters: [
            { field: 'amount', op: 'between', value: [10, 30] },
            { field: 'note', op: 'like', value: '铜线' },
        ],
    });
    assert.deepEqual(filtersToQuerySpec(fields, { __logic: 'or', note: { op: 'notContains', value: '墙' }, amount: { op: 'between', to: '20' } }), {
        orFilters: [
            { field: 'amount', op: 'lte', value: 20 },
            { field: 'note', op: 'notLike', value: '墙' },
        ],
    });
    assert.deepEqual(filtersToQuerySpec(fields, { note: { op: 'isEmpty' }, amount: { op: 'isNotEmpty' } }), {
        filters: [
            { field: 'amount', op: 'isNotEmpty' },
            { field: 'note', op: 'isEmpty' },
        ],
    });
    const custom = [{ key: 'status', label: '状态', kind: 'multi', queryField: 'statusName', valueOf: (row) => row.status }];
    assert.deepEqual(filtersToQuerySpec(custom, { status: ['open'] }), { filters: [{ field: 'statusName', op: 'in', value: ['open'] }] });
});
test('客户端匹配与服务端下推同语义：rowMatchesFilters === matchesSpec / runQueryInMemory', () => {
    const cases = [
        { status: 'open' },
        { tag: ['a', 'b'] },
        { status: 'open', tag: ['b'] },
        { starred: true },
        { note: { op: 'contains', value: '铜线' } },
        { note: { op: 'notContains', value: '铜线' } },
        { amount: { op: 'between', from: '20', to: '50' } },
        { amount: { op: 'between', from: '20' } },
        { amount: { op: 'between', to: '20' } },
        { note: { op: 'isEmpty' } },
        { note: { op: 'isNotEmpty' } },
        { status: { op: 'isNot', value: 'done' } },
        { __logic: 'or', status: 'open', starred: true },
        { __logic: 'or', tag: ['a'], amount: { op: 'between', from: '40', to: '50' } },
    ];
    for (const values of cases) {
        const query = filtersToQuerySpec(fields, values);
        const client = rows.filter((row) => rowMatchesFilters(fields, values, row)).map((row) => row.id);
        const server = rows.filter((row) => matchesSpec(row, query)).map((row) => row.id);
        const memory = runQueryInMemory(rows.map((row) => ({ ...row })), query).rows.map((row) => row.id);
        assert.deepEqual(client, server, `客户端/服务端语义不一致：${JSON.stringify(values)}`);
        assert.deepEqual(client, memory, `客户端/内存查询语义不一致：${JSON.stringify(values)}`);
    }
});
test('rowMatchesFilters：select 缺省按行同名字段比对，toggle 缺 match 时恒真', () => {
    const plain = [{ key: 'status', label: '状态', kind: 'select', options: [] }, { key: 'flag', label: '标记', kind: 'toggle' }];
    assert.deepEqual(rows.filter((r) => rowMatchesFilters(plain, { status: 'done', flag: true }, r)).map((r) => r.name), ['二']);
});
