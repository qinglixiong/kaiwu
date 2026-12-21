/** 关系层：元组校验、直接关系、用户组展开、环与深度保护、反查。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildIndex, hasRelation, isValidTuple, listObjects } from './relations.mjs';
const tuples = [
    { user: 'user:u1', relation: 'member', object: 'project:p1' },
    { user: 'user:u2', relation: 'member', object: 'project:p1' },
    { user: 'user:u1', relation: 'owner', object: 'document:d1' },
    { user: 'group:g1#member', relation: 'member', object: 'project:p2' },
    { user: 'user:u3', relation: 'member', object: 'group:g1' },
];
test('元组校验：形状必须 类型:标识', () => {
    assert.equal(isValidTuple({ user: 'user:u1', relation: 'member', object: 'project:p1' }), true);
    assert.equal(isValidTuple({ user: 'user:u1#member', relation: 'member', object: 'project:p1' }), true, 'userset 允许');
    assert.equal(isValidTuple({ user: 'u1', relation: 'member', object: 'project:p1' }), false);
    assert.equal(isValidTuple({ user: 'user:u1', relation: 'Member', object: 'project:p1' }), false);
    assert.equal(isValidTuple({ user: 'user:u1', relation: 'member', object: 'project:' }), false);
});
test('直接关系：命中与不命中', () => {
    const index = buildIndex(tuples);
    assert.equal(hasRelation(index, 'user:u1', 'member', 'project:p1'), true);
    assert.equal(hasRelation(index, 'user:u9', 'member', 'project:p1'), false);
    assert.equal(hasRelation(index, 'user:u1', 'owner', 'project:p1'), false);
});
test('用户组展开：组员继承组的关系，深度受限', () => {
    const index = buildIndex(tuples);
    assert.equal(hasRelation(index, 'user:u3', 'member', 'project:p2'), true);
    assert.equal(hasRelation(index, 'user:u3', 'member', 'project:p2', { depth: 0 }), false, 'depth=0 不展开');
});
test('环形关系不会无限递归', () => {
    const cyclic = [
        { user: 'group:g1#member', relation: 'member', object: 'group:g2' },
        { user: 'group:g2#member', relation: 'member', object: 'group:g1' },
        { user: 'user:u1', relation: 'member', object: 'group:g1' },
    ];
    assert.equal(hasRelation(cyclic, 'user:u9', 'member', 'group:g1', { depth: 5 }), false);
    assert.equal(hasRelation(cyclic, 'user:u1', 'member', 'group:g1', { depth: 5 }), true);
});
test('反查：列出某主体能看到的对象 id，按 id 排序且只含目标类型', () => {
    const index = buildIndex(tuples);
    assert.deepEqual(listObjects(index, 'user:u1', 'member', 'project'), ['p1']);
    assert.deepEqual(listObjects(index, 'user:u3', 'member', 'project'), ['p2']);
    assert.deepEqual(listObjects(index, 'user:u2', 'member', 'project'), ['p1']);
    assert.deepEqual(listObjects(index, 'user:u9', 'member', 'project'), []);
    assert.deepEqual(listObjects(index, 'user:u1', 'owner', 'document'), ['d1']);
});
test('脏元组被忽略，不影响索引', () => {
    const dirty = [...tuples, { user: 'u1', relation: 'member', object: 'project:p3' }];
    const index = buildIndex(dirty);
    assert.deepEqual(listObjects(index, 'user:u1', 'member', 'project'), ['p1']);
});
