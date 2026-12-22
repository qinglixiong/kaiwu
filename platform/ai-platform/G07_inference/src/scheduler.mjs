/**
 * G07 模型托管与推理层 · 推理调度器（优先级队列 + 并发上限 + 排队上限 + 截止时间 + 取消）
 * 权威来源：vLLM Architecture Overview（waiting/running 队列、FCFS/Priority 调度策略）；PagedAttention 论文 4.5 Scheduling and Preemption。
 * 说明：runner 注入（可接 G03 模型网关 / vLLM HTTP 服务 / 本地推理进程），本层只负责排队、并发控制、超时与生命周期。
 * 调度顺序：priority 大者先；同 priority 按提交顺序（seq 升序，FCFS）；deadline 从提交时刻起算（相对毫秒）。
 */
import { InferenceError } from './errors.mjs';
import { createModelRegistry } from './model-registry.mjs';

const TERMINAL = new Set(['succeeded', 'failed', 'cancelled']);

/**
 * @param {{
 *   models?: ReturnType<typeof createModelRegistry>,
 *   runner: (ctx: { id: string, model: object, input: string, maxTokens?: number, promptTokens?: number, metadata: object, signal: AbortSignal, scheduledAt: number }) => any,
 *   maxConcurrent?: number,
 *   maxQueue?: number,
 *   now?: () => number,
 *   idPrefix?: string,
 * }} config
 */
export function createInferenceScheduler({ models, runner, maxConcurrent = 2, maxQueue = 16, now = Date.now, idPrefix = 'job' } = {}) {
  if (!runner || typeof runner !== 'function') throw new InferenceError('INVALID_ARGUMENT', 'scheduler 需要 runner 函数');
  if (!Number.isInteger(maxConcurrent) || maxConcurrent < 1) throw new InferenceError('INVALID_ARGUMENT', `maxConcurrent 必须是正整数：${String(maxConcurrent)}`);
  if (!Number.isInteger(maxQueue) || maxQueue < 0) throw new InferenceError('INVALID_ARGUMENT', `maxQueue 必须是非负整数：${String(maxQueue)}`);
  if (typeof now !== 'function') throw new InferenceError('INVALID_ARGUMENT', 'now 必须是函数');
  const registry = models ?? createModelRegistry();
  if (typeof registry.resolve !== 'function') throw new InferenceError('INVALID_ARGUMENT', 'models 必须是模型注册表');

  const jobs = new Map();
  let queue = [];
  let running = 0;
  let seq = 0;
  const waiters = new Map(); // id → resolver[]
  const idleWaiters = [];

  function snapshot(job) {
    return {
      id: job.id,
      model: job.model,
      input: job.input,
      maxTokens: job.maxTokens,
      promptTokens: job.promptTokens,
      priority: job.priority,
      metadata: structuredClone(job.metadata),
      status: job.status,
      submittedAt: job.submittedAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      deadlineAt: job.deadlineAt,
      result: job.result,
      error: job.error,
      aborted: job.aborted,
    };
  }

  function resolveWaiters(job) {
    const list = waiters.get(job.id);
    if (!list) return;
    waiters.delete(job.id);
    const snap = snapshot(job);
    for (const fn of list) fn(snap);
  }

  function checkIdle() {
    if (running === 0 && queue.filter((j) => j.status === 'queued').length === 0) {
      while (idleWaiters.length > 0) idleWaiters.shift()();
    }
  }

  function settle(job, status, patch, { decrementRunning = false } = {}) {
    if (job.settled) return false;
    job.settled = true;
    if (decrementRunning) running -= 1;
    if (job.timer) {
      clearTimeout(job.timer);
      job.timer = undefined;
    }
    job.controller = undefined;
    job.status = status;
    job.finishedAt = now();
    Object.assign(job, patch);
    queue = queue.filter((j) => j !== job);
    resolveWaiters(job);
    pump();
    checkIdle();
    return true;
  }

  function startJob(job) {
    job.status = 'running';
    job.startedAt = now();
    const controller = new AbortController();
    job.controller = controller;
    running += 1;

    const deadlinePatch = { error: { code: 'DEADLINE_EXCEEDED', message: `任务 ${job.id} 超过截止时间（${job.deadlineAt - job.submittedAt}ms）` }, aborted: true };
    if (job.deadlineAt !== undefined) {
      const remaining = job.deadlineAt - job.startedAt;
      if (remaining <= 0) {
        settle(job, 'failed', deadlinePatch, { decrementRunning: true });
        return;
      }
      job.timer = setTimeout(() => {
        if (job.settled) return;
        controller.abort(new Error('DEADLINE_EXCEEDED'));
        settle(job, 'failed', deadlinePatch, { decrementRunning: true });
      }, remaining);
    }

    Promise.resolve()
      .then(() => runner({
        id: job.id,
        model: structuredClone(job.modelDef),
        input: job.input,
        ...(job.maxTokens !== undefined ? { maxTokens: job.maxTokens } : {}),
        ...(job.promptTokens !== undefined ? { promptTokens: job.promptTokens } : {}),
        metadata: structuredClone(job.metadata),
        signal: controller.signal,
        scheduledAt: job.startedAt,
      }))
      .then((result) => {
        if (job.settled) return;
        if (job.deadlineAt !== undefined && now() > job.deadlineAt) {
          settle(job, 'failed', deadlinePatch, { decrementRunning: true });
          return;
        }
        settle(job, 'succeeded', { result }, { decrementRunning: true });
      }, (err) => {
        if (job.settled) return;
        if (controller.signal.aborted) {
          settle(job, 'failed', deadlinePatch, { decrementRunning: true });
          return;
        }
        settle(job, 'failed', { error: { code: 'INFERENCE_FAILED', message: err?.message ?? String(err) } }, { decrementRunning: true });
      });
  }

  function pump() {
    while (running < maxConcurrent) {
      const queued = queue.filter((j) => j.status === 'queued');
      if (queued.length === 0) break;
      queued.sort((a, b) => b.priority - a.priority || a.seq - b.seq);
      const job = queued[0];
      queue = queue.filter((j) => j !== job);
      startJob(job);
    }
  }

  /** 提交推理任务；返回任务快照（含 id）。 */
  function submit(req = {}) {
    const { model, input, maxTokens, promptTokens, priority = 0, deadlineMs, metadata = {} } = req;
    if (typeof model !== 'string' || model.trim() === '') throw new InferenceError('INVALID_ARGUMENT', 'model 必须是非空字符串');
    if (typeof input !== 'string' || input.trim() === '') throw new InferenceError('INVALID_ARGUMENT', 'input 必须是非空字符串');
    if (typeof priority !== 'number' || !Number.isFinite(priority)) throw new InferenceError('INVALID_ARGUMENT', 'priority 必须是数值');
    if (deadlineMs !== undefined && (typeof deadlineMs !== 'number' || !Number.isFinite(deadlineMs) || deadlineMs <= 0)) {
      throw new InferenceError('INVALID_ARGUMENT', 'deadlineMs 必须是正数（相对毫秒）');
    }
    if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) throw new InferenceError('INVALID_ARGUMENT', 'metadata 必须是对象');
    if (maxTokens !== undefined && (!Number.isInteger(maxTokens) || maxTokens < 1)) throw new InferenceError('INVALID_ARGUMENT', 'maxTokens 必须是正整数');
    if (promptTokens !== undefined && (!Number.isInteger(promptTokens) || promptTokens < 0)) throw new InferenceError('INVALID_ARGUMENT', 'promptTokens 必须是非负整数');

    const modelDef = registry.resolve(model); // MODEL_NOT_FOUND / MODEL_NOT_AVAILABLE
    if (maxTokens !== undefined && maxTokens > modelDef.maxOutputTokens) {
      throw new InferenceError('INVALID_ARGUMENT', `maxTokens ${maxTokens} 超过模型 ${model} 的输出上限 ${modelDef.maxOutputTokens}`);
    }
    if (promptTokens !== undefined) {
      const needed = promptTokens + (maxTokens ?? modelDef.maxOutputTokens);
      if (needed > modelDef.contextWindow) {
        throw new InferenceError('CONTEXT_TOO_LONG', `promptTokens ${promptTokens} + 输出预留 ${maxTokens ?? modelDef.maxOutputTokens} 超过上下文窗口 ${modelDef.contextWindow}`);
      }
    }
    if (running >= maxConcurrent && queue.filter((j) => j.status === 'queued').length >= maxQueue) {
      throw new InferenceError('QUEUE_FULL', `推理队列已满（排队上限 ${maxQueue}）`);
    }

    seq += 1;
    const submittedAt = now();
    const job = {
      id: `${idPrefix}-${seq}`,
      seq,
      model,
      modelDef,
      input,
      maxTokens,
      promptTokens,
      priority,
      metadata: structuredClone(metadata),
      status: 'queued',
      submittedAt,
      startedAt: undefined,
      finishedAt: undefined,
      deadlineAt: deadlineMs !== undefined ? submittedAt + deadlineMs : undefined,
      result: undefined,
      error: undefined,
      aborted: false,
      settled: false,
      controller: undefined,
      timer: undefined,
    };
    jobs.set(job.id, job);
    queue.push(job);
    pump();
    return snapshot(job);
  }

  function requireJob(id) {
    const job = jobs.get(id);
    if (!job) throw new InferenceError('JOB_NOT_FOUND', `任务不存在：${String(id)}`);
    return job;
  }

  /** 等待任务进入终态（succeeded/failed/cancelled）并返回快照。 */
  function wait(id) {
    const job = requireJob(id);
    if (TERMINAL.has(job.status)) return Promise.resolve(snapshot(job));
    return new Promise((resolve) => {
      const list = waiters.get(id) ?? [];
      list.push(resolve);
      waiters.set(id, list);
    });
  }

  /** 等所有任务结束且队列清空。 */
  function waitIdle() {
    checkIdle();
    if (running === 0 && queue.filter((j) => j.status === 'queued').length === 0) return Promise.resolve(true);
    return new Promise((resolve) => idleWaiters.push(() => resolve(true)));
  }

  /** 取消排队中或运行中的任务；终态任务返回 false。 */
  function cancel(id) {
    const job = requireJob(id);
    if (TERMINAL.has(job.status)) return false;
    if (job.status === 'queued') {
      settle(job, 'cancelled', {});
      return true;
    }
    job.controller?.abort(new Error('CANCELLED'));
    settle(job, 'cancelled', {}, { decrementRunning: true });
    return true;
  }

  function get(id) {
    const job = jobs.get(id);
    return job ? snapshot(job) : null;
  }

  function stats() {
    const counts = { queued: 0, running: 0, succeeded: 0, failed: 0, cancelled: 0, total: jobs.size };
    for (const job of jobs.values()) counts[job.status] += 1;
    return { ...counts, maxConcurrent, maxQueue };
  }

  return Object.freeze({ submit, wait, waitIdle, cancel, get, stats, models: registry });
}
