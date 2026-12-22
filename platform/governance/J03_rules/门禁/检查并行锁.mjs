#!/usr/bin/env node
// R-GOV-23 并行锁与占用租约（文件/目录级互斥）
//   - 锁文件：仓库根 `.local/parallel/locks/<lock_id>.lock`（JSON，schema parallel-lock/1，不入库）
//   - 规则：原子获取（O_CREAT|O_EXCL）；租约字段 heartbeat_at/expires_at；过期且持锁 pid 不存活 → 可回收；
//     过期但持锁进程仍存活 → 报 LOCK_EXPIRED_LIVE_PID；未过期 → 占用有效，冲突方须等待或改用互不重叠范围。
//   - 默认只读巡检；`--reap` 回收过期且 pid 不存活的锁。无锁目录/空目录时通过。
// 用法：node governance/J03_rules/门禁/检查并行锁.mjs [--reap|--self-test]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { LOCK_SCHEMA, validateLock, readJsonSafe } from './lib/parallel.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.resolve(platformRoot, '..');
const locksDir = path.join(repoRoot, '.local/parallel/locks');

export function isPidAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try { process.kill(n, 0); return true; } catch (e) { return e && e.code === 'EPERM'; }
}

/** 原子获取锁：已存在则抛 EEXIST（不覆盖他人锁）。 */
export function acquireLock(lockId, payload, dir = locksDir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${lockId}.lock`);
  const body = JSON.stringify({ schema: LOCK_SCHEMA, lock_id: lockId, ...payload }, null, 2);
  const fd = fs.openSync(file, 'wx');
  try { fs.writeSync(fd, body); } finally { fs.closeSync(fd); }
  return file;
}

export function inspectLocks(dir, nowMs = Date.now()) {
  const errs = [];
  const stale = [];
  if (!fs.existsSync(dir)) return { errs, stale, count: 0 };
  const files = fs.readdirSync(dir).filter((n) => n.endsWith('.lock')).sort();
  for (const n of files) {
    const f = path.join(dir, n);
    const r = readJsonSafe(f);
    if (!r.ok) { errs.push(`${n}: JSON 解析失败（${r.error}）`); continue; }
    const v = validateLock(r.value, nowMs, n);
    const expired = v.some((e) => e.includes('LOCK_EXPIRED'));
    if (expired) {
      const alive = r.value.pid !== undefined ? isPidAlive(r.value.pid) : false;
      if (alive) errs.push(`${n}: LOCK_EXPIRED_LIVE_PID（租约过期但 pid ${r.value.pid} 仍存活，须先续约或确认释放）`);
      else { stale.push(f); errs.push(`${n}: LOCK_STALE（租约过期且持锁进程不存活，可回收：--reap）`); }
    }
    for (const e of v) if (!e.includes('LOCK_EXPIRED')) errs.push(e);
  }
  return { errs, stale, count: files.length };
}

function selfTest() {
  const errs = [];
  const ok = (cond, msg) => { if (!cond) errs.push(msg); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kw-lock-'));
  try {
    const now = Date.now();
    const iso = (ms) => new Date(ms).toISOString();
    const payload = {
      owner: { session_id: 's', agent_id: 'a', claim_id: 'c' }, branch: 'wave1/x', worktree: '/w',
      paths: ['platform/a/**'], pid: process.pid, acquired_at: iso(now), heartbeat_at: iso(now), expires_at: iso(now + 60_000),
    };
    acquireLock('t1', payload, tmp);
    let dup = false;
    try { acquireLock('t1', payload, tmp); } catch (e) { dup = e.code === 'EEXIST'; }
    ok(dup, '重复获取同一锁必须 EEXIST（原子互斥）');
    ok(inspectLocks(tmp, now).errs.length === 0, '有效锁不应报错');
    // 过期 + 死 pid → STALE
    const dead = { ...payload, pid: 999999, heartbeat_at: iso(now - 120_000), expires_at: iso(now - 60_000) };
    fs.writeFileSync(path.join(tmp, 't2.lock'), JSON.stringify({ schema: LOCK_SCHEMA, lock_id: 't2', ...dead }));
    const r1 = inspectLocks(tmp, now);
    ok(r1.stale.length === 1 && r1.errs.some((e) => e.includes('LOCK_STALE')), '过期死锁应报 LOCK_STALE');
    // 过期 + 活 pid → LIVE_PID
    const live = { ...payload, pid: process.pid, heartbeat_at: iso(now - 120_000), expires_at: iso(now - 60_000) };
    fs.writeFileSync(path.join(tmp, 't3.lock'), JSON.stringify({ schema: LOCK_SCHEMA, lock_id: 't3', ...live }));
    const r2 = inspectLocks(tmp, now);
    ok(r2.errs.some((e) => e.includes('LOCK_EXPIRED_LIVE_PID')), '过期活锁应报 LOCK_EXPIRED_LIVE_PID');
    ok(validateLock({ schema: LOCK_SCHEMA, lock_id: 'x' }, now, 'x').length >= 5, '缺字段锁应报错');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  if (errs.length) { console.error('✗ 检查并行锁 --self-test 失败：'); for (const e of errs) console.error(' - ' + e); process.exit(1); }
  console.log('✓ 检查并行锁 --self-test 通过（原子互斥/有效锁/过期死锁/过期活锁/缺字段 5 例）');
}

if (process.argv.includes('--self-test')) { selfTest(); process.exit(0); }

const reap = process.argv.includes('--reap');
const r = inspectLocks(locksDir);
if (reap) {
  for (const f of r.stale) { fs.rmSync(f, { force: true }); console.log(`· 已回收过期锁：${path.basename(f)}`); }
  if (r.stale.length) process.exit(0);
}
if (!r.count) {
  console.log('✓ R-GOV-23 并行锁：无活动锁（.local/parallel/locks 为空），跳过');
  process.exit(0);
}
if (r.errs.length) {
  console.error('✗ R-GOV-23 并行锁巡检未通过：');
  for (const e of r.errs) console.error(' - ' + e);
  process.exit(1);
}
console.log(`✓ R-GOV-23 并行锁：${r.count} 把锁均有效`);
