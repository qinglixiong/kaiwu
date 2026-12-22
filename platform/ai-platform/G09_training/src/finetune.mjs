/**
 * G09 训练与微调层 · 微调任务管理（状态机 pending → running → succeeded | failed | cancelled）
 * 权威来源：OpenAI Fine-tuning jobs（queued → running → succeeded/failed/cancelled 生命周期）。
 * runner 注入：由真实训练后端（OpenAI fine-tuning API / 自建 LoRA 训练脚本 / GPU 托管平台）实现；本层负责校验、状态与取消。
 */
import { TrainingError } from './errors.mjs';
import { normalizeDataset } from './dataset.mjs';
import { validateHyperparams } from './hyperparams.mjs';

const TERMINAL = new Set(['succeeded', 'failed', 'cancelled']);
const MODEL_NAME_RE = /^[A-Za-z0-9_.:/-]{1,128}$/;

/**
 * @param {{
 *   runner: (ctx: { id: string, baseModel: string, train: any[], validation: any[], hyperparams: object, signal: AbortSignal, createdAt: number }) => any,
 *   now?: () => number,
 *   idPrefix?: string,
 * }} config
 */
function snapshotImpl(__ctx, job) {

    return {
      id: job.id,
      baseModel: job.baseModel,
      status: job.status,
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
      trainSize: job.train.length,
      validationSize: job.validation.length,
      hyperparams: { ...job.hyperparams },
      metrics: job.metrics === undefined ? undefined : structuredClone(job.metrics),
      error: job.error === undefined ? undefined : { ...job.error },
      aborted: job.aborted,
    };

}

function resolveWaitersImpl(__ctx, job) {
  const { waiters, snapshot, get } = __ctx;

    const list = waiters.get(job.id);
    if (!list) return;
    waiters.delete(job.id);
    const snap = snapshot(job);
    for (const fn of list) fn(snap);

}

function finishImpl(__ctx, job, status, patch, { aborted = false } = {}) {
  const { now, resolveWaiters } = __ctx;

    if (TERMINAL.has(job.status)) return false;
    job.status = status;
    job.finishedAt = now();
    if (aborted) job.aborted = true;
    Object.assign(job, patch);
    job.controller = undefined;
    resolveWaiters(job);
    return true;

}

function createImpl(__ctx, { baseModel, train, validation, hyperparams } = {}) {
  const { now, idPrefix, jobs, snapshot } = __ctx;

    if (typeof baseModel !== 'string' || !MODEL_NAME_RE.test(baseModel)) throw new TrainingError('INVALID_ARGUMENT', `baseModel 非法：${String(baseModel)}`);
    const normalizedTrain = normalizeDataset(train);
    const normalizedVal = validation === undefined ? [] : normalizeDataset(validation);
    const hp = validateHyperparams(hyperparams);
    __ctx.seq += 1;
    const job = {
      id: `${idPrefix}-${__ctx.seq}`,
      seq: __ctx.seq,
      baseModel,
      train: normalizedTrain,
      validation: normalizedVal,
      hyperparams: hp,
      status: 'pending',
      createdAt: now(),
      startedAt: undefined,
      finishedAt: undefined,
      metrics: undefined,
      error: undefined,
      aborted: false,
      controller: undefined,
    };
    jobs.set(job.id, job);
    return snapshot(job);

}

async function startImpl(__ctx, id) {
  const { runner, now, snapshot, finish, requireJob } = __ctx;

    const job = requireJob(id);
    if (job.status !== 'pending') throw new TrainingError('INVALID_STATE', `任务 ${id} 当前为 ${job.status}，只有 pending 可以启动`);
    job.status = 'running';
    job.startedAt = now();
    const controller = new AbortController();
    job.controller = controller;
    try {
      const metrics = await runner({
        id: job.id,
        baseModel: job.baseModel,
        train: structuredClone(job.train),
        validation: structuredClone(job.validation),
        hyperparams: { ...job.hyperparams },
        signal: controller.signal,
        createdAt: job.createdAt,
      });
      if (TERMINAL.has(job.status)) return snapshot(job); // 运行中被取消
      finish(job, 'succeeded', { metrics: metrics === undefined ? {} : structuredClone(metrics) });
    } catch (err) {
      if (TERMINAL.has(job.status)) return snapshot(job);
      finish(job, 'failed', { error: { code: 'TRAINING_FAILED', message: err?.message ?? String(err) } });
    }
    return snapshot(job);

}

function requireJobImpl(__ctx, id) {
  const { jobs, get } = __ctx;

    const job = jobs.get(id);
    if (!job) throw new TrainingError('JOB_NOT_FOUND', `微调任务不存在：${String(id)}`);
    return job;

}

function cancelImpl(__ctx, id) {
  const { finish, requireJob } = __ctx;

    const job = requireJob(id);
    if (TERMINAL.has(job.status)) return false;
    if (job.status === 'running') job.controller?.abort(new Error('CANCELLED'));
    finish(job, 'cancelled', {}, { aborted: true });
    return true;

}

function waitImpl(__ctx, id) {
  const { waiters, snapshot, requireJob, get } = __ctx;

    const job = requireJob(id);
    if (TERMINAL.has(job.status)) return Promise.resolve(snapshot(job));
    return new Promise((resolve) => {
      const list = waiters.get(id) ?? [];
      list.push(resolve);
      waiters.set(id, list);
    });

}

function getImpl(__ctx, id) {
  const { jobs, snapshot, get } = __ctx;

    const job = jobs.get(id);
    return job ? snapshot(job) : null;

}

function listImpl(__ctx) {
  const { jobs, snapshot } = __ctx;

    return [...jobs.values()].map(snapshot);

}

function statsImpl(__ctx) {
  const { jobs } = __ctx;

    const counts = { pending: 0, running: 0, succeeded: 0, failed: 0, cancelled: 0, total: jobs.size };
    for (const job of jobs.values()) counts[job.status] += 1;
    return counts;

}

export function createFineTuneManager({ runner, now = Date.now, idPrefix = 'ftjob' } = {}) {
  const __ctx = {};
  if (!runner || typeof runner !== 'function') throw new TrainingError('INVALID_ARGUMENT', 'fine-tune manager 需要 runner 函数');
  if (typeof now !== 'function') throw new TrainingError('INVALID_ARGUMENT', 'now 必须是函数');
  if (typeof idPrefix !== 'string' || idPrefix.trim() === '') throw new TrainingError('INVALID_ARGUMENT', 'idPrefix 必须是非空字符串');

  const jobs = new Map();
  const waiters = new Map();
  let seq = 0;

  const snapshot = (...args) => snapshotImpl(__ctx, ...args);

  const resolveWaiters = (...args) => resolveWaitersImpl(__ctx, ...args);

  const finish = (...args) => finishImpl(__ctx, ...args);

  /**
   * 创建微调任务（pending）：校验基座模型名、训练集、可选验证集、超参。
   * @param {{ baseModel: string, train: any[], validation?: any[], hyperparams?: object }} input
   */
  const create = (...args) => createImpl(__ctx, ...args);

  /** 启动任务（仅 pending 可启动）：调用 runner，成功落 succeeded + metrics，异常落 failed/TRAINING_FAILED。 */
  const start = (...args) => startImpl(__ctx, ...args);

  const requireJob = (...args) => requireJobImpl(__ctx, ...args);

  /** 取消 pending 或 running 任务；终态返回 false。 */
  const cancel = (...args) => cancelImpl(__ctx, ...args);

  const wait = (...args) => waitImpl(__ctx, ...args);

  const get = (...args) => getImpl(__ctx, ...args);

  const list = (...args) => listImpl(__ctx, ...args);

  const stats = (...args) => statsImpl(__ctx, ...args);

  Object.assign(__ctx, { runner, now, idPrefix, jobs, waiters, seq, snapshot, resolveWaiters, finish, create, start, requireJob, cancel, wait, get, list, stats });
  return Object.freeze({ create, start, cancel, wait, get, list, stats });
}
