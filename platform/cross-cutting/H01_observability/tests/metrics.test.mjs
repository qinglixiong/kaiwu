import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMetricsRegistry } from '../src/index.mjs';

test('指标：Counter 累加、Gauge 覆盖、标签序列化', () => {
  const m = createMetricsRegistry();
  m.counter('auth_logins_total', '登录次数');
  m.inc('auth_logins_total', { result: 'ok' });
  m.inc('auth_logins_total', { result: 'ok' }, 2);
  m.inc('auth_logins_total', { result: 'fail' });
  m.gauge('config_loaded', '配置是否已加载');
  m.setGauge('config_loaded', {}, 1);
  m.setGauge('config_loaded', {}, 0);
  const snap = m.snapshot();
  const counter = snap.find((x) => x.name === 'auth_logins_total');
  assert.equal(counter.type, 'counter');
  assert.equal(counter.series.find((s) => s.labels.result === 'ok').value, 3);
  assert.equal(counter.series.find((s) => s.labels.result === 'fail').value, 1);
  assert.equal(snap.find((x) => x.name === 'config_loaded').series[0].value, 0);
  assert.throws(() => m.inc('nope_metric', {}), /未定义/);
  assert.throws(() => m.inc('auth_logins_total', {}, -1), /非负/);
  assert.throws(() => m.setGauge('config_loaded', {}, NaN), /有限/);
});

test('指标：Histogram 累计桶、sum/count 与计时器', () => {
  let nowMs = 1000;
  const clock = { now: () => nowMs };
  const m = createMetricsRegistry({ clock });
  m.histogram('req_duration_ms', '请求耗时', [10, 50, 100]);
  m.observe('req_duration_ms', { route: 'login' }, 5);
  m.observe('req_duration_ms', { route: 'login' }, 60);
  m.observe('req_duration_ms', { route: 'login' }, 500);
  const s = m.snapshot()[0];
  assert.deepEqual(s.buckets, [10, 50, 100]);
  const series = s.series[0];
  assert.deepEqual(series.buckets, [1, 1, 2]);
  assert.equal(series.count, 3);
  assert.equal(series.sum, 565);
  const stop = m.startTimer('req_duration_ms', { route: 'login' });
  nowMs += 75;
  assert.equal(stop(), 75);
  assert.equal(stop(), 0, '重复 stop 不重复计数');
  const after = m.snapshot()[0].series[0];
  assert.equal(after.count, 4);
  assert.deepEqual(after.buckets, [1, 1, 3]);
  assert.throws(() => m.histogram('bad_buckets', '', [10, 5]), /递增/);
});

test('指标：Prometheus 文本格式转义与确定性排序', () => {
  const m = createMetricsRegistry();
  m.counter('b_total', 'B 计数');
  m.inc('b_total', { path: 'a"b\\c\nd' });
  m.gauge('a_gauge', 'A 仪表');
  m.setGauge('a_gauge', { z: '1', a: '2' }, 7);
  m.histogram('h_ms', 'H');
  m.observe('h_ms', {}, 12);
  const text = m.renderPrometheus();
  assert.ok(text.indexOf('a_gauge') < text.indexOf('b_total'), '指标按名称排序');
  assert.match(text, /# HELP a_gauge A 仪表\n# TYPE a_gauge gauge/);
  assert.match(text, /a_gauge\{a="2",z="1"\} 7/);
  assert.match(text, /b_total\{path="a\\"b\\\\c\\nd"\} 1/);
  assert.match(text, /h_ms_bucket\{le="10"\} 0/);
  assert.match(text, /h_ms_bucket\{le="25"\} 1/);
  assert.match(text, /h_ms_bucket\{le="\+Inf"\} 1/);
  assert.match(text, /h_ms_count 1/);
  assert.match(text, /h_ms_sum 12/);
  assert.equal(m.renderPrometheus(), text, '重复渲染必须逐字节一致');
});

test('指标：标签快照隔离（调用后改写标签对象不影响已有序列），计时器可解构调用', () => {
  const m = createMetricsRegistry({ clock: { now: () => 10 } });
  m.counter('c_total');
  const labels = { route: 'a' };
  m.inc('c_total', labels, 1);
  labels.route = 'b';
  m.inc('c_total', labels, 2);
  const series = m.snapshot().find((x) => x.name === 'c_total').series;
  assert.deepEqual(series.map((s) => s.labels.route).sort(), ['a', 'b']);
  assert.equal(series.find((s) => s.labels.route === 'a').value, 1);
  m.histogram('h_ms', '', [10, 100]);
  const stop = m.startTimer('h_ms', { route: 'a' });
  assert.equal(stop(), 0);
  assert.equal(m.snapshot().find((x) => x.name === 'h_ms').series[0].count, 1);
});

test('指标：非法名称/重复定义/非法标签拒绝', () => {
  const m = createMetricsRegistry();
  assert.throws(() => m.counter('bad name', ''), /非法指标名/);
  m.counter('ok_total', '');
  assert.throws(() => m.counter('ok_total', ''), /重复定义/);
  assert.throws(() => m.inc('ok_total', { 'bad-label': 'x' }), /非法标签名/);
});