import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { backupData, restoreData, verifySnapshot, listSnapshots } from '../ops-snapshot.mjs';

test('ops-snapshot：备份→篡改→恢复→回滚点可用', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-ops-snapshot-'));
  const dataDir = path.join(tmp, 'data');
  const backupsRoot = path.join(tmp, 'backups');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'storefront.json'), '{"orders":[{"id":"ord-1","status":"已支付"}]}\n');
    fs.mkdirSync(path.join(dataDir, 'nested'), { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'nested/extra.txt'), 'v1\n');

    const backup = backupData({ dataDir, backupsRoot, label: 'drill', now: new Date('2026-12-25T01:00:00Z') });
    assert.equal(verifySnapshot(backup.snapshotDir).ok, true);
    assert.equal(backup.manifest.files.length, 2);

    fs.writeFileSync(path.join(dataDir, 'storefront.json'), '{"orders":[]}\n');
    fs.rmSync(path.join(dataDir, 'nested'), { recursive: true, force: true });

    const restored = restoreData({ dataDir, snapshotDir: backup.snapshotDir, now: new Date('2026-12-25T02:00:00Z') });
    assert.equal(fs.readFileSync(path.join(dataDir, 'storefront.json'), 'utf8'), '{"orders":[{"id":"ord-1","status":"已支付"}]}\n');
    assert.equal(fs.readFileSync(path.join(dataDir, 'nested/extra.txt'), 'utf8'), 'v1\n');
    assert.ok(restored.rollbackDir && fs.existsSync(path.join(restored.rollbackDir, 'data/storefront.json')));

    // 用恢复前自动留的回滚点回到篡改后的状态
    restoreData({ dataDir, snapshotDir: restored.rollbackDir, now: new Date('2026-12-25T03:00:00Z') });
    assert.equal(fs.readFileSync(path.join(dataDir, 'storefront.json'), 'utf8'), '{"orders":[]}\n');
    assert.ok(listSnapshots(backupsRoot).length >= 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('ops-snapshot：快照损坏会拒绝恢复', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-ops-snapshot-bad-'));
  const dataDir = path.join(tmp, 'data');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.writeFileSync(path.join(dataDir, 'a.json'), '{"ok":true}\n');
    const backup = backupData({ dataDir, backupsRoot: path.join(tmp, 'backups'), label: 'bad' });
    fs.writeFileSync(path.join(backup.snapshotDir, 'data/a.json'), 'tampered\n');
    assert.equal(verifySnapshot(backup.snapshotDir).ok, false);
    assert.throws(() => restoreData({ dataDir, snapshotDir: backup.snapshotDir }), /快照校验失败/);
    assert.equal(fs.readFileSync(path.join(dataDir, 'a.json'), 'utf8'), '{"ok":true}\n');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});