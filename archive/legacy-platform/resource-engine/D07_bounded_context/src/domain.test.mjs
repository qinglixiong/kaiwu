/**
 * 纯领域逻辑测试：状态机 + 权限 + 分页。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canTransition, assertTransition } from './state-machine.mjs';
import { permissionGranted, canAny, canAll } from './permission.mjs';
import { paginateOffset, paginateCursor } from './pagination.mjs';
test('状态机：合法迁移放行、非法迁移拒绝', () => {
    const transitions = {
        draft: ['published'],
        published: ['archived'],
        archived: [],
    };
    assert.equal(canTransition(transitions, 'draft', 'published'), true);
    assert.equal(canTransition(transitions, 'draft', 'archived'), false);
    assert.equal(canTransition(transitions, 'archived', 'published'), false);
    assert.equal(canTransition(transitions, 'published', 'published'), true);
    assert.throws(() => assertTransition(transitions, 'archived', 'published'));
});
test('权限：* 与 模块:* 通配，默认拒绝', () => {
    assert.equal(permissionGranted(['*'], 'anything:do'), true);
    assert.equal(permissionGranted(['todo:*'], 'todo:create'), true);
    assert.equal(permissionGranted(['todo:create'], 'todo:create'), true);
    assert.equal(permissionGranted(['todo:create'], 'todo:delete'), false);
    assert.equal(permissionGranted([], 'todo:create'), false);
    assert.equal(canAny(['todo:create', 'todo:delete'], ['todo:delete']), true);
    assert.equal(canAll(['todo:create', 'todo:delete'], ['todo:delete', 'todo:create']), true);
    assert.equal(canAll(['todo:create'], ['todo:delete', 'todo:create']), false);
});
test('分页：偏移与游标', () => {
    const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e' }];
    assert.deepEqual(paginateOffset(rows, 0, 2), [{ id: 'a' }, { id: 'b' }]);
    assert.deepEqual(paginateOffset(rows, 2, 2), [{ id: 'c' }, { id: 'd' }]);
    const p1 = paginateCursor(rows, (r) => r.id, undefined, 2);
    assert.deepEqual(p1.rows, [{ id: 'a' }, { id: 'b' }]);
    assert.equal(p1.nextCursor, 'b');
    const p2 = paginateCursor(rows, (r) => r.id, p1.nextCursor, 2);
    assert.deepEqual(p2.rows, [{ id: 'c' }, { id: 'd' }]);
    assert.equal(p2.nextCursor, 'd');
    const p3 = paginateCursor(rows, (r) => r.id, p2.nextCursor, 2);
    assert.deepEqual(p3.rows, [{ id: 'e' }]);
    assert.equal(p3.nextCursor, undefined);
});
