import test from 'node:test';
import assert from 'node:assert/strict';
import { S31_SLOTS, s31SlotOf } from '#a10';

test('S31 A10 槽位：只新增槽位，不改壳体既有交互', () => {
  assert.equal(S31_SLOTS.length, 5);
  assert.deepEqual(S31_SLOTS.map((s) => s.id), ['locale-switcher', 'offline-banner', 'ai-assistant', 'approval-tray', 'tenant-console']);
  assert.equal(s31SlotOf('ai-assistant').region, 'drawer');
  assert.equal(s31SlotOf('tenant-console').region, 'content-main');
  assert.equal(s31SlotOf('missing'), null);
  for (const s of S31_SLOTS) { assert.ok(Object.isFrozen(s)); assert.ok(s.description); }
  assert.ok(Object.isFrozen(S31_SLOTS));
});
