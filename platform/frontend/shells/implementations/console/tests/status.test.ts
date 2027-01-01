import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deriveBottomStatus, maxLevel } from '../src/status.ts';
import type { BottomStatusInput } from '../src/status.ts';

const healthy: BottomStatusInput = {
  mode: 'local',
  runtime: { connection: 'online', lastSeenAt: '2026-12-27T10:00:00Z' },
  sync: { state: 'synced', lastSyncedAt: '2026-12-27T09:59:00Z' },
  tasks: { running: 0, failed: 0, pendingConfirmations: 0 },
};

describe('SHELL-05 Bottom 全局状态聚合', () => {
  it('正常状态：运行模式、Runtime、同步、任务四项，overall=normal', () => {
    const s = deriveBottomStatus(healthy);
    assert.deepEqual(s.items.map((i) => i.id), ['mode', 'runtime', 'sync', 'tasks']);
    assert.equal(s.overall, 'normal');
    for (const item of s.items) {
      assert.equal(typeof item.label, 'string');
      assert.ok(item.label.length > 0);
      assert.ok(item.iconId.length > 0);
      assert.ok(item.detail.length > 0);
    }
  });

  it('Runtime 离线是 warning 且标记 stale，不等同于同步状态', () => {
    const s = deriveBottomStatus({ ...healthy, runtime: { connection: 'offline', lastSeenAt: '2026-12-27T08:00:00Z' } });
    const runtime = s.items.find((i) => i.id === 'runtime')!;
    assert.equal(runtime.level, 'warning');
    assert.equal(runtime.stale, true);
    assert.equal(runtime.action, 'runtime.connect');
    assert.equal(s.items.find((i) => i.id === 'sync')!.level, 'normal');
    assert.equal(s.overall, 'warning');
  });

  it('同步冲突/排队/过期分别表达', () => {
    assert.equal(deriveBottomStatus({ ...healthy, sync: { state: 'conflict' } }).items.find((i) => i.id === 'sync')!.level, 'warning');
    const queued = deriveBottomStatus({ ...healthy, sync: { state: 'queued', pendingChanges: 3 } }).items.find((i) => i.id === 'sync')!;
    assert.equal(queued.level, 'attention');
    assert.match(queued.detail, /3 项待同步/);
    const stale = deriveBottomStatus({ ...healthy, sync: { state: 'stale', lastSyncedAt: '2026-12-26T09:00:00Z' } }).items.find((i) => i.id === 'sync')!;
    assert.equal(stale.level, 'warning');
    assert.equal(stale.stale, true);
  });

  it('任务失败 warning、待确认 attention、运行中正常展示', () => {
    const failed = deriveBottomStatus({ ...healthy, tasks: { running: 1, failed: 2, pendingConfirmations: 1 } });
    assert.equal(failed.items.find((i) => i.id === 'tasks')!.level, 'warning');
    const pending = deriveBottomStatus({ ...healthy, tasks: { running: 0, failed: 0, pendingConfirmations: 1 } });
    assert.equal(pending.items.find((i) => i.id === 'tasks')!.level, 'attention');
    const running = deriveBottomStatus({ ...healthy, tasks: { running: 2, failed: 0, pendingConfirmations: 0 } });
    const task = running.items.find((i) => i.id === 'tasks')!;
    assert.equal(task.level, 'normal');
    assert.match(task.detail, /2 个任务执行中/);
  });

  it('部署健康与安全事件提升 overall；安全事件为 critical', () => {
    const down = deriveBottomStatus({ ...healthy, health: { state: 'down' } });
    assert.equal(down.overall, 'critical');
    const degraded = deriveBottomStatus({ ...healthy, health: { state: 'degraded' } });
    assert.equal(degraded.overall, 'attention');
    const sec = deriveBottomStatus({ ...healthy, securityEvent: true });
    assert.equal(sec.overall, 'critical');
    assert.equal(sec.items.find((i) => i.id === 'security')!.level, 'critical');
  });

  it('状态级别取最大，不依赖颜色表达', () => {
    assert.equal(maxLevel('normal', 'attention'), 'attention');
    assert.equal(maxLevel('warning', 'critical'), 'critical');
    assert.equal(maxLevel('normal', 'normal'), 'normal');
    const s = deriveBottomStatus({ ...healthy, mode: 'hybrid', runtime: { connection: 'connecting' }, tasks: { running: 0, failed: 1, pendingConfirmations: 0 } });
    assert.equal(s.items.find((i) => i.id === 'mode')!.label, 'Hybrid');
    assert.equal(s.overall, 'warning');
  });
});
