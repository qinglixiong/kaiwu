/**
 * H01 可观测性 · 指标注册表（Counter / Gauge / Histogram）与 Prometheus 文本暴露。
 * 对标：Prometheus Exposition Format 0.0.4；RED/USE 方法常见指标类型。
 */

const METRIC_NAME = /^[a-zA-Z_:][a-zA-Z0-9_:]*$/;
const LABEL_NAME = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const DEFAULT_BUCKETS = Object.freeze([1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000]);

function assertMetricName(name) {
  if (!METRIC_NAME.test(name)) throw new Error(`非法指标名：${String(name).slice(0, 60)}`);
}

function labelKey(labels) {
  if (!labels || typeof labels !== 'object') return '';
  const keys = Object.keys(labels).sort();
  for (const k of keys) {
    if (!LABEL_NAME.test(k)) throw new Error(`非法标签名：${String(k).slice(0, 40)}`);
  }
  return JSON.stringify(keys.map((k) => [k, String(labels[k])]));
}

function escapeLabelValue(v) {
  return String(v).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');
}

function formatLabels(pairs) {
  if (!pairs.length) return '';
  return `{${pairs.map(([k, v]) => `${k}="${escapeLabelValue(v)}"`).join(',')}}`;
}

function cloneMetricLabels(labels) {
  if (!labels || typeof labels !== 'object') return {};
  const out = {};
  for (const k of Object.keys(labels).sort()) out[k] = labels[k];
  return out;
}

function recordHistogramObservation(def, labels, value) {
  const clean = cloneMetricLabels(labels);
  const key = labelKey(clean);
  let entry = def.values.get(key);
  if (!entry) {
    entry = { labels: clean, buckets: new Array(def.buckets.length).fill(0), sum: 0, count: 0 };
    def.values.set(key, entry);
  }
  let idx = def.buckets.findIndex((b) => value <= b);
  if (idx === -1) idx = def.buckets.length; // +Inf 只计入 count/sum
  for (let i = idx; i < def.buckets.length; i++) entry.buckets[i] += 1;
  entry.sum += value;
  entry.count += 1;
}

function renderPrometheusText(metrics) {
  const lines = [];
  for (const d of [...metrics.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    if (d.help) lines.push(`# HELP ${d.name} ${d.help.replace(/\n/g, '\\n')}`);
    lines.push(`# TYPE ${d.name} ${d.type}`);
    const series = [...d.values.values()].sort((a, b) => labelKey(a.labels).localeCompare(labelKey(b.labels)));
    for (const s of series) {
      const pairs = Object.entries(s.labels).sort(([a], [b]) => a.localeCompare(b));
      if (d.type === 'histogram') {
        d.buckets.forEach((bound, i) => {
          lines.push(`${d.name}_bucket${formatLabels([...pairs, ['le', String(bound)]])} ${s.buckets[i]}`);
        });
        lines.push(`${d.name}_bucket${formatLabels([...pairs, ['le', '+Inf']])} ${s.count}`);
        lines.push(`${d.name}_sum${formatLabels(pairs)} ${s.sum}`);
        lines.push(`${d.name}_count${formatLabels(pairs)} ${s.count}`);
      } else {
        lines.push(`${d.name}${formatLabels(pairs)} ${s.value}`);
      }
    }
  }
  return lines.join('\n') + (lines.length ? '\n' : '');
}

function defineMetric(metrics, name, type, help, extra = {}) {
  assertMetricName(name);
  if (metrics.has(name)) throw new Error(`指标重复定义：${name}`);
  const def = { name, type, help: help || '', ...extra, values: new Map() };
  metrics.set(name, def);
  return def;
}

function requireMetricType(metrics, name, type) {
  const def = metrics.get(name);
  if (!def) throw new Error(`未定义指标：${name}`);
  if (def.type !== type) throw new Error(`指标 ${name} 类型是 ${def.type}，不是 ${type}`);
  return def;
}

function incrementCounter(metrics, name, labels, value) {
  const def = requireMetricType(metrics, name, 'counter');
  if (!Number.isFinite(value) || value < 0) throw new RangeError('counter 增量必须是非负有限数');
  const clean = cloneMetricLabels(labels);
  const key = labelKey(clean);
  const cur = def.values.get(key) || { labels: clean, value: 0 };
  cur.value += value;
  def.values.set(key, cur);
}

function setGaugeValue(metrics, name, labels, value) {
  const def = requireMetricType(metrics, name, 'gauge');
  if (!Number.isFinite(value)) throw new RangeError('gauge 值必须是有限数');
  const clean = cloneMetricLabels(labels);
  def.values.set(labelKey(clean), { labels: clean, value });
}

function observeHistogram(metrics, name, labels, value) {
  const def = requireMetricType(metrics, name, 'histogram');
  if (!Number.isFinite(value)) throw new RangeError('observe 值必须是有限数');
  recordHistogramObservation(def, labels, value);
}

export function createMetricsRegistry({ clock } = {}) {
  /** @type {Map<string, any>} */
  const metrics = new Map();
  const now = () => (clock && typeof clock.now === 'function' ? clock.now() : Date.now());
  return {
    counter(name, help = '') { defineMetric(metrics, name, 'counter', help); },
    inc(name, labels, value = 1) { incrementCounter(metrics, name, labels, value); },
    gauge(name, help = '') { defineMetric(metrics, name, 'gauge', help); },
    setGauge(name, labels, value) { setGaugeValue(metrics, name, labels, value); },
    histogram(name, help = '', buckets = DEFAULT_BUCKETS) {
      const list = [...buckets];
      if (!list.length || list.some((b, i) => !Number.isFinite(b) || (i > 0 && b <= list[i - 1]))) {
        throw new Error('直方图桶必须递增且为有限数');
      }
      defineMetric(metrics, name, 'histogram', help, { buckets: Object.freeze(list) });
    },
    observe(name, labels, value) { observeHistogram(metrics, name, labels, value); },
    /** 计时器：返回 stop()，耗时毫秒写入直方图（时钟可注入） */
    startTimer(name, labels) {
      const start = now();
      let stopped = false;
      return () => {
        if (stopped) return 0;
        stopped = true;
        const elapsed = Math.max(0, now() - start);
        observeHistogram(metrics, name, labels, elapsed);
        return elapsed;
      };
    },
    /** 快照（测试/诊断用，深拷贝，不外泄内部表） */
    snapshot() {
      return [...metrics.values()].sort((a, b) => a.name.localeCompare(b.name)).map((d) => ({
        name: d.name, type: d.type, help: d.help,
        ...(d.buckets ? { buckets: [...d.buckets] } : {}),
        series: [...d.values.values()]
          .map((v) => (d.type === 'histogram' ? { ...v, buckets: [...v.buckets] } : { ...v }))
          .sort((a, b) => JSON.stringify(a.labels).localeCompare(JSON.stringify(b.labels))),
      }));
    },
    /** Prometheus 文本格式 0.0.4（确定性排序） */
    renderPrometheus() { return renderPrometheusText(metrics); },
  };
}
