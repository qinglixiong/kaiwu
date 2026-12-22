/**
 * 外壳槽位模型：排序稳定、同 id 覆盖、注销只删自己。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderSlot, removeSlot, upsertSlot } from './slots.mjs';
const render = () => null;
const items = [
    { id: 'b', slot: 'topbar.end', order: 0, render },
    { id: 'a', slot: 'topbar.end', order: 0, render },
    { id: 'late', slot: 'topbar.end', order: 10, render },
    { id: 'other', slot: 'tabs.leading', render },
];
test('槽位内按 order + id 稳定排序，不串槽', () => {
    assert.deepEqual(orderSlot(items, 'topbar.end').map((item) => item.id), ['a', 'b', 'late']);
    assert.deepEqual(orderSlot(items, 'tabs.leading').map((item) => item.id), ['other']);
});
test('同 id 覆盖，不增加重复项', () => {
    const next = upsertSlot(items, { id: 'b', slot: 'topbar.end', order: -1, render });
    assert.equal(next.filter((item) => item.id === 'b').length, 1);
    assert.deepEqual(orderSlot(next, 'topbar.end').map((item) => item.id), ['b', 'a', 'late']);
});
test('注销只删指定 id', () => {
    const next = removeSlot(items, 'a');
    assert.deepEqual(next.map((item) => item.id).sort(), ['b', 'late', 'other']);
    assert.equal(removeSlot(next, 'missing').length, next.length);
});
