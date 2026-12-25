/**
 * C04 任务调度与后台作业层 · 最小调度器（纯编排，副作用经端口）。
 *
 * 职责：登记作业、按间隔/cron 到期触发、失败重试退避、写运行记录；不直接访问数据库、
 * 框架或定时器，时间由注入时钟端口提供，持久化由注入记录端口承担。
 *
 * 作业定义：
 *   {
 *     name: string,
 *     schedule: { intervalMs: number } | { cron: string },
 *     handler: (ctx: { name, runId, clock, scheduledAt, manual }) => Promise<unknown> | unknown,
 *     retry?: { maxAttempts?: number, backoffMs?: number },
 *   }
 *
 * 驱动方式：调用方按运行时节拍调用 `tick()`（或显式 `runNow(name)`）；调度器自身不启定时器、
 * 不睡眠，重试退避只登记下次到期时刻，由后续 tick 推进。
 */
import { matchesCron } from './cron.mjs';
import { createMemoryRecordPort } from './records.mjs';

const RETRY_DEFAULTS = Object.freeze({ maxAttempts: 1, backoffMs: 0 });
const MINUTE_MS = 60_000;

function resolveSchedule(schedule, clock) {
  if (!schedule || typeof schedule !== 'object') {
    throw new TypeError('schedule 必须是 { intervalMs } 或 { cron }');
  }
  if (Number.isSafeInteger(schedule.intervalMs)) {
    if (schedule.intervalMs <= 0) throw new TypeError('intervalMs 必须为正整数毫秒');
    return { type: 'interval', intervalMs: schedule.intervalMs };
  }
  if (typeof schedule.cron === 'string') {
    matchesCron(schedule.cron, clock.now()); // 登记期校验表达式合法
    return { type: 'cron', cron: schedule.cron };
  }
  throw new TypeError('schedule 必须声明 intervalMs 或 cron');
}

function nextDueAt(schedule, now) {
  return schedule.type === 'interval' ? now + schedule.intervalMs : now + MINUTE_MS;
}

function addEntry(def, clock, entries) {
  if (!def || typeof def.name !== 'string' || !def.name) throw new TypeError('作业必须提供非空 name');
  if (entries.has(def.name)) throw new Error(`作业重复登记：${def.name}`);
  if (typeof def.handler !== 'function') throw new TypeError(`作业 ${def.name} 必须提供 handler`);
  const retry = def.retry ?? {};
  if (retry.maxAttempts !== undefined && (!Number.isSafeInteger(retry.maxAttempts) || retry.maxAttempts < 1)) {
    throw new TypeError(`作业 ${def.name} 的 retry.maxAttempts 必须是 ≥1 的整数`);
  }
  if (retry.backoffMs !== undefined && (!Number.isSafeInteger(retry.backoffMs) || retry.backoffMs < 0)) {
    throw new TypeError(`作业 ${def.name} 的 retry.backoffMs 必须是非负整数`);
  }
  const schedule = resolveSchedule(def.schedule, clock);
  entries.set(def.name, {
    def,
    schedule,
    state: 'idle',
    attempts: 0,
    nextRunAt: clock.now(),
    lastFiredAt: null,
  });
}

function isJobDue(entry, now) {
  if (entry.schedule.type === 'cron') {
    return matchesCron(entry.schedule.cron, now)
      && now - (entry.lastFiredAt ?? Number.NEGATIVE_INFINITY) >= MINUTE_MS;
  }
  return entry.nextRunAt <= now;
}

async function executeJob(entry, deps, { manual = false, scheduledAt } = {}) {
  const { clock, recordPort } = deps;
  const now = clock.now();
  entry.state = 'running';
  const retry = { ...RETRY_DEFAULTS, ...(entry.def.retry ?? {}) };
  const runId = `${entry.def.name}#${now}#${entry.attempts + 1}`;
  const startedAt = now;
  try {
    await entry.def.handler({ name: entry.def.name, runId, clock, scheduledAt, manual });
    entry.attempts = 0;
    recordPort.add({
      jobName: entry.def.name,
      runId,
      scheduledAt,
      startedAt,
      finishedAt: clock.now(),
      outcome: 'success',
      attempts: 1,
    });
    entry.lastFiredAt = now;
    entry.nextRunAt = nextDueAt(entry.schedule, now);
    entry.state = 'idle';
  } catch (error) {
    entry.attempts += 1;
    const exhausted = entry.attempts >= retry.maxAttempts;
    recordPort.add({
      jobName: entry.def.name,
      runId,
      scheduledAt,
      startedAt,
      finishedAt: clock.now(),
      outcome: exhausted ? 'failure' : 'retry',
      attempts: entry.attempts,
      error: String(error?.message ?? error),
    });
    if (exhausted) {
      entry.attempts = 0;
      entry.state = 'idle';
      entry.nextRunAt = nextDueAt(entry.schedule, now);
    } else {
      entry.state = 'waiting';
      entry.nextRunAt = now + retry.backoffMs;
    }
  }
}

/**
 * 创建调度器。
 * @param {{ clock: { now(): number }, records?: object, jobs?: object[] }} deps
 * @returns {object} 调度器门面
 */
export function createScheduler({ clock, records, jobs = [] } = {}) {
  if (!clock || typeof clock.now !== 'function') {
    throw new TypeError('调度器必须注入时钟端口 clock.now()');
  }
  const recordPort = records ?? createMemoryRecordPort();
  const entries = new Map();
  const deps = { clock, recordPort };

  for (const job of jobs) addEntry(job, clock, entries);

  async function tick() {
    const now = clock.now();
    for (const entry of entries.values()) {
      if (entry.state === 'running') continue;
      if (isJobDue(entry, now)) await executeJob(entry, deps, { scheduledAt: entry.nextRunAt });
    }
  }

  async function runNow(name) {
    const entry = entries.get(name);
    if (!entry) throw new Error(`未知作业：${name}`);
    await executeJob(entry, deps, { manual: true, scheduledAt: clock.now() });
  }

  return Object.freeze({
    register: (def) => addEntry(def, clock, entries),
    tick,
    runNow,
    listRuns: (name) => recordPort.list(name),
    listJobs: () => [...entries.keys()],
    statusOf: (name) => entries.get(name)?.state,
  });
}
