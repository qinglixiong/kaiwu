/**
 * H01 可观测性 · 链路追踪（W3C Trace Context Level 1 + 轻量 Span）。
 * 对标：W3C Trace Context（traceparent: version-traceid-spanid-flags）；
 *       OpenTelemetry 基础概念（Tracer / Span / Exporter / attributes / status）。
 */
import { redactObject, redactText } from '#h04';

const TRACEPARENT = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})(-.+)?$/;
const ZERO_TRACE = '0'.repeat(32);
const ZERO_SPAN = '0'.repeat(16);

/**
 * 解析 traceparent 头；非法/不支持版本（ff）返回 null。
 * 版本 00 长度固定 55（不得带附加字段）；高于 00 的版本允许尾随附加字段（W3C 前向兼容）。
 * @param {string} header
 * @returns {{version: string, traceId: string, spanId: string, traceFlags: number, sampled: boolean} | null}
 */
export function parseTraceparent(header) {
  if (typeof header !== 'string') return null;
  const s = header.trim().toLowerCase();
  const m = TRACEPARENT.exec(s);
  if (!m) return null;
  const [, version, traceId, spanId, flags, extra] = m;
  if (version === 'ff') return null;
  if (version === '00' && extra) return null;
  if (traceId === ZERO_TRACE || spanId === ZERO_SPAN) return null;
  const traceFlags = parseInt(flags, 16);
  return { version, traceId, spanId, traceFlags, sampled: (traceFlags & 0x01) === 0x01 };
}

/** 生成 traceparent 头（默认版本 00、采样位 01） */
export function formatTraceparent({ traceId, spanId, traceFlags = 0x01 }) {
  if (!/^[0-9a-f]{32}$/.test(traceId) || traceId === ZERO_TRACE) throw new Error('非法 traceId');
  if (!/^[0-9a-f]{16}$/.test(spanId) || spanId === ZERO_SPAN) throw new Error('非法 spanId');
  if (!Number.isInteger(traceFlags) || traceFlags < 0 || traceFlags > 0xff) throw new Error('非法 traceFlags');
  return `00-${traceId}-${spanId}-${traceFlags.toString(16).padStart(2, '0')}`;
}

function normalizeParent(parent) {
  if (!parent) return null;
  if (typeof parent === 'string') return parseTraceparent(parent);
  if (typeof parent === 'object' && /^[0-9a-f]{32}$/.test(parent.traceId || '') && /^[0-9a-f]{16}$/.test(parent.spanId || '')) {
    return { traceId: parent.traceId, spanId: parent.spanId, traceFlags: parent.traceFlags ?? 0x01 };
  }
  return null;
}

/** 内存导出器（默认测试假件 / 本地调试） */
export function createMemoryExporter() {
  const spans = [];
  return {
    spans,
    export(record) {
      spans.push(record);
    },
    clear() { spans.length = 0; },
    find(name) { return spans.filter((s) => s.name === name); },
  };
}

function startTracerSpan({ clock, random, exporter, serviceName }, name, spanOpts = {}) {
  const hex = (n) => { const b = random.bytes(n); let out = ''; for (const x of b) out += x.toString(16).padStart(2, '0'); return out; };
  const newTraceId = () => { for (;;) { const id = hex(16); if (id !== ZERO_TRACE) return id; } };
  const newSpanId = () => { for (;;) { const id = hex(8); if (id !== ZERO_SPAN) return id; } };
  const parent = normalizeParent(spanOpts.parent);
  const traceId = parent ? parent.traceId : newTraceId();
  const parentSpanId = parent ? parent.spanId : undefined;
  const traceFlags = parent ? parent.traceFlags : 0x01;
  const spanId = newSpanId();
  const startTime = clock.now();
  let endTime = null;
  let status = { code: 'unset' };
  const attributes = redactObject(spanOpts.attributes || {});
  const events = [];

  const span = {
    traceId,
    spanId,
    parentSpanId,
    name: String(name),
    traceFlags,
    sampled: (traceFlags & 0x01) === 0x01,
    startTime,
    endTime: null,
    status,
    attributes,
    events,
    setAttribute(key, value) {
      attributes[key] = redactObject({ [key]: value })[key];
      return span;
    },
    addEvent(eventName, eventAttrs = {}) {
      events.push({ name: String(eventName), time: clock.now(), attributes: redactObject(eventAttrs) });
      return span;
    },
    setStatus(code, message) {
      status = message ? { code, message: redactText(String(message)) } : { code };
      return span;
    },
    context() {
      return { traceId, spanId, traceFlags };
    },
    traceparent() {
      return formatTraceparent({ traceId, spanId, traceFlags });
    },
    end() {
      if (endTime !== null) return span;
      endTime = clock.now();
      span.endTime = endTime;
      try {
        exporter.export({
          name: span.name,
          ...(serviceName ? { serviceName } : {}),
          traceId,
          spanId,
          ...(parentSpanId ? { parentSpanId } : {}),
          startTime,
          endTime,
          durationMs: endTime - startTime,
          status,
          attributes: { ...attributes },
          events: events.map((e) => ({ ...e })),
        });
      } catch {
        /* 导出失败不得打断业务 */
      }
      return span;
    },
  };
  return span;
}

/**
 * 追踪器工厂。随机源与时钟可注入，测试完全确定。
 * @param {{clock?: {now: () => number}, random?: {bytes: (n: number) => Uint8Array}, exporter?: {export: (r: any) => void}, serviceName?: string}} [opts]
 */
export function createTracer(opts = {}) {
  const clock = opts.clock || { now: () => Date.now() };
  const random = opts.random || { bytes: (n) => { const b = new Uint8Array(n); globalThis.crypto.getRandomValues(b); return b; } };
  const exporter = opts.exporter || createMemoryExporter();
  const serviceName = opts.serviceName;

  const hex = (n) => {
    const b = random.bytes(n);
    let out = '';
    for (const x of b) out += x.toString(16).padStart(2, '0');
    return out;
  };
  const newTraceId = () => {
    for (;;) {
      const id = hex(16);
      if (id !== ZERO_TRACE) return id;
    }
  };
  const newSpanId = () => {
    for (;;) {
      const id = hex(8);
      if (id !== ZERO_SPAN) return id;
    }
  };

  const startSpan = (name, spanOpts = {}) => startTracerSpan({ clock, random, exporter, serviceName }, name, spanOpts);

  return { startSpan, exporter, serviceName };
}
