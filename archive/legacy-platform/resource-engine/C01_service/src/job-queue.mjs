/**
 * C01 应用服务层 · 异步任务队列（S30）
 * 用于万行级导入/导出：submit 立即返回 queued，tick 按块推进并持久化 cursor/progress；
 * 失败保留游标重试，超过 maxAttempts 进入 failed；错误行累计供错误报告下载。
 */
import { objectsToCsv } from '#d01';
import { NotFoundError, ValidationError } from './errors.mjs';

function clone(v) { return v === undefined ? undefined : structuredClone(v); }
function configError(message) {
  const error = new Error(`任务队列装配错误：${message}`);
  error.status = 500;
  error.code = 'JOB_CONFIG_INVALID';
  return error;
}

async function runJobStep(job, now, publicJob) {
  const ctxArg = { ...clone(job.payload), tenant: job.tenant, actorId: job.actorId, jobId: job.id };
  if (job.state === null) {
    const init = await job.handler.init(ctxArg, { now });
    job.state = init?.state ?? {};
    job.cursor = init?.cursor ?? null;
    job.total = Number(init?.total ?? 0);
    job.progress = Number(init?.progress ?? 0);
    if (init?.done) {
      job.result = init.result ?? null;
      if (Array.isArray(init.errors)) job.errors.push(...init.errors);
      job.status = 'done'; job.progress = 100; job.finishedAt = now();
      return publicJob(job);
    }
    return null;
  }
  const out = await job.handler.step(ctxArg, job.state, job.cursor, { now });
  if (out?.state !== undefined) job.state = out.state;
  if (out?.cursor !== undefined) job.cursor = out.cursor;
  if (Number.isFinite(out?.total)) job.total = out.total;
  if (Number.isFinite(out?.progress)) job.progress = Math.max(0, Math.min(100, out.progress));
  if (Array.isArray(out?.errors) && out.errors.length) job.errors.push(...out.errors);
  if (out?.done) {
    job.result = out.result ?? null;
    job.status = 'done'; job.progress = 100; job.finishedAt = now();
  }
  return null;
}

function jobErrorReportCsv(job) {
  if (job.errors.length === 0) return '';
  return objectsToCsv(
    [{ name: 'row', label: '行号' }, { name: 'field', label: '字段' }, { name: 'message', label: '错误' }, { name: 'code', label: '错误码' }],
    job.errors.map((e) => ({ row: e.row ?? '', field: e.field ?? '', message: e.message ?? '', code: e.code ?? 'IMPORT_ROW_INVALID' })),
    { formulaGuard: true, bom: true },
  );
}

async function runAllJobs(jobs, tick, publicJob, maxTicks) {
  let n = 0;
  while (n < maxTicks) {
    const active = [...jobs.values()].find((j) => j.status === 'queued' || j.status === 'running');
    if (!active) break;
    await tick(active.id);
    n += 1;
  }
  return [...jobs.values()].map(publicJob);
}

export function createAsyncJobQueue({ handlers = {}, ids, clock, maxAttempts = 2 } = {}) {
  if (!handlers || typeof handlers !== 'object') throw configError('需要 handlers');
  if (!ids || typeof ids.newId !== 'function') throw configError('需要 ids.newId');
  if (!clock || typeof clock.now !== 'function') throw configError('需要 clock.now');
  const jobs = new Map();
  const now = () => {
    const t = clock.now();
    return t instanceof Date ? t.getTime() : Number(t);
  };
  const publicJob = (job) => ({
    id: job.id, type: job.type, tenant: job.tenant, actorId: job.actorId, status: job.status,
    progress: job.progress, total: job.total, attempts: job.attempts, errorCount: job.errors.length,
    errors: clone(job.errors).slice(0, 100), result: clone(job.result), lastError: job.lastError ?? null,
    createdAt: job.createdAt, updatedAt: job.updatedAt, finishedAt: job.finishedAt ?? null,
  });

  async function submit({ type, tenant, actorId, payload } = {}) {
    const handler = handlers[type];
    if (!handler || typeof handler.init !== 'function' || typeof handler.step !== 'function') {
      throw new ValidationError(`未知任务类型：${String(type)}`);
    }
    const t = now();
    const job = {
      id: ids.newId(), type, tenant, actorId, payload: clone(payload ?? {}),
      status: 'queued', progress: 0, total: 0, attempts: 0, cursor: null,
      state: null, errors: [], result: null, lastError: null,
      createdAt: t, updatedAt: t, finishedAt: null, handler,
    };
    jobs.set(job.id, job);
    return publicJob(job);
  }

  async function tick(jobId) {
    let job;
    if (jobId !== undefined) {
      job = jobs.get(jobId);
      if (!job) throw new NotFoundError('任务', String(jobId));
    } else {
      job = [...jobs.values()].find((j) => j.status === 'queued' || j.status === 'running');
    }
    if (!job) return null;
    if (job.status === 'done' || job.status === 'failed') return publicJob(job);
    job.status = 'running';
    job.updatedAt = now();
    try {
      const finished = await runJobStep(job, now, publicJob);
      job.updatedAt = now();
      return finished ?? publicJob(job);
    } catch (error) {
      job.attempts += 1;
      job.lastError = String(error?.message ?? error);
      job.updatedAt = now();
      if (job.attempts > maxAttempts) {
        job.status = 'failed'; job.finishedAt = now();
      } else {
        job.status = 'queued';
      }
      return publicJob(job);
    }
  }

  async function runAll({ maxTicks = 10000 } = {}) { return runAllJobs(jobs, tick, publicJob, maxTicks); }

  function get(jobId) {
    const job = jobs.get(jobId);
    if (!job) throw new NotFoundError('任务', String(jobId));
    return publicJob(job);
  }
  function list({ tenant } = {}) {
    return [...jobs.values()].filter((j) => tenant === undefined || j.tenant === tenant).map(publicJob);
  }
  function errorReportCsv(jobId) {
    const job = jobs.get(jobId);
    if (!job) throw new NotFoundError('任务', String(jobId));
    return jobErrorReportCsv(job);
  }
  function internal(jobId) { return jobs.get(jobId); }
  return Object.freeze({ submit, tick, runAll, get, list, errorReportCsv, internal });
}
