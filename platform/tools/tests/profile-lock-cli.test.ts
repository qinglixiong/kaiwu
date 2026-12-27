/**
 * Profile Lock CLI 进程级写入安全：被拒绝的操作不得污染磁盘。
 *
 * 纯函数测试证明不了这一点——真正写文件的是 CLI。这里每个用例都用真实子进程
 * （`node platform/tools/profile-lock.ts --root <临时仓库>`），并在操作前后比对
 * Lock 文件 SHA-256；操作失败时摘要必须完全不变（或文件仍不存在）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSandbox, lockFingerprint, removeProfile, runCli, writeProfile } from './profile-lock-sandbox.ts';

test('CLI --update：语义变化但 version 未升级时退出非零，Lock 字节不变', () => {
  const sandbox = createSandbox({ demo: {} });
  try {
    assert.equal(runCli(sandbox.root, ['--update']).status, 0, '首次 --update 应成功建立快照');
    const before = lockFingerprint(sandbox.lockPath);
    assert.notEqual(before, 'absent');

    writeProfile(sandbox, 'demo', { includeGate: false }); // 语义变化、版本不动
    const result = runCli(sandbox.root, ['--update']);
    assert.notEqual(result.status, 0, '必须拒绝');
    assert.match(result.stderr, /语义已变化但 version 未提升/);
    assert.equal(lockFingerprint(sandbox.lockPath), before, '拒绝过程中不得改写 Lock');
  } finally {
    sandbox.dispose();
  }
});

test('CLI --update：版本回退时退出非零，Lock 字节不变', () => {
  const sandbox = createSandbox({ demo: { version: '2.0.0' } });
  try {
    assert.equal(runCli(sandbox.root, ['--update']).status, 0);
    const before = lockFingerprint(sandbox.lockPath);

    writeProfile(sandbox, 'demo', { version: '1.9.0' });
    const result = runCli(sandbox.root, ['--update']);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /版本回退/);
    assert.equal(lockFingerprint(sandbox.lockPath), before);
  } finally {
    sandbox.dispose();
  }
});

test('CLI --update：合法升版写入新快照，且新快照可被 --check 接受', () => {
  const sandbox = createSandbox({ demo: {} });
  try {
    assert.equal(runCli(sandbox.root, ['--update']).status, 0);
    const before = lockFingerprint(sandbox.lockPath);

    writeProfile(sandbox, 'demo', { includeGate: false, version: '1.1.0' });
    const result = runCli(sandbox.root, ['--update']);
    assert.equal(result.status, 0, result.stderr);
    assert.notEqual(lockFingerprint(sandbox.lockPath), before, '合法升版必须刷新 Lock');

    const check = runCli(sandbox.root, ['--check']);
    assert.equal(check.status, 0, check.stderr);
    assert.match(check.stdout, /Profile Lock 一致：1 个 Profile/);
  } finally {
    sandbox.dispose();
  }
});

test('CLI --prune：只允许删除已不存在的 Profile，其余一律拒绝且不改盘', () => {
  const sandbox = createSandbox({ alpha: {}, beta: {} });
  try {
    assert.equal(runCli(sandbox.root, ['--update']).status, 0);
    const before = lockFingerprint(sandbox.lockPath);

    // 1) 仍然有效的 Profile 不许 prune
    const alive = runCli(sandbox.root, ['--prune', 'alpha']);
    assert.notEqual(alive.status, 0);
    assert.match(alive.stderr, /仍是有效 Profile/);
    assert.equal(lockFingerprint(sandbox.lockPath), before);

    // 2) Lock 中不存在的 id 不许 prune
    const unknown = runCli(sandbox.root, ['--prune', 'ghost']);
    assert.notEqual(unknown.status, 0);
    assert.match(unknown.stderr, /不在 Lock 中/);
    assert.equal(lockFingerprint(sandbox.lockPath), before);

    // 3) 缺少 id 参数
    const noId = runCli(sandbox.root, ['--prune']);
    assert.notEqual(noId.status, 0);
    assert.match(noId.stderr, /需要至少一个 Profile id/);
    assert.equal(lockFingerprint(sandbox.lockPath), before);
  } finally {
    sandbox.dispose();
  }
});

test('CLI --prune：孤儿条目必须显式移除，--update 不得代劳；移除后 --check 反映剩余状态', () => {
  const sandbox = createSandbox({ alpha: {}, ghost: {} });
  try {
    assert.equal(runCli(sandbox.root, ['--update']).status, 0);
    removeProfile(sandbox, 'ghost'); // 身份删除：目录消失，Lock 里仍是孤儿
    const before = lockFingerprint(sandbox.lockPath);

    // 快照门先报孤儿
    const check = runCli(sandbox.root, ['--check']);
    assert.notEqual(check.status, 0);
    assert.match(check.stderr, /锁定的 Profile 已不存在/);
    assert.equal(lockFingerprint(sandbox.lockPath), before, '--check 只读，不得改写');

    // --update 不得静默丢弃
    const update = runCli(sandbox.root, ['--update']);
    assert.notEqual(update.status, 0);
    assert.match(update.stderr, /显式 run --prune ghost/);
    assert.equal(lockFingerprint(sandbox.lockPath), before);

    // 显式 prune 后才允许写入
    const prune = runCli(sandbox.root, ['--prune', 'ghost']);
    assert.equal(prune.status, 0, prune.stderr);
    assert.match(prune.stdout, /已从 Profile Lock 移除：ghost/);
    const after = runCli(sandbox.root, ['--check']);
    assert.equal(after.status, 0, after.stderr);
    assert.match(after.stdout, /1 个 Profile/, 'prune 后只剩 alpha');
  } finally {
    sandbox.dispose();
  }
});

test('CLI --check：语义漂移时退出非零并逐条报告，不写盘', () => {
  const sandbox = createSandbox({ alpha: {}, beta: {} });
  try {
    assert.equal(runCli(sandbox.root, ['--update']).status, 0);
    const before = lockFingerprint(sandbox.lockPath);

    writeProfile(sandbox, 'alpha', { kinds: ['alpha-renamed'] });
    writeProfile(sandbox, 'beta', { projectKind: 'service' });
    const check = runCli(sandbox.root, ['--check']);
    assert.notEqual(check.status, 0);
    assert.match(check.stderr, /2 项/);
    assert.match(check.stderr, /alpha：语义已变化但 version 未升级/);
    assert.match(check.stderr, /beta：语义已变化但 version 未升级/);
    assert.equal(lockFingerprint(sandbox.lockPath), before);
  } finally {
    sandbox.dispose();
  }
});

test('CLI 非法参数：退出码 2（用法错误），Lock 不存在也不被创建', () => {
  const sandbox = createSandbox({ demo: {} });
  try {
    const result = runCli(sandbox.root, ['--bogus']);
    assert.equal(result.status, 2, '未知参数应视为用法错误');
    assert.match(result.stdout, /Profile Lock —— Scaffold Profile 语义快照与版本门禁/);
    assert.equal(lockFingerprint(sandbox.lockPath), 'absent');
  } finally {
    sandbox.dispose();
  }
});

test('CLI --check：Lock 缺失时退出非零并提示 --update，不自动创建', () => {
  const sandbox = createSandbox({ demo: {} });
  try {
    const result = runCli(sandbox.root, ['--check']);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Profile Lock 不存在/);
    assert.equal(lockFingerprint(sandbox.lockPath), 'absent', '--check 不得自动生成 Lock');
  } finally {
    sandbox.dispose();
  }
});

test('CLI --root 缺参数：退出非零且不改盘', () => {
  const sandbox = createSandbox({ demo: {} });
  try {
    assert.equal(runCli(sandbox.root, ['--update']).status, 0);
    const before = lockFingerprint(sandbox.lockPath);
    // 直接用不带值的 --root 调用，验证参数解析本身拒绝
    const result = runCli(sandbox.root, ['--root']);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /--root 需要一个目录参数/);
    assert.equal(lockFingerprint(sandbox.lockPath), before);
  } finally {
    sandbox.dispose();
  }
});
