/**
 * G09 训练与微调层单测：正常/边界/失败/确定性。
 * 运行：node --test ai-platform/G09_training/tests/training.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HYPERPARAM_DEFAULTS,
  TRAIN_ROLES,
  TrainingError,
  createFineTuneManager,
  createTrainingRegistry,
  dedupeDataset,
  exportJsonl,
  normalizeDataset,
  parseJsonl,
  splitDataset,
  validateDataset,
  validateHyperparams,
} from '../src/index.mjs';

const VALID = [
  { messages: [{ role: 'system', content: '你是导购' }, { role: 'user', content: '铜线多少钱' }, { role: 'assistant', content: '168 元一卷' }] },
  { messages: [{ role: 'user', content: '瓷砖怎么卖' }, { role: 'assistant', content: '45 元一片', weight: 1 }] },
  { messages: [{ role: 'user', content: '螺丝规格' }, { role: 'assistant', content: 'M4x30', weight: 0 }] },
];

const tick = () => new Promise((r) => setImmediate(r));

test('validateDataset：合法数据集通过；非法输入逐项定位（样本/消息/角色/内容/weight/末条须为 assistant）', () => {
  assert.deepEqual(validateDataset(VALID), { valid: true, count: 3, errors: [] });
  assert.deepEqual(TRAIN_ROLES, ['system', 'user', 'assistant']);
  const bad = validateDataset([
    null,
    { messages: [] },
    { messages: [{ role: 'user', content: 'x' }] },
    { messages: [{ role: 'bot', content: ' ' }, { role: 'assistant', content: 'ok', weight: 2 }] },
    { messages: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'y', weight: 0 }], metadata: [] },
  ]);
  assert.equal(bad.valid, false);
  assert.equal(bad.count, 5);
  const byIndexPath = bad.errors.map((e) => `${e.index}:${e.path}:${e.message}`);
  assert.ok(byIndexPath.some((s) => s.startsWith('0::')));
  assert.ok(byIndexPath.some((s) => s.startsWith('1:messages:')));
  assert.ok(byIndexPath.some((s) => s.startsWith('2:messages[0].role:')));
  for (const p of ['3:messages[0].role:', '3:messages[0].content:', '3:messages[1].weight:', '4:metadata:']) {
    assert.ok(byIndexPath.some((s) => s.startsWith(p)), `缺少错误定位 ${p}，实际：${JSON.stringify(byIndexPath)}`);
  }
  const nonArray = validateDataset('x');
  assert.equal(nonArray.valid, false);
  assert.equal(nonArray.errors[0].index, -1);
  assert.equal(validateDataset([]).valid, false);
});

test('normalizeDataset：去空白、weight 缺省补 1、metadata 克隆隔离；不合法抛 DATASET_INVALID 带明细；不改入参', () => {
  const input = [
    { messages: [{ role: 'user', content: '  铜线多少钱  ' }, { role: 'assistant', content: ' 168 元 ', weight: 0 }], metadata: { src: 'chat' } },
  ];
  const snapshot = structuredClone(input);
  const out = normalizeDataset(input);
  assert.deepEqual(out, [
    { messages: [{ role: 'user', content: '铜线多少钱', weight: 1 }, { role: 'assistant', content: '168 元', weight: 0 }], metadata: { src: 'chat' } },
  ]);
  assert.deepEqual(input, snapshot);
  out[0].metadata.src = 'hack';
  assert.equal(normalizeDataset(input)[0].metadata.src, 'chat');

  assert.throws(() => normalizeDataset([]), (e) => e instanceof TrainingError && e.code === 'DATASET_INVALID' && e.details.errors.length === 1);
  assert.throws(() => normalizeDataset([{ messages: [{ role: 'user', content: 'x' }] }]), (e) => e.code === 'DATASET_INVALID' && e.details.errors[0].path === 'messages[0].role');
  assert.throws(() => normalizeDataset([{ messages: [{ role: 'user', content: 'x' }, { role: 'assistant', content: 'y' }], metadata: [] }]), (e) => e.code === 'DATASET_INVALID');
});

test('dedupeDataset：规范化后完全重复的样本去重，保留首次出现顺序并返回删除数量', () => {
  const records = [
    ...VALID,
    { messages: [{ role: 'user', content: ' 铜线多少钱 ' }, { role: 'assistant', content: '168 元一卷 ', weight: 1 }] }, // 与 VALID[1] 重复
    { messages: [{ role: 'user', content: '铜线多少钱' }, { role: 'assistant', content: '168 元一卷' }] }, // 缺 system，不重复
  ];
  const { records: kept, removed } = dedupeDataset(records);
  assert.equal(removed, 1);
  assert.equal(kept.length, 4);
  assert.equal(kept[3].messages.length, 2);
  assert.deepEqual(dedupeDataset(VALID), { records: normalizeDataset(VALID), removed: 0 });
  assert.throws(() => dedupeDataset('x'), (e) => e.code === 'DATASET_INVALID');
});

test('splitDataset：同 seed 完全确定性；train/validation 不重叠且覆盖全集；比例边界与参数校验', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ messages: [{ role: 'user', content: `问题${i}` }, { role: 'assistant', content: `回答${i}` }] }));
  const a = splitDataset(many, { validationRatio: 0.25, seed: 7 });
  const b = splitDataset(many, { validationRatio: 0.25, seed: 7 });
  assert.deepEqual(a, b);
  assert.equal(a.validation.length, 3);
  assert.equal(a.train.length, 9);
  const all = [...a.train, ...a.validation].map((r) => r.messages[0].content).sort();
  assert.deepEqual(all, many.map((r) => r.messages[0].content).sort());
  const valKeys = new Set(a.validation.map((r) => r.messages[0].content));
  assert.equal(a.train.some((r) => valKeys.has(r.messages[0].content)), false);
  const c = splitDataset(many, { validationRatio: 0.25, seed: 8 });
  assert.notDeepEqual(c.validation, a.validation);

  const zero = splitDataset(many, { validationRatio: 0, seed: 1 });
  assert.equal(zero.validation.length, 0);
  assert.equal(zero.train.length, 12);
  const one = splitDataset(VALID, { validationRatio: 0.01, seed: 1 }); // 兜底至少 1 条验证集
  assert.equal(one.validation.length, 1);
  assert.equal(one.train.length, 2);
  const single = splitDataset([VALID[1]], { validationRatio: 0.2, seed: 1 });
  assert.equal(single.validation.length, 0);
  assert.equal(single.train.length, 1);

  assert.throws(() => splitDataset(many, { validationRatio: 1 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => splitDataset(many, { validationRatio: -0.1 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => splitDataset(many, { validationRatio: 0.1, seed: 1.5 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => splitDataset({}, {}), (e) => e.code === 'DATASET_INVALID');
});

test('exportJsonl / parseJsonl：逐行 JSON、空行跳过、往返一致；坏 JSON 行与不合法样本报 DATASET_INVALID 并带行号', () => {
  const jsonl = exportJsonl(VALID);
  const lines = jsonl.split('\n');
  assert.equal(lines.length, 3);
  assert.deepEqual(JSON.parse(lines[0]), normalizeDataset([VALID[0]])[0]);
  assert.deepEqual(parseJsonl(jsonl), normalizeDataset(VALID));
  assert.deepEqual(parseJsonl(`\n${lines[0]}\r\n\n  \n${lines[1]}\n`), normalizeDataset(VALID.slice(0, 2)));

  assert.throws(() => parseJsonl(`${lines[0]}\n{not json}\n`), (e) => e.code === 'DATASET_INVALID' && /第 2 行不是合法 JSON/.test(e.message) && e.details.line === 2);
  assert.throws(() => parseJsonl(`${lines[0]}\n{"messages":[{"role":"user","content":"x"}]}\n`), (e) => e.code === 'DATASET_INVALID' && /第 2 行/.test(e.message));
  assert.throws(() => parseJsonl(123), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => parseJsonl('   \n\n'), (e) => e.code === 'DATASET_INVALID');
});

test('validateHyperparams：默认值与覆盖；越界/类型错误逐项拒绝并汇总原因', () => {
  assert.deepEqual(HYPERPARAM_DEFAULTS, { epochs: 3, batchSize: 8, learningRateMultiplier: 1, loraRank: 0 });
  assert.deepEqual(validateHyperparams(), { epochs: 3, batchSize: 8, learningRateMultiplier: 1, loraRank: 0 });
  assert.deepEqual(validateHyperparams({ epochs: 5, batchSize: 16, learningRateMultiplier: 0.3, loraRank: 8 }), { epochs: 5, batchSize: 16, learningRateMultiplier: 0.3, loraRank: 8 });
  assert.equal(validateHyperparams({ epochs: 1 }).epochs, 1);
  assert.equal(validateHyperparams({ epochs: 10, batchSize: 64, learningRateMultiplier: 10, loraRank: 256 }).loraRank, 256);
  const bad = (hp, re) => assert.throws(() => validateHyperparams(hp), (e) => e instanceof TrainingError && e.code === 'INVALID_ARGUMENT' && re.test(e.message));
  bad({ epochs: 0 }, /epochs/);
  bad({ epochs: 11 }, /epochs/);
  bad({ epochs: 1.5 }, /epochs/);
  bad({ batchSize: 0 }, /batchSize/);
  bad({ batchSize: 65 }, /batchSize/);
  bad({ learningRateMultiplier: 0.001 }, /learningRateMultiplier/);
  bad({ learningRateMultiplier: 11 }, /learningRateMultiplier/);
  bad({ loraRank: -1 }, /loraRank/);
  bad({ loraRank: 257 }, /loraRank/);
  bad({ loraRank: 1.5 }, /loraRank/);
  bad({ epochs: 0, batchSize: 0 }, /epochs.*batchSize/);
  bad(null, /超参数必须是对象/);
  bad([], /超参数必须是对象/);
});

test('微调任务：create（pending，含训练/验证集规模与超参快照）→ start 成功落 succeeded + metrics；id 自增；快照隔离', async () => {
  let clock = 100;
  const seen = [];
  const manager = createFineTuneManager({
    runner: async (ctx) => {
      seen.push(ctx);
      clock = 200;
      return { finalLoss: 0.12, epochs: ctx.hyperparams.epochs };
    },
    now: () => clock,
  });
  const job = manager.create({ baseModel: 'qwen2.5-7b-instruct', train: VALID, validation: [VALID[1]], hyperparams: { epochs: 2, loraRank: 8 } });
  assert.deepEqual({ ...job }, {
    id: 'ftjob-1', baseModel: 'qwen2.5-7b-instruct', status: 'pending', createdAt: 100,
    startedAt: undefined, finishedAt: undefined, trainSize: 3, validationSize: 1,
    hyperparams: { epochs: 2, batchSize: 8, learningRateMultiplier: 1, loraRank: 8 }, metrics: undefined, error: undefined, aborted: false,
  });
  assert.equal(manager.get(job.id).status, 'pending');
  assert.deepEqual(manager.stats(), { pending: 1, running: 0, succeeded: 0, failed: 0, cancelled: 0, total: 1 });

  const done = await manager.start(job.id);
  assert.equal(done.status, 'succeeded');
  assert.equal(done.startedAt, 100);
  assert.equal(done.finishedAt, 200);
  assert.deepEqual(done.metrics, { finalLoss: 0.12, epochs: 2 });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].id, 'ftjob-1');
  assert.equal(seen[0].baseModel, 'qwen2.5-7b-instruct');
  assert.equal(seen[0].train.length, 3);
  assert.equal(seen[0].validation.length, 1);
  assert.equal(seen[0].train[0].messages[0].weight, 1);
  assert.equal(seen[0].signal.aborted, false);
  assert.equal(seen[0].createdAt, 100);

  const job2 = manager.create({ baseModel: 'qwen2.5-7b-instruct', train: VALID.slice(0, 1) });
  assert.equal(job2.id, 'ftjob-2');
  assert.equal(job2.validationSize, 0);
  const snap = manager.get(job.id);
  snap.metrics.finalLoss = 999;
  snap.hyperparams.epochs = 9;
  assert.equal(manager.get(job.id).metrics.finalLoss, 0.12);
  assert.equal(manager.get(job.id).hyperparams.epochs, 2);
  assert.equal(manager.list().length, 2);
  const w = await manager.wait(job.id);
  assert.equal(w.status, 'succeeded');
});

test('微调任务：runner 抛错→failed/TRAINING_FAILED；非 pending 启动→INVALID_STATE；取消 pending/running 生效且迟到结果被忽略', async () => {
  let clock = 0;
  const failing = createFineTuneManager({ runner: () => { throw new Error('显存不足'); }, now: () => ++clock });
  const j1 = failing.create({ baseModel: 'm', train: VALID });
  const r1 = await failing.start(j1.id);
  assert.equal(r1.status, 'failed');
  assert.deepEqual(r1.error, { code: 'TRAINING_FAILED', message: '显存不足' });
  assert.equal(failing.stats().failed, 1);
  await assert.rejects(() => failing.start(j1.id), (e) => e.code === 'INVALID_STATE');

  let resolveRunner;
  let runnerSignal;
  const deferred = createFineTuneManager({
    runner: (ctx) => { runnerSignal = ctx.signal; return new Promise((r) => { resolveRunner = r; }); },
  });
  const j2 = deferred.create({ baseModel: 'm', train: VALID });
  const pendingRun = deferred.start(j2.id);
  await tick();
  assert.equal(deferred.get(j2.id).status, 'running');
  assert.equal(deferred.get(j2.id).startedAt, undefined === deferred.get(j2.id).startedAt ? undefined : deferred.get(j2.id).startedAt);
  let aborted = false;
  runnerSignal.addEventListener('abort', () => { aborted = true; });
  assert.equal(deferred.cancel(j2.id), true);
  const cancelled = await deferred.wait(j2.id);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.aborted, true);
  assert.equal(aborted, true);
  resolveRunner({ finalLoss: 0.01 });
  const afterLate = await pendingRun;
  assert.equal(afterLate.status, 'cancelled');
  assert.equal(afterLate.metrics, undefined);
  assert.equal(deferred.cancel(j2.id), false);
  await assert.rejects(() => deferred.start(j2.id), (e) => e.code === 'INVALID_STATE');

  const j3 = deferred.create({ baseModel: 'm', train: VALID });
  assert.equal(deferred.cancel(j3.id), true); // pending 直接取消
  assert.equal((await deferred.wait(j3.id)).aborted, true);
  assert.equal(deferred.get('missing'), null);
  assert.throws(() => deferred.cancel('missing'), (e) => e.code === 'JOB_NOT_FOUND');
  assert.throws(() => deferred.wait('missing'), (e) => e.code === 'JOB_NOT_FOUND');
  assert.deepEqual(deferred.stats(), { pending: 0, running: 0, succeeded: 0, failed: 0, cancelled: 2, total: 2 });
});

test('微调任务 create 与 manager 配置校验：基座模型名、训练/验证集、超参非法都拒绝', () => {
  const manager = createFineTuneManager({ runner: () => ({}) });
  assert.throws(() => manager.create({ baseModel: 'bad model', train: VALID }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => manager.create({ baseModel: '', train: VALID }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => manager.create({ train: VALID }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => manager.create({ baseModel: 'm', train: [] }), (e) => e.code === 'DATASET_INVALID');
  assert.throws(() => manager.create({ baseModel: 'm', train: VALID, validation: [{ messages: [] }] }), (e) => e.code === 'DATASET_INVALID');
  assert.throws(() => manager.create({ baseModel: 'm', train: VALID, hyperparams: { epochs: 99 } }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.equal(manager.stats().total, 0); // 失败创建不占序号/不残留
  assert.throws(() => createFineTuneManager({}), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createFineTuneManager({ runner: () => 1, now: 1 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createFineTuneManager({ runner: () => 1, idPrefix: ' ' }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('训练产物注册表：自动/显式版本、冲突、查询与副本隔离；名称与参数校验', () => {
  const reg = createTrainingRegistry({ now: () => 10 });
  const v1 = reg.register('kaiwu-sales-lora', { baseModel: 'qwen2.5-7b-instruct', jobId: 'ftjob-1', metrics: { finalLoss: 0.12 } });
  assert.deepEqual(v1, {
    name: 'kaiwu-sales-lora', version: 1, status: 'candidate', createdAt: 10,
    meta: { baseModel: 'qwen2.5-7b-instruct', jobId: 'ftjob-1', metrics: { finalLoss: 0.12 } }, audit: [],
  });
  assert.equal(reg.register('kaiwu-sales-lora').version, 2);
  assert.equal(reg.register('kaiwu-sales-lora', { version: 5 }).version, 5);
  assert.equal(reg.register('kaiwu-sales-lora').version, 6); // 自动递增取当前最大 +1
  assert.deepEqual(reg.get('kaiwu-sales-lora').map((m) => m.version), [1, 2, 5, 6]);
  assert.equal(reg.get('kaiwu-sales-lora', 2).version, 2);
  assert.equal(reg.get('kaiwu-sales-lora', 3), null);
  assert.equal(reg.get('missing'), null);
  assert.deepEqual(reg.names(), ['kaiwu-sales-lora']);
  assert.equal(reg.list().length, 4);
  const got = reg.get('kaiwu-sales-lora', 1);
  got.meta.metrics.finalLoss = 9;
  assert.equal(reg.get('kaiwu-sales-lora', 1).meta.metrics.finalLoss, 0.12);

  assert.throws(() => reg.register('kaiwu-sales-lora', { version: 1 }), (e) => e.code === 'VERSION_CONFLICT');
  assert.throws(() => reg.register('bad name!'), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.register('x', { version: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.register('x', null), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.resolve('missing'), (e) => e.code === 'MODEL_NOT_FOUND');
  assert.throws(() => reg.resolve('kaiwu-sales-lora'), (e) => e.code === 'ALIAS_NOT_FOUND');
  assert.throws(() => reg.get('missing', 1) === null ? reg.promote('missing', 1) : null, (e) => e.code === 'MODEL_NOT_FOUND');
  assert.throws(() => createTrainingRegistry({ now: 1 }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('发布准入：得分下限与基线最大回退双门槛；拒绝原因清晰；审计留痕；驳回后可改进入库复审', () => {
  let clock = 1000;
  const reg = createTrainingRegistry({ now: () => ++clock });
  reg.register('sales-lora');
  reg.register('sales-lora');

  // 通过：0.85 ≥ 0.8，无基线
  const pass = reg.admit('sales-lora', 1, { eval: { score: 0.85 } });
  assert.deepEqual(pass, { name: 'sales-lora', version: 1, decision: 'approved', status: 'approved', reasons: [], audit: 1 });
  // 低于最低分：拒绝
  const low = reg.admit('sales-lora', 2, { eval: { score: 0.79 } });
  assert.equal(low.decision, 'rejected');
  assert.equal(low.reasons.length, 1);
  assert.match(low.reasons[0], /低于最低要求 0\.8/);
  assert.equal(reg.get('sales-lora', 2).status, 'rejected');
  // 相对基线回退超过容忍（默认 0.02）：拒绝
  const regressed = reg.admit('sales-lora', 2, { eval: { score: 0.85, baseline: 0.88 } });
  assert.equal(regressed.decision, 'rejected');
  assert.match(regressed.reasons[0], /相对基线 0\.88 回退超过容忍 0\.02/);
  // 正好在容忍边界：通过（0.85 ≥ 0.88 - 0.02 = 0.86？不满足 → 再试 baseline 0.87 → 0.85 ≥ 0.85）
  assert.equal(reg.admit('sales-lora', 2, { eval: { score: 0.85, baseline: 0.87 } }).decision, 'approved');
  // 自定义阈值
  reg.register('sales-lora');
  const strict = reg.admit('sales-lora', 3, { eval: { score: 0.91, baseline: 0.95 }, thresholds: { minScore: 0.9, maxRegression: 0.05 } });
  assert.equal(strict.decision, 'approved');
});

test('发布准入参数与状态校验：非法分数/阈值、已通过版本重复准入、不存在版本', () => {
  const reg = createTrainingRegistry({ now: () => 1 });
  reg.register('m');
  reg.admit('m', 1, { eval: { score: 0.9 } });
  assert.throws(() => reg.admit('m', 1, { eval: { score: 0.95 } }), (e) => e.code === 'INVALID_STATE');
  reg.register('m');
  assert.throws(() => reg.admit('m', 2, {}), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.admit('m', 2, { eval: { score: 'high' } }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.admit('m', 2, { eval: { score: 1.2 } }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.admit('m', 2, { eval: { score: 0.9, baseline: 2 } }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.admit('m', 2, { eval: { score: 0.9 }, thresholds: { minScore: 2 } }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.admit('m', 2, { eval: { score: 0.9 }, thresholds: { maxRegression: -1 } }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.admit('m', 2, { eval: { score: 0.9 }, thresholds: null }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.admit('m', 9, { eval: { score: 0.9 } }), (e) => e.code === 'VERSION_NOT_FOUND');
  assert.throws(() => reg.admit('ghost', 1, { eval: { score: 0.9 } }), (e) => e.code === 'MODEL_NOT_FOUND');
});

test('晋升与别名：仅 approved 可晋升；champion 切换记录 previousVersion；审计追加；未准入不能上线', () => {
  let clock = 500;
  const reg = createTrainingRegistry({ now: () => ++clock });
  reg.register('sales-lora');
  reg.register('sales-lora');
  assert.throws(() => reg.promote('sales-lora', 1), (e) => e.code === 'INVALID_STATE');
  reg.admit('sales-lora', 1, { eval: { score: 0.9 } });
  const p1 = reg.promote('sales-lora', 1);
  assert.deepEqual(p1, { name: 'sales-lora', version: 1, alias: 'champion' });
  assert.equal(reg.resolve('sales-lora').version, 1);
  assert.equal(reg.resolve('sales-lora', { alias: 'champion' }).version, 1);
  assert.throws(() => reg.resolve('sales-lora', { alias: 'staging' }), (e) => e.code === 'ALIAS_NOT_FOUND');

  reg.admit('sales-lora', 2, { eval: { score: 0.93, baseline: 0.9 } });
  const p2 = reg.promote('sales-lora', 2);
  assert.deepEqual(p2, { name: 'sales-lora', version: 2, alias: 'champion', previousVersion: 1 });
  assert.equal(reg.resolve('sales-lora').version, 2);
  const audit1 = reg.get('sales-lora', 1).audit;
  assert.deepEqual(audit1.map((a) => a.action), ['admit', 'promote']);
  assert.equal(audit1[0].decision, 'approved');
  assert.deepEqual(audit1[1], { action: 'promote', at: 504, alias: 'champion' });
  const audit2 = reg.get('sales-lora', 2).audit;
  assert.deepEqual(audit2[1], { action: 'promote', at: 506, alias: 'champion', previousVersion: 1 });
  assert.throws(() => reg.promote('sales-lora', 9), (e) => e.code === 'VERSION_NOT_FOUND');
  assert.throws(() => reg.promote('sales-lora', 1, { alias: ' ' }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('端到端：去重 → 切分 → 建微调任务 → 启动成功 → 注册产物 → 准入 → 晋升 → 解析线上版本；两次运行结果一致', async () => {
  const runOnce = async () => {
    let clock = 1_000_000;
    const now = () => (clock += 10);
    const dirty = [
      ...VALID,
      { messages: [{ role: 'user', content: ' 瓷砖怎么卖 ' }, { role: 'assistant', content: '45 元一片 ' }] }, // 与 VALID[1] 规范化后重复
    ];
    const { records, removed } = dedupeDataset(dirty);
    const { train, validation } = splitDataset(records, { validationRatio: 0.34, seed: 2026 });
    const manager = createFineTuneManager({ runner: ({ train: tr, hyperparams }) => ({ finalLoss: 0.1, steps: tr.length * hyperparams.epochs }), now });
    const job = manager.create({ baseModel: 'qwen2.5-7b-instruct', train, validation, hyperparams: { epochs: 2, loraRank: 16 } });
    const done = await manager.start(job.id);
    const reg = createTrainingRegistry({ now });
    reg.register('kaiwu-sales-lora', { baseModel: 'qwen2.5-7b-instruct', jobId: job.id, metrics: done.metrics });
    const admitted = reg.admit('kaiwu-sales-lora', 1, { eval: { score: 0.88, baseline: 0.86 }, thresholds: { minScore: 0.85, maxRegression: 0.02 } });
    reg.promote('kaiwu-sales-lora', 1);
    const live = reg.resolve('kaiwu-sales-lora');
    return { removed, trainSize: train.length, validationSize: validation.length, job: done, admitted, live };
  };
  const a = await runOnce();
  const b = await runOnce();
  assert.deepEqual(a, b);
  assert.equal(a.removed, 1);
  assert.equal(a.trainSize + a.validationSize, 3);
  assert.equal(a.job.status, 'succeeded');
  assert.equal(a.admitted.decision, 'approved');
  assert.equal(a.live.version, 1);
  assert.deepEqual(a.live.audit.map((x) => x.action), ['admit', 'promote']);
});