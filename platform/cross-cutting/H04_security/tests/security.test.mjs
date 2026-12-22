import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  validate, assertValid, ValidationError, escapeHtml, stripControlChars, assertHeaderSafe, normalizeEmail, pick,
  sql, assertSafeIdentifier, quoteIdentifier, orderBy, assertParamCount, SqlIdentifierError,
  loadSecretSlots, parseEnvFile, readLocalEnvFile, secretStatus, readSecretValue,
  assertRequiredSecrets, redactObject, redactText, SecretMissingError,
} from '../src/index.mjs';

/* ---------- 输入校验 ---------- */

const accountSchema = {
  type: 'object',
  fields: {
    account: { type: 'string', required: true, trim: true, min: 1, max: 64, format: 'account' },
    password: { type: 'string', required: true, min: 6, max: 128 },
    role: { type: 'string', enum: ['admin', 'user', 'viewer'], default: 'user' },
    tags: { type: 'array', items: { type: 'string', min: 1 }, max: 3, default: [] },
  },
};

test('校验：合法对象通过并应用默认值，未声明字段被拒绝', () => {
  const ok = assertValid({ account: ' alice ', password: 'secret1' }, accountSchema);
  assert.deepEqual(ok, { account: 'alice', password: 'secret1', role: 'user', tags: [] });
  const bad = validate({ account: 'alice', password: 'secret1', isAdmin: true }, accountSchema);
  assert.equal(bad.ok, false);
  assert.equal(bad.errors[0].path, '$.isAdmin');
  assert.match(bad.errors[0].message, /未声明字段/);
});

test('校验：错误点名路径且不回显敏感值', () => {
  const r = validate({ account: 'a b', password: '123' }, accountSchema);
  assert.equal(r.ok, false);
  assert.equal(r.errors.length, 2);
  assert.ok(r.errors.every((e) => e.path.startsWith('$.')));
  assert.ok(!r.errors.some((e) => e.message.includes('123')));
  assert.ok(!r.errors.some((e) => e.message.includes('a b')));
  assert.throws(() => assertValid({ account: 'alice' }, accountSchema, '创建账户'), (err) => {
    assert.ok(err instanceof ValidationError);
    assert.match(err.message, /创建账户校验失败/);
    assert.match(err.message, /\$\.password 必填/);
    return true;
  });
});

test('校验：嵌套、数组、枚举、数字边界与格式', () => {
  const schema = {
    type: 'object',
    fields: {
      profile: { type: 'object', required: true, fields: { age: { type: 'integer', required: true, min: 0, max: 150 }, email: { type: 'string', format: 'email' } } },
      scores: { type: 'array', items: { type: 'number', min: 0 }, unique: true },
      mode: { type: 'string', enum: ['a', 'b'] },
    },
  };
  assert.equal(validate({ profile: { age: 30, email: 'a@b.co' }, scores: [1, 2], mode: 'a' }, schema).ok, true);
  assert.equal(validate({ profile: { age: 1.5 } }, schema).ok, false);
  assert.equal(validate({ profile: { age: -1 } }, schema).ok, false);
  assert.equal(validate({ profile: { age: 1, email: 'not-email' } }, schema).ok, false);
  assert.equal(validate({ profile: { age: 1 }, scores: [1, 1] }, schema).ok, false);
  assert.equal(validate({ profile: { age: 1 }, mode: 'c' }, schema).ok, false);
  const nested = validate({ profile: {} }, schema);
  assert.equal(nested.ok, false);
  assert.equal(nested.errors[0].path, '$.profile.age');
});

test('净化：HTML 转义、控制字符剥离、响应头防注入', () => {
  assert.equal(escapeHtml(`<script>alert("x")&'</script>`), '&lt;script&gt;alert(&quot;x&quot;)&amp;&#39;&lt;/script&gt;');
  assert.equal(stripControlChars('a\u0000b\u001bc\r\nd\t'), 'abc\r\nd\t');
  assert.throws(() => assertHeaderSafe('ok\r\nSet-Cookie: x=1'), ValidationError);
  assert.equal(assertHeaderSafe('ok'), 'ok');
  assert.equal(normalizeEmail(' Alice@Example.COM '), 'alice@example.com');
  assert.deepEqual(pick({ a: 1, b: 2 }, ['a', 'c']), { a: 1 });
});

/* ---------- SQL 参数化 ---------- */

test('sql：值永远走占位符，数组展开，空数组为 NULL', () => {
  const q = sql`SELECT * FROM users WHERE name = ${"x' OR '1'='1"} AND role IN (${['admin', 'user']})`;
  assert.equal(q.text, 'SELECT * FROM users WHERE name = ? AND role IN (?, ?)');
  assert.deepEqual(q.params, ["x' OR '1'='1", 'admin', 'user']);
  assert.ok(!q.text.includes("x' OR"));
  const empty = sql`SELECT * FROM t WHERE id IN (${[]})`;
  assert.equal(empty.text, 'SELECT * FROM t WHERE id IN (NULL)');
  assert.deepEqual(empty.params, []);
  assert.throws(() => sql('SELECT 1'), TypeError);
});

test('sql：标识符与排序只接受白名单，拒绝注入', () => {
  assert.equal(quoteIdentifier('users'), '"users"');
  assert.throws(() => assertSafeIdentifier('users; DROP TABLE users'), SqlIdentifierError);
  assert.throws(() => quoteIdentifier('users"--'), SqlIdentifierError);
  assert.throws(() => assertSafeIdentifier('secret_table', { allowlist: ['users'] }), /白名单/);
  assert.equal(orderBy('name', { name: 'display_name', age: 'age' }, 'desc'), '"display_name" DESC');
  assert.throws(() => orderBy('1; DROP TABLE users', { name: 'name' }), /白名单/);
  assert.throws(() => orderBy('name', { name: 'name' }, 'ASC; DROP'), /方向非法/);
});

test('sql：占位符数与参数数自检（忽略引号内问号）', () => {
  assert.equal(assertParamCount("SELECT '?' WHERE a = ?", [1]), true);
  assert.throws(() => assertParamCount('SELECT * FROM t WHERE a = ? AND b = ?', [1]), /不一致/);
});

/* ---------- 密钥位清单 / 读取 / 脱敏 ---------- */

test('密钥位清单：只登记名字/去向/用途，不含值；只允许三处存放地', () => {
  const manifest = loadSecretSlots();
  assert.equal(manifest.schema, 'secret-slots/1');
  assert.equal(manifest.storagePlaces.length, 3);
  assert.ok(manifest.slots.length >= 3);
  for (const s of manifest.slots) {
    assert.ok(s.name && s.purpose && Array.isArray(s.where) && s.where.length > 0);
    assert.ok(!('value' in s), '清单不得出现 value 字段');
    for (const w of s.where) assert.ok(manifest.storagePlaces.some((p) => p.id === w));
  }
  /* 清单文件文本里不得出现 32+ 位高熵疑似值 */
  const raw = fs.readFileSync(new URL('../contracts/密钥位清单.json', import.meta.url), 'utf8');
  assert.ok(!/[A-Za-z0-9+/=_-]{40,}/.test(raw), '清单里疑似写了长密钥值');
});

test('env 文件解析：export/引号/注释/空行', () => {
  const vals = parseEnvFile(`
# comment
AUTH_SECRET="abc123"
export DATA_ENCRYPTION_KEY='xyz789'
PLAIN=value # trailing
EMPTY=
  `);
  assert.deepEqual(vals, { AUTH_SECRET: 'abc123', DATA_ENCRYPTION_KEY: 'xyz789', PLAIN: 'value', EMPTY: '' });
});

test('密钥取值：CI 环境变量或 .local/env.local；状态永不返回密钥值', () => {
  const manifest = loadSecretSlots();
  const authSlot = manifest.slots.find((s) => s.name === 'AUTH_SECRET');
  assert.ok(authSlot);
  const env = { AUTH_SECRET: 'fake-ci-value-not-real' };
  assert.equal(readSecretValue(authSlot, { env }), 'fake-ci-value-not-real');
  assert.equal(readSecretValue(authSlot, { env: {}, envText: 'AUTH_SECRET=fake-local-value-not-real\n' }), 'fake-local-value-not-real');
  assert.throws(() => readSecretValue(authSlot, { env: {} }), SecretMissingError);

  const st = secretStatus(authSlot, { env, envText: 'AUTH_SECRET=fake-local-value-not-real\n' });
  assert.equal(st.ci, true);
  assert.equal(st.local, true);
  assert.equal(st.configured, true);
  assert.ok(!JSON.stringify(st).includes('fake-ci-value-not-real'));
  assert.ok(!JSON.stringify(st).includes('fake-local-value-not-real'));

  const platformSlot = manifest.slots.find((s) => s.name === 'SITE_ACCESS_PASSWORD');
  const pst = secretStatus(platformSlot, { env: {}, envText: '' });
  assert.equal(pst.configured, false);
  assert.equal(secretStatus(platformSlot, { platformConfigured: true }).configured, true);
  assert.throws(() => readSecretValue(platformSlot, { env: {} }), SecretMissingError);
});

test('必填密钥位缺失时一次性点名全部缺失项，不泄漏值', () => {
  const manifest = loadSecretSlots();
  const env = {
    AUTH_SECRET: 'fake-a1',
    DATA_ENCRYPTION_KEY: 'fake-b2',
  };
  assert.throws(
    () => assertRequiredSecrets(manifest, { env }),
    (err) => err instanceof SecretMissingError && /SITE_ACCESS_PASSWORD/.test(err.message) && !/fake-a1|fake-b2/.test(err.message),
  );
});

test('本机 .local/env.local：只读文件，不存在返回 null', () => {
  const none = readLocalEnvFile('/tmp/__not_exists_kaiwu_env_local__');
  assert.equal(none, null);
  const p = `/tmp/kaiwu-env-test-${process.pid}.local`;
  fs.writeFileSync(p, 'AUTH_SECRET=fake-local-file\n');
  try {
    const r = readLocalEnvFile(p);
    assert.equal(r.values.AUTH_SECRET, 'fake-local-file');
    assert.ok(typeof r.mtime === 'number');
  } finally {
    fs.rmSync(p, { force: true });
  }
});

test('脱敏：敏感键名整键抹掉，已知密钥值在任意字符串中出现也抹掉，循环引用不崩', () => {
  const secret = 'fake-secret-token-1234567890';
  const obj = {
    user: 'alice',
    password: 'p@ssw0rd',
    nested: { cookie: 'better-auth.session_token=abc', note: `leaked ${secret} here` },
    list: [`prefix-${secret}`, 1],
  };
  obj.self = obj;
  const out = redactObject(obj, { secrets: [secret] });
  assert.equal(out.user, 'alice');
  assert.equal(out.password, '[REDACTED]');
  assert.equal(out.nested.cookie, '[REDACTED]');
  assert.ok(!JSON.stringify(out).includes(secret));
  assert.ok(!JSON.stringify(out).includes('p@ssw0rd'));
  assert.equal(out.self, '[Circular]');
});

test('脱敏：共享引用正常展开（不误判循环），真循环才输出 [Circular]', () => {
  const shared = { safe: 'ok' };
  const out = redactObject({ a: shared, b: shared });
  assert.deepEqual(out, { a: { safe: 'ok' }, b: { safe: 'ok' } });
  const cyc = { name: 'x' };
  cyc.self = cyc;
  assert.equal(redactObject(cyc).self, '[Circular]');
});

test('文本脱敏：Bearer / Cookie / key=value 形状', () => {
  const text = `Authorization: Bearer abcdefghijklmnop\nCookie: better-auth.session_token=zzz\npassword=hunter2`;
  const out = redactText(text, []);
  assert.ok(!out.includes('abcdefghijklmnop'));
  assert.ok(!out.includes('hunter2'));
  assert.ok(!/session_token=zzz/.test(out));
  assert.match(out, /\[REDACTED\]/);
  for (const sample of ['session_token=raw-session-1', 'access_token=raw-access-2', 'x-api-key: raw-key-3', 'secret: raw-secret-4']) {
    const masked = redactText(`left ${sample} right`, []);
    assert.ok(!masked.includes('raw-'), `应抹掉：${sample} → ${masked}`);
  }
});