import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogger, createMemoryLogger, createNoopLogger, LOG_LEVELS } from '../src/index.mjs';
const fixedClock = { now: () => 1_700_000_000_000 };

test('Logger：输出单行 JSON，含 time/level/msg/fields，同步返回 undefined', () => {
  const lines = [];
  const logger = createLogger({ sink: (line) => lines.push(line), clock: fixedClock, name: 'auth' });
  const r1 = logger.info('用户登录', { userId: 'u1', attempts: 1 });
  const r2 = logger.warn('注意');
  const r3 = logger.error('失败', { code: 'E1' });
  assert.equal(r1, undefined);
  assert.equal(r2, undefined);
  assert.equal(r3, undefined, '必须同步 void，不是 Promise');
  assert.equal(lines.length, 3);
  const rec = JSON.parse(lines[0]);
  assert.equal(rec.time, '2023-11-14T22:13:20.000Z');
  assert.equal(rec.level, 'info');
  assert.equal(rec.name, 'auth');
  assert.equal(rec.msg, '用户登录');
  assert.equal(rec.userId, 'u1');
  assert.equal(rec.attempts, 1);
  assert.equal(JSON.parse(lines[1]).level, 'warn');
  assert.equal(JSON.parse(lines[2]).code, 'E1');
});

test('Logger：级别过滤，debug 默认关闭', () => {
  const lines = [];
  const logger = createLogger({ sink: (line) => lines.push(line), level: 'warn', clock: fixedClock });
  logger.info('i');
  logger.debug('d');
  logger.warn('w');
  logger.error('e');
  assert.deepEqual(lines.map((l) => JSON.parse(l).level), ['warn', 'error']);
  assert.equal(logger.isEnabled('warn'), true);
  assert.equal(logger.isEnabled('info'), false);
  assert.ok(LOG_LEVELS.debug < LOG_LEVELS.info && LOG_LEVELS.info < LOG_LEVELS.warn && LOG_LEVELS.warn < LOG_LEVELS.error);
});

test('Logger：凭据不得写入日志（敏感键名 + 消息凭据形状 + 已知密钥值）', () => {
  const lines = [];
  const secretValue = 'fake-api-secret-value-987654';
  const logger = createLogger({ sink: (line) => lines.push(line), clock: fixedClock, secrets: [secretValue] });
  logger.info('登录 password=hunter2 Authorization: Bearer abcdefghijklmnop', {
    password: 'hunter2',
    token: 'tok-123456789',
    cookie: 'session=abc',
    apiKey: 'key-999',
    note: `携带 ${secretValue} 的文本`,
    safe: 'ok',
  });
  const raw = lines[0];
  assert.ok(!raw.includes('hunter2'));
  assert.ok(!raw.includes('tok-123456789'));
  assert.ok(!raw.includes('session=abc'));
  assert.ok(!raw.includes('key-999'));
  assert.ok(!raw.includes(secretValue));
  const rec = JSON.parse(raw);
  assert.equal(rec.password, '[REDACTED]');
  assert.equal(rec.token, '[REDACTED]');
  assert.equal(rec.cookie, '[REDACTED]');
  assert.equal(rec.apiKey, '[REDACTED]');
  assert.equal(rec.safe, 'ok');
  assert.match(rec.msg, /\[REDACTED\]/);
});

test('Logger：sink 抛错、循环字段、BigInt 都不得打断业务', () => {
  const bad = createLogger({ sink: () => { throw new Error('sink down'); }, clock: fixedClock });
  assert.doesNotThrow(() => bad.info('x', { a: 1 }));
  assert.doesNotThrow(() => bad.error('y'));

  const lines = [];
  const cyclic = { a: 1 };
  cyclic.self = cyclic;
  const logger = createLogger({ sink: (line) => lines.push(line), clock: fixedClock });
  assert.doesNotThrow(() => logger.info('循环', cyclic));
  assert.equal(JSON.parse(lines[0]).self, '[Circular]');
  assert.doesNotThrow(() => logger.error('坏字段', { fn: () => {} }));
});

test('Logger：child 继承上下文字段，后加字段覆盖', () => {
  const logger = createMemoryLogger({ clock: fixedClock, baseFields: { service: 'api' } });
  const child = logger.child({ traceId: 't1', spanId: 's1' });
  const grand = child.child({ spanId: 's2' });
  child.info('in child', { userId: 'u1' });
  grand.warn('in grand');
  logger.error('root');
  assert.equal(logger.records.length, 3);
  assert.equal(logger.records[0].service, 'api');
  assert.equal(logger.records[0].traceId, 't1');
  assert.equal(logger.records[1].spanId, 's2');
  assert.equal(logger.records[2].traceId, undefined);
  assert.deepEqual(logger.last().msg, 'root');
  logger.clear();
  assert.equal(logger.records.length, 0);
});

test('Logger：fields/baseFields 不得伪造保留字段 time/level/name/msg', () => {
  const logger = createMemoryLogger({ clock: fixedClock, name: 'auth', baseFields: { service: 'api', level: 'error', msg: 'forged-base' } });
  const child = logger.child({ time: '1999-01-01T00:00:00.000Z', name: 'evil' });
  child.info('真实消息', { level: 'error', msg: '伪造消息', time: 'x', name: 'evil', ok: 1 });
  const rec = logger.records[0];
  assert.equal(rec.time, '2023-11-14T22:13:20.000Z');
  assert.equal(rec.level, 'info');
  assert.equal(rec.name, 'auth');
  assert.equal(rec.msg, '真实消息');
  assert.equal(rec.service, 'api');
  assert.equal(rec.ok, 1);
});

test('NoopLogger：三方法存在且静默', () => {
  const n = createNoopLogger();
  assert.doesNotThrow(() => { n.info('a'); n.warn('b'); n.error('c'); });
  assert.equal(n.child({ a: 1 }), n);
  assert.equal(n.isEnabled('error'), false);
});