// F07 对 Logger 的契约测试（契约：D_domain/D08_port/contracts/logger.md；实现落点 H01_observability）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger, createMemoryLogger, createNoopLogger } from '../../../H_cross_cutting/H01_observability/src/index.mjs';

const factories = [
  ['createLogger(内存 sink)', () => {
    const lines = [];
    const logger = createLogger({ sink: (line) => lines.push(JSON.parse(line)) });
    logger.lines = lines;
    return logger;
  }, (l) => l.lines],
  ['createMemoryLogger', () => createMemoryLogger(), (l) => l.records],
  ['createNoopLogger', () => createNoopLogger(), () => []],
];

for (const [name, make] of factories) {
  test(`Logger 契约（${name}）：info/warn/error 同步 void 调用、不抛错`, () => {
    const logger = make();
    for (const method of ['info', 'warn', 'error']) {
      assert.equal(typeof logger[method], 'function');
      // 契约：三级别同步调用、不返回 Promise
      let ret;
      assert.doesNotThrow(() => { ret = logger[method]('测试消息', { a: 1, nested: { b: [1, 2] } }); });
      assert.equal(ret, undefined, `${method} 必须返回 undefined`);
    }
  });
}

test('Logger 契约：结构化字段走 fields，不往 message 里拼字符串', () => {
  const logger = createMemoryLogger();
  logger.info('login', { userId: 'u1', ok: true });
  assert.equal(logger.records.length, 1);
  const rec = logger.records[0];
  assert.equal(rec.msg, 'login');
  assert.equal(rec.userId, 'u1');
  assert.equal(rec.ok, true);
  assert.equal(rec.level, 'info');
});

test('Logger 契约：fields 可 JSON 序列化，异常字段不抛错；凭据不进日志', () => {
  const logger = createMemoryLogger();
  const cyclic = {};
  cyclic.self = cyclic;
  assert.doesNotThrow(() => logger.warn('循环字段', cyclic));
  assert.doesNotThrow(() => logger.error('空字段'));
  logger.info('凭据', { password: 'pw-123456', token: 'tok-abcdef123456', apiKey: 'key-xyz' });
  const raw = JSON.stringify(logger.records);
  assert.ok(!raw.includes('pw-123456'));
  assert.ok(!raw.includes('tok-abcdef123456'));
  assert.ok(!raw.includes('key-xyz'));
});