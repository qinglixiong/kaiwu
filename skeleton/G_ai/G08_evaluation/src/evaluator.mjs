/**
 * G08 评测与护栏层 · 评测运行器与基线回归门禁
 * 权威来源：OpenAI Evals 思路（数据集 + 评分器 + 汇总报告）；LLM-as-a-Judge 论文（与人工一致率 >80% 的裁判才可信，需固定评测集做回归）。
 */
import { EvaluationError } from './errors.mjs';
import { assertScorer } from './scorers.mjs';

const round6 = (x) => Math.round(x * 1e6) / 1e6;

function mean(nums) {
  if (nums.length === 0) return 0;
  return round6(nums.reduce((s, x) => s + x, 0) / nums.length);
}

/**
 * 逐条跑评测集并汇总。
 * @param {{
 *   dataset: Array<{ id?: string, input: any, expected?: any, metadata?: object }>,
 *   target: (sample: object) => any, // 返回字符串或 { output: string }
 *   scorers: Array<{ name: string, evaluate: Function }>,
 *   threshold?: number, // 单条样本“通过”的判定线：所有评分器 score ≥ threshold
 *   now?: () => number,
 * }} config
 */
function summarizeEval({ results, scorers, perScorerScores, threshold }) {
  const allScores = [...perScorerScores.values()].flat();
  const perScorer = {};
  for (const s of scorers) {
    const scores = perScorerScores.get(s.name);
    perScorer[s.name] = {
      mean: mean(scores),
      passRate: round6(scores.filter((x) => x >= threshold).length / scores.length),
      count: scores.length,
      scores,
    };
  }
  const failures = results.filter((r) => !r.passed).map((r) => ({
    id: r.id,
    input: r.input,
    expected: r.expected,
    actual: r.actual,
    ...(r.error ? { error: r.error } : {}),
    scores: r.scores,
  }));
  return { allScores, perScorer, failures };
}

export function runEval({ dataset, target, scorers, threshold = 0.5, now = Date.now } = {}) {
  if (!Array.isArray(dataset) || dataset.length === 0) throw new EvaluationError('INVALID_ARGUMENT', 'dataset 必须是非空数组');
  if (typeof target !== 'function') throw new EvaluationError('INVALID_ARGUMENT', 'target 必须是函数');
  if (!Array.isArray(scorers) || scorers.length === 0) throw new EvaluationError('INVALID_ARGUMENT', 'scorers 必须是非空数组');
  if (typeof threshold !== 'number' || Number.isNaN(threshold) || threshold < 0 || threshold > 1) throw new EvaluationError('INVALID_ARGUMENT', 'threshold 必须在 0..1 之间');
  const seen = new Set();
  scorers.forEach(assertScorer);

  const startedAt = now();
  const results = [];
  const perScorerScores = new Map(scorers.map((s) => [s.name, []]));
  let errors = 0;
  let passed = 0;

  dataset.forEach((sample, index) => {
    if (!sample || typeof sample !== 'object') throw new EvaluationError('INVALID_ARGUMENT', `dataset[${index}] 必须是对象`);
    const id = sample.id ?? `#${index}`;
    if (seen.has(id)) throw new EvaluationError('INVALID_ARGUMENT', `样本 id 重复：${String(id)}`);
    seen.add(id);
    const row = { id, input: sample.input, expected: sample.expected, actual: undefined, error: undefined, scores: {}, passed: false };
    try {
      const out = target(sample);
      if (out && typeof out === 'object' && 'output' in out) row.actual = String(out.output ?? '');
      else row.actual = out === undefined || out === null ? '' : String(out);
    } catch (err) {
      errors += 1;
      row.error = { code: 'TARGET_FAILED', message: err?.message ?? String(err) };
      results.push(row);
      for (const s of scorers) perScorerScores.get(s.name).push(0);
      return;
    }
    let allPassed = true;
    for (const s of scorers) {
      let verdict;
      try {
        verdict = s.evaluate({ input: sample.input, expected: sample.expected, actual: row.actual, metadata: sample.metadata ?? {} });
      } catch (err) {
        throw new EvaluationError('SCORER_FAILED', `评分器 ${s.name} 在样本 ${id} 上出错：${err?.message ?? String(err)}`, { scorer: s.name, sampleId: id, cause: err });
      }
      if (!verdict || typeof verdict.score !== 'number' || Number.isNaN(verdict.score) || verdict.score < 0 || verdict.score > 1) {
        throw new EvaluationError('SCORER_FAILED', `评分器 ${s.name} 返回的 score 必须在 0..1：${String(verdict?.score)}`, { scorer: s.name, sampleId: id });
      }
      const score = round6(verdict.score);
      const ok = score >= threshold;
      row.scores[s.name] = { score, passed: ok, ...(verdict.detail !== undefined ? { detail: verdict.detail } : {}) };
      perScorerScores.get(s.name).push(score);
      if (!ok) allPassed = false;
    }
    row.passed = allPassed;
    if (allPassed) passed += 1;
    results.push(row);
  });

  const { allScores, perScorer, failures } = summarizeEval({ results, scorers, perScorerScores, threshold });

  return {
    total: dataset.length,
    evaluated: dataset.length - errors,
    errors,
    threshold,
    meanScore: mean(allScores),
    passRate: round6(passed / dataset.length),
    passed,
    perScorer,
    failures,
    results,
    startedAt,
    finishedAt: now(),
  };
}

/**
 * 与基线报告对比的回归门禁：
 *  - 默认要求不回归：meanScore 与 passRate 的下降不得超过 maxRegression（默认 0）；
 *  - 若给出 minDelta（>0），还要求 meanScore 至少提升 minDelta。
 * @param {{ meanScore: number, passRate: number }} report
 * @param {{ meanScore: number, passRate: number }} baseline
 * @param {{ maxRegression?: number, minDelta?: number }} options
 */
export function compareToBaseline(report, baseline, { maxRegression = 0, minDelta = 0 } = {}) {
  for (const [label, obj] of [['report', report], ['baseline', baseline]]) {
    if (!obj || typeof obj.meanScore !== 'number' || typeof obj.passRate !== 'number' || Number.isNaN(obj.meanScore) || Number.isNaN(obj.passRate)) {
      throw new EvaluationError('INVALID_ARGUMENT', `${label} 必须包含数值 meanScore 与 passRate`);
    }
  }
  if (typeof maxRegression !== 'number' || maxRegression < 0) throw new EvaluationError('INVALID_ARGUMENT', 'maxRegression 必须是非负数');
  if (typeof minDelta !== 'number' || minDelta < 0) throw new EvaluationError('INVALID_ARGUMENT', 'minDelta 必须是非负数');

  const delta = { meanScore: round6(report.meanScore - baseline.meanScore), passRate: round6(report.passRate - baseline.passRate) };
  const reasons = [];
  if (delta.meanScore < -maxRegression) reasons.push(`meanScore 回退 ${Math.abs(delta.meanScore)}（超过容忍 ${maxRegression}）`);
  if (delta.passRate < -maxRegression) reasons.push(`passRate 回退 ${Math.abs(delta.passRate)}（超过容忍 ${maxRegression}）`);
  if (minDelta > 0 && delta.meanScore < minDelta) reasons.push(`meanScore 提升 ${delta.meanScore} 未达到要求的 ${minDelta}`);
  return {
    pass: reasons.length === 0,
    current: { meanScore: report.meanScore, passRate: report.passRate },
    baseline: { meanScore: baseline.meanScore, passRate: baseline.passRate },
    deltas: delta,
    reasons,
  };
}
