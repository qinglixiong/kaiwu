import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { defineConfig, resolveConfig, loadConfigFromEnvironment, describeConfig, ConfigError } from '../src/index.mjs';

const schema = defineConfig({
  name: '应用配置',
  fields: {
    host: { type: 'string', env: 'HOST', default: '127.0.0.1' },
    port: { type: 'integer', env: 'PORT', default: 3000, min: 1, max: 65535 },
    logLevel: { type: 'string', env: 'LOG_LEVEL', enum: ['debug', 'info', 'warn', 'error'], default: 'info' },
    debug: { type: 'boolean', env: 'DEBUG', default: false },
    authSecret: { type: 'string', env: 'AUTH_SECRET', required: true, secret: true, min: 8 },
    features: { type: 'json', env: 'FEATURES', default: {} },
    allowList: { type: 'list', env: 'CORS_ORIGINS', default: [] },
  },
  profiles: {
    development: { port: 5173, logLevel: 'debug' },
    test: { port: 3000 },
    production: { host: '0.0.0.0' },
  },
});

test('配置：默认环境与 profile 生效，必填缺失点名环境变量', () => {
  assert.throws(
    () => resolveConfig(schema, { env: {} }),
    (err) => err instanceof ConfigError && /authSecret/.test(err.message) && /AUTH_SECRET/.test(err.message),
  );
  const r = resolveConfig(schema, { env: { AUTH_SECRET: 'dev-secret-123' } });
  assert.equal(r.env, 'development');
  assert.equal(r.values.port, 5173);
  assert.equal(r.values.logLevel, 'debug');
  assert.equal(r.values.host, '127.0.0.1');
  assert.equal(r.values.debug, false);
  assert.equal(r.sources.port, 'profile:development');
  assert.equal(r.sources.host, 'default');
  assert.equal(r.sources.authSecret, 'env');
});

test('配置：优先级 默认值 < profile < env 文件 < 进程环境变量；生产忽略本机 env 文件', () => {
  const envText = 'PORT=4000\nAUTH_SECRET=file-secret-123\nDEBUG=yes\nFEATURES={"a":1}\n';
  const dev = resolveConfig(schema, { env: {}, envText, envName: 'development' });
  assert.equal(dev.values.port, 4000);
  assert.equal(dev.sources.port, 'local-env-file');
  assert.equal(dev.values.debug, true);
  assert.deepEqual(dev.values.features, { a: 1 });

  const override = resolveConfig(schema, { env: { PORT: '5000', AUTH_SECRET: 'env-secret-123' }, envText, envName: 'development' });
  assert.equal(override.values.port, 5000);
  assert.equal(override.sources.port, 'env');
  assert.equal(override.values.host, '127.0.0.1');

  assert.throws(
    () => resolveConfig(schema, { env: {}, envText: 'PORT=4000\n', envName: 'production' }),
    /缺少必填配置/,
  );
  assert.throws(
    () => resolveConfig(schema, { env: {}, envText: 'AUTH_SECRET=file-secret-123\nPORT=4000\n', envName: 'production' }),
    (err) => err instanceof ConfigError && /AUTH_SECRET/.test(err.message),
    '生产不得读取本机 env 文件里的密钥',
  );
  const prodOk = resolveConfig(schema, { env: { AUTH_SECRET: 'prod-secret-123', PORT: '8080' }, envText: 'PORT=4000\n', envName: 'production' });
  assert.equal(prodOk.values.port, 8080);
  assert.equal(prodOk.values.host, '0.0.0.0');
});

test('配置：字符串强转 number/boolean/json/list，非法值点名报错且不回显取值', () => {
  const r = resolveConfig(schema, {
    env: { AUTH_SECRET: 'dev-secret-123', PORT: '8080', DEBUG: 'off', FEATURES: '{"x":[1]}', CORS_ORIGINS: 'a.com, b.com ,', LOG_LEVEL: 'warn' },
    envName: 'test',
  });
  assert.equal(r.values.port, 8080);
  assert.equal(r.values.debug, false);
  assert.deepEqual(r.values.features, { x: [1] });
  assert.deepEqual(r.values.allowList, ['a.com', 'b.com']);
  assert.equal(r.values.logLevel, 'warn');

  assert.throws(() => resolveConfig(schema, { env: { AUTH_SECRET: 'dev-secret-123', PORT: 'abc' }, envName: 'test' }), (err) => {
    assert.ok(err instanceof ConfigError);
    assert.match(err.message, /port/);
    assert.ok(!err.message.includes('abc'));
    return true;
  });
  assert.throws(() => resolveConfig(schema, { env: { AUTH_SECRET: 'dev-secret-123', PORT: '70000' }, envName: 'test' }), /port/);
  assert.throws(() => resolveConfig(schema, { env: { AUTH_SECRET: 'dev-secret-123', DEBUG: 'maybe' }, envName: 'test' }), /debug/);
  assert.throws(() => resolveConfig(schema, { env: { AUTH_SECRET: 'dev-secret-123', FEATURES: '{bad' }, envName: 'test' }), /features/);
  assert.throws(() => resolveConfig(schema, { env: { AUTH_SECRET: 'dev-secret-123', LOG_LEVEL: 'verbose' }, envName: 'test' }), /logLevel/);
});

test('配置：密钥字段错误只报长度不足，不泄漏密钥值', () => {
  const leaked = 'short';
  assert.throws(
    () => resolveConfig(schema, { env: { AUTH_SECRET: leaked }, envName: 'production' }),
    (err) => err instanceof ConfigError && /authSecret/.test(err.message) && !err.message.includes(leaked),
  );
});

test('配置：describeConfig 对 secret 字段永远遮蔽；结果深度冻结', () => {
  const r = resolveConfig(schema, { env: { AUTH_SECRET: 'super-secret-value-123', FEATURES: '{"nested":{"k":1}}' }, envName: 'test' });
  const view = describeConfig(schema, r);
  assert.equal(view.values.authSecret, '[REDACTED]');
  assert.equal(view.values.host, '127.0.0.1');
  assert.ok(!JSON.stringify(view).includes('super-secret-value-123'));
  assert.ok(Object.isFrozen(r.values));
  assert.ok(Object.isFrozen(r.values.features));
  assert.ok(Object.isFrozen(r.values.features.nested));
  assert.throws(() => { r.values.host = 'evil'; }, TypeError);
});

test('配置：未知环境、schema 自身非法、profile 未声明字段都被拒绝', () => {
  assert.throws(() => resolveConfig(schema, { env: { AUTH_SECRET: 'dev-secret-123', APP_ENV: 'staging' } }), /未知环境/);
  assert.throws(() => defineConfig({ fields: {} }), /fields 不能为空/);
  assert.throws(() => defineConfig({ fields: { a: { type: 'date' } } }), /类型不支持/);
  assert.throws(() => defineConfig({ fields: { a: { type: 'string', env: 'bad-name' } } }), /环境变量名非法/);
  assert.throws(
    () => defineConfig({ fields: { a: { type: 'string' } }, profiles: { production: { nope: 1 } } }),
    /未声明字段/,
  );
  assert.throws(
    () => defineConfig({ fields: { a: { type: 'string' } }, profiles: { staging: {} } }),
    /环境未登记/,
  );
});

test('配置：密钥字段不得在 schema 默认值或环境 profile 里写入值', () => {
  assert.throws(
    () => defineConfig({ fields: { apiKey: { type: 'string', env: 'API_KEY', secret: true, default: 'hardcoded-secret' } } }),
    /不得在 schema 写默认值/,
  );
  assert.throws(
    () => defineConfig({
      fields: { apiKey: { type: 'string', env: 'API_KEY', secret: true } },
      profiles: { production: { apiKey: 'hardcoded-secret' } },
    }),
    /不得包含密钥字段/,
  );
  assert.doesNotThrow(() => defineConfig({
    fields: { apiKey: { type: 'string', env: 'API_KEY', secret: true, required: true } },
    profiles: { development: { apiKey: '' } },
  }));
});

test('配置：loadConfigFromEnvironment 读本机 env 文件；生产不读文件', () => {
  const p = `/tmp/kaiwu-config-test-${process.pid}.env`;
  fs.writeFileSync(p, 'PORT=4321\nAUTH_SECRET=file-secret-123\n');
  try {
    const r = loadConfigFromEnvironment(schema, { env: { APP_ENV: 'development' }, envFilePath: p });
    assert.equal(r.values.port, 4321);
    assert.equal(r.values.authSecret, 'file-secret-123');
    assert.throws(
      () => loadConfigFromEnvironment(schema, { env: { APP_ENV: 'production' }, envFilePath: p }),
      (err) => err instanceof ConfigError && /AUTH_SECRET/.test(err.message),
    );
    const r2 = loadConfigFromEnvironment(schema, { env: { APP_ENV: 'development', PORT: '9999', AUTH_SECRET: 'env-secret-123' }, envFilePath: p });
    assert.equal(r2.values.port, 9999);
  } finally {
    fs.rmSync(p, { force: true });
  }
});