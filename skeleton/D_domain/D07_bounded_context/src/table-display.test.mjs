import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTableDisplay } from './table-display.mjs';
test('卡片显示模式：没有卡片声明时即使配置 cards 也回表格', () => {
    assert.equal(resolveTableDisplay('cards', false), 'table');
});
test('卡片显示模式：卡片是显式配置，默认表格', () => {
    assert.equal(resolveTableDisplay('table', true), 'table');
    assert.equal(resolveTableDisplay('table', false), 'table');
    assert.equal(resolveTableDisplay('cards', true), 'cards');
});
