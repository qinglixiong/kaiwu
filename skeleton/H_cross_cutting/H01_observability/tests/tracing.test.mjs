import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTraceparent, formatTraceparent, createTracer, createMemoryExporter } from '../src/index.mjs';

function fakeClock(start) {
  let t = start;
  return { now: () => t, advance: (ms) => (t += ms) };
}
function fakeRandom(seed) {
  let state = seed >>> 0 || 1;
  return {
    bytes(n) {
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        out[i] = (state >>> 16) & 0xff;
      }
      return out;
    },
  };
}

test('W3C traceparent：格式化与解析往返，非法输入返回 null', () => {
  const traceId = 'a'.repeat(32);
  const spanId = 'b'.repeat(16);
  const header = formatTraceparent({ traceId, spanId, traceFlags: 1 });
  assert.equal(header, `00-${traceId}-${spanId}-01`);
  const p = parseTraceparent(header);
  assert.deepEqual(p, { version: '00', traceId, spanId, traceFlags: 1, sampled: true });
  assert.equal(parseTraceparent(formatTraceparent({ traceId, spanId, traceFlags: 0 })).sampled, false);
  assert.equal(parseTraceparent('00-' + '0'.repeat(32) + '-' + spanId + '-01'), null, '全零 traceId 非法');
  assert.equal(parseTraceparent(`00-${traceId}-${'0'.repeat(16)}-01`), null, '全零 spanId 非法');
  assert.equal(parseTraceparent(`ff-${traceId}-${spanId}-01`), null, 'ff 版本非法');
  assert.equal(parseTraceparent(`00-${traceId}-${spanId}-01-extra`), null, '版本 00 不得有附加字段');
  const v1 = parseTraceparent(`01-${traceId}-${spanId}-01-extra-field`);
  assert.ok(v1 && v1.version === '01' && v1.sampled === true, '更高版本允许尾随附加字段');
  assert.equal(parseTraceparent('garbage'), null);
  assert.equal(parseTraceparent(''), null);
  assert.equal(parseTraceparent(null), null);
  assert.throws(() => formatTraceparent({ traceId: 'x', spanId }), /traceId/);
  assert.throws(() => formatTraceparent({ traceId, spanId: '0'.repeat(16) }), /spanId/);
});

test('Tracer：根 Span 生成合法 ID、记录耗时；子 Span 继承 traceId 与 parentSpanId', () => {
  const clock = fakeClock(5000);
  const exporter = createMemoryExporter();
  const tracer = createTracer({ clock, random: fakeRandom(11), exporter, serviceName: 'api' });
  const root = tracer.startSpan('request', { attributes: { token: 'secret-token-123', route: '/login' } });
  assert.match(root.traceId, /^[0-9a-f]{32}$/);
  assert.match(root.spanId, /^[0-9a-f]{16}$/);
  assert.equal(root.parentSpanId, undefined);
  assert.equal(root.attributes.token, '[REDACTED]', 'Span 属性同样脱敏');
  assert.equal(root.attributes.route, '/login');
  assert.equal(root.endTime, null);

  clock.advance(30);
  const child = tracer.startSpan('db.query', { parent: root.context(), attributes: { sql: 'select 1' } });
  assert.equal(child.traceId, root.traceId);
  assert.equal(child.parentSpanId, root.spanId);
  assert.notEqual(child.spanId, root.spanId);
  child.setStatus('ok').addEvent('retry', { attempt: 1, password: 'pw' });
  clock.advance(20);
  const ended = child.end();
  assert.equal(ended.endTime, 5050);
  child.end(); // 幂等
  root.setStatus('error', 'boom password=hunter2');
  clock.advance(10);
  root.end();

  assert.equal(exporter.spans.length, 2);
  const childRec = exporter.find('db.query')[0];
  assert.equal(childRec.parentSpanId, root.spanId);
  assert.equal(childRec.serviceName, 'api');
  assert.equal(childRec.durationMs, 20);
  assert.deepEqual(childRec.status, { code: 'ok' });
  assert.equal(childRec.events[0].name, 'retry');
  assert.equal(childRec.events[0].attributes.password, '[REDACTED]');
  const rootRec = exporter.find('request')[0];
  assert.equal(rootRec.durationMs, 60);
  assert.equal(rootRec.status.code, 'error');
  assert.ok(!rootRec.status.message.includes('hunter2'), 'Status 消息同样脱敏');
  assert.match(rootRec.status.message, /boom/);
});

test('Tracer：从 traceparent 字符串续接链路；非法父上下文当作新根；导出异常不打断', () => {
  const clock = fakeClock(0);
  const tracer = createTracer({
    clock, random: fakeRandom(3),
    exporter: { export() { throw new Error('exporter down'); } },
  });
  const parentHeader = formatTraceparent({ traceId: 'c'.repeat(32), spanId: 'd'.repeat(16), traceFlags: 1 });
  const span = tracer.startSpan('continued', { parent: parentHeader });
  assert.equal(span.traceId, 'c'.repeat(32));
  assert.equal(span.parentSpanId, 'd'.repeat(16));
  assert.equal(span.sampled, true);
  assert.equal(parseTraceparent(span.traceparent()).spanId, span.spanId);
  assert.doesNotThrow(() => span.end());

  const fresh = tracer.startSpan('fresh', { parent: 'bad-parent' });
  assert.equal(fresh.parentSpanId, undefined);
  assert.notEqual(fresh.traceId, 'c'.repeat(32));
});