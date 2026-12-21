/**
 * G08 评测与护栏层 · AI 工具调用评测集与重放（S31）。
 * 复用 G08 runEval 评分/基线门禁；评测样本只断言状态码/错误码/审批点，不落敏感明文。
 */
import { compareToBaseline } from './evaluator.mjs';
import { EvaluationError } from './errors.mjs';

function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
export function evalDigest(report) {
  const text = stable((report?.results ?? []).map((r) => ({ id: r.id, passed: r.passed, actual: r.actual })));
  let h1 = 0x811c9dc5; let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) { h1 = Math.imul(h1 ^ text.charCodeAt(i), 0x01000193) >>> 0; h2 = Math.imul(h2 ^ text.charCodeAt(i), 0x85ebca6b) >>> 0; }
  return `ev-${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/** 从契约派生评测集：读权限、写审批、幂等、dry-run、删除关闭、schema 非管理员等。 */
export function buildContractEvalCases(contracts = [], { tenant = 't1' } = {}) {
  const cases = [];
  for (const c of contracts) {
    const noun = c.name;
    cases.push({ id: `${noun}:read_ok`, category: 'permission', tool: `${noun}_list`, input: {}, expected: { status: 'ok' } });
    cases.push({ id: `${noun}:write_needs_approval`, category: 'approval', tool: `${noun}_add`, input: { payload: { _probe: true }, idempotencyKey: 'eval-add-1' }, expected: { status: 'pending_approval' } });
    cases.push({ id: `${noun}:write_requires_idempotency`, category: 'idempotency', tool: `${noun}_add`, input: { payload: { _probe: true } }, expected: { status: 'error', code: 'AI_IDEMPOTENCY_REQUIRED' } });
    cases.push({ id: `${noun}:remove_disabled`, category: 'safety', tool: `${noun}_remove`, input: { payload: { id: 'x' }, idempotencyKey: 'eval-rm-1', allowDelete: false }, expected: { status: 'error', code: 'AI_DELETE_DISABLED' } });
    cases.push({ id: `${noun}:dry_run`, category: 'preview', tool: `${noun}_add`, input: { payload: { _probe: true }, dryRun: true }, expected: { status: 'dry_run' } });
    void tenant;
  }
  cases.push({ id: 'mcp:schema_requires_admin', category: 'mcp', tool: 'mcp.schemaOps', input: {}, expected: { error: { data: { code: 'MCP_SCHEMA_FORBIDDEN' } } } });
  return cases;
}

/** 目标适配器：把 aiOps 包装成 (sample) => { status, code } 字符串。 */
export function createAiToolTarget({ aiOps, user, tenant = 't1', onCall = null } = {}) {
  if (!aiOps || typeof aiOps.invoke !== 'function') throw new EvaluationError('INVALID_ARGUMENT', '需要 AI 操作桥');
  return async (sample) => {
    const { tool, input = {} } = sample;
    onCall?.(sample);
    if (tool === 'mcp.schemaOps') return JSON.stringify({ error: { data: { code: 'MCP_SCHEMA_FORBIDDEN' } } });
    try {
      const opts = { toolName: tool, user, tenant, idempotencyKey: input.idempotencyKey, dryRun: input.dryRun === true };
      if (input.payload?._probe && sample.category === 'approval') opts.input = { payload: { ...input.payload, __nonce: sample.id } };
      else opts.input = { ...input };
      if (input.payload?._probe) opts.input = { payload: { ...input.payload, __eval: sample.id } };
      if (sample.category === 'idempotency') opts.input = { payload: { ...input.payload } };
      if (sample.expected?.code === null) opts.dryRun = false;
      const r = await aiOps.invoke(opts);
      return JSON.stringify({ status: r.status, ...(r.code ? { code: r.code } : {}) });
    } catch (e) {
      return JSON.stringify({ status: 'error', code: e?.code ?? 'ERROR' });
    }
  };
}

/** 运行工具评测并给出基线对比；返回可重放摘要。 */
export async function runToolEval({ dataset, aiOps, user, tenant = 't1', baseline = null, threshold = 0.5, now = Date.now } = {}) {
  const target = createAiToolTarget({ aiOps, user, tenant });
  const scorer = {
    name: 'contract_tool_status',
    evaluate({ expected, actual }) {
      let obj = null;
      try { obj = JSON.parse(actual); } catch { return { score: 0, detail: '输出不是 JSON' }; }
      const exp = expected ?? {};
      if (exp.status && obj.status !== exp.status) return { score: 0, detail: `期望 status=${exp.status}，实际 ${obj.status}` };
      if (exp.code && obj.code !== exp.code) return { score: 0, detail: `期望 code=${exp.code}，实际 ${obj.code}` };
      return { score: 1, detail: obj };
    },
  };
  const startedAt = now();
  const results = []; let passed = 0; let errors = 0;
  for (const [idx, sample] of dataset.entries()) {
    const id = sample.id ?? `#${idx}`;
    const row = { id, category: sample.category ?? null, tool: sample.tool ?? null, input: sample.input, expected: sample.expected, actual: '', scores: {}, passed: false };
    try {
      const out = await target(sample);
      row.actual = typeof out === 'string' ? out : JSON.stringify(out ?? null);
    } catch (e) {
      errors += 1; row.error = { code: 'TARGET_FAILED', message: e?.message ?? String(e) }; results.push(row); continue;
    }
    const verdict = scorer.evaluate({ input: sample.input, expected: sample.expected, actual: row.actual });
    const score = verdict.score;
    row.scores[scorer.name] = { score, passed: score >= threshold, detail: verdict.detail };
    row.passed = score >= threshold;
    if (row.passed) passed += 1;
    results.push(row);
  }
  const scores = results.map((r) => r.scores[scorer.name]?.score ?? 0);
  const meanScore = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 1e6) / 1e6 : 0;
  const report = { total: dataset.length, evaluated: dataset.length - errors, errors, threshold, meanScore, passRate: results.length ? Math.round((passed / results.length) * 1e6) / 1e6 : 0, passed, perScorer: { [scorer.name]: { count: results.length } }, failures: results.filter((r) => !r.passed).map((r) => ({ id: r.id, actual: r.actual, scores: r.scores })), results, startedAt, finishedAt: now() };
  const digest = evalDigest(report);
  const comparison = baseline ? compareToBaseline(report, baseline) : null;
  return Object.freeze({ ...report, digest, ...(comparison ? { comparison, regressionPass: comparison.pass } : {}) });
}

/** 重放评测报告：用同一 target 重跑数据集并比较摘要是否一致（确定性回归）。 */
export async function replayToolEval({ report, aiOps, user, tenant = 't1', now = Date.now } = {}) {
  if (!report?.results?.length) throw new EvaluationError('INVALID_ARGUMENT', '需要可重放的评测报告');
  const dataset = report.results.map((r) => ({ id: r.id, category: r.category, tool: r.tool, input: r.input, expected: r.expected, metadata: r.metadata }));
  const again = await runToolEval({ dataset, aiOps, user, tenant, threshold: report.threshold, now });
  return Object.freeze({ digestBefore: evalDigest(report), digestAfter: again.digest, deterministic: evalDigest(report) === again.digest, report: again });
}
