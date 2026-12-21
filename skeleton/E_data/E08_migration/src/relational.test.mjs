import test from 'node:test';
import assert from 'node:assert/strict';
import { RelationalSqlDataSource } from './relational.mjs';
const schema = {
    table: 'events',
    columns: [
        { field: 'projectId', col: 'project_id', type: 'TEXT', filter: true },
        { field: 'at', col: 'at', type: 'INTEGER', order: true },
    ],
};
function fakeSql(calls, rows) {
    return {
        async exec(text, params = []) {
            calls.push({ text, params });
            return rows;
        },
        async batch() { },
    };
}
test('关系源：可下推的 where/order + limit/offset 直接生成 SQL LIMIT/OFFSET', async () => {
    const calls = [];
    const sql = fakeSql(calls, [{ id: 'e1', project_id: 'p1', at: 10 }]);
    const ds = new RelationalSqlDataSource({ sql, schema });
    const page = await ds.list({ where: { projectId: 'p1' }, orderBy: { field: 'at', direction: 'desc' }, limit: 2, offset: 3 });
    assert.deepEqual(page.rows, [{ id: 'e1', projectId: 'p1', at: 10 }]);
    assert.equal(calls.length, 1);
    assert.match(calls[0].text, /WHERE project_id = \?/i);
    assert.match(calls[0].text, /ORDER BY at DESC/i);
    assert.match(calls[0].text, /LIMIT \? OFFSET \?/i);
    // 多取一行判断下一页，SQL 参数为 limit + 1
    assert.deepEqual(calls[0].params, ['p1', 3, 3]);
    assert.equal(page.nextCursor, undefined);
});
test('关系源：不可下推的排序仍走内存兜底且不分页下推', async () => {
    const calls = [];
    const sql = fakeSql(calls, [
        { id: 'b', project_id: 'p1', at: 1 },
        { id: 'a', project_id: 'p1', at: 2 },
    ]);
    const ds = new RelationalSqlDataSource({ sql, schema });
    const page = await ds.list({ where: { projectId: 'p1' }, orderBy: { field: 'projectId', direction: 'asc' }, limit: 1, offset: 1 });
    assert.equal(calls[0].text.includes('LIMIT'), false);
    assert.equal(page.rows.length, 1);
});
