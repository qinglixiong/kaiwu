/**
 * F06 通知与推送层单测：正常/边界/失败/确定性。
 * 运行：node --test F_infrastructure/F06_notification/tests/notification.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NotificationError,
  createNotificationService,
  createZeptoMailSender,
  escapeHtml,
  hasHeaderInjection,
  renderTemplate,
  validateMailMessage,
} from '../src/index.mjs';

function fakeMailer() {
  const sent = [];
  return {
    sent,
    async send(message) { sent.push(message); },
  };
}

test('escapeHtml 转义五个字符；renderTemplate 默认 HTML 转义、文本模式不转义', () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
  const vars = { name: '张三', code: '<script>alert("x")</script>' };
  assert.equal(renderTemplate('你好，{{ name }}！', vars), '你好，张三！');
  assert.equal(renderTemplate('<p>{{code}}</p>', vars), '<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</p>');
  assert.equal(renderTemplate('<p>{{code}}</p>', vars, { escape: false }), '<p><script>alert("x")</script></p>');
  assert.equal(renderTemplate('{{a}}/{{b}}/{{a}}', { a: 1, b: 'x' }), '1/x/1');
  assert.equal(renderTemplate('{{ user.name }}', { user: { name: '李四' } }), '李四');
  assert.equal(renderTemplate('无占位符', {}), '无占位符');
  assert.equal(renderTemplate('{{obj}}', { obj: { k: 1 } }), '{&quot;k&quot;:1}');
});

test('renderTemplate 失败路径：变量缺失（undefined/null）、非法模板语法、非对象变量', () => {
  assert.throws(() => renderTemplate('{{ missing }}', {}), (e) => e instanceof NotificationError && e.code === 'TEMPLATE_VAR_MISSING' && /missing/.test(e.message));
  assert.throws(() => renderTemplate('{{a}}', { a: null }), (e) => e.code === 'TEMPLATE_VAR_MISSING');
  assert.throws(() => renderTemplate('{{ }}', {}), (e) => e.code === 'TEMPLATE_SYNTAX_INVALID');
  assert.throws(() => renderTemplate('{{ bad name! }}', {}), (e) => e.code === 'TEMPLATE_SYNTAX_INVALID');
  assert.throws(() => renderTemplate('{{ a {{b}} }}', { a: 1, b: 2 }), (e) => e.code === 'TEMPLATE_SYNTAX_INVALID');
  assert.throws(() => renderTemplate(123, {}), (e) => e.code === 'TEMPLATE_INVALID');
  assert.throws(() => renderTemplate('x', null), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => renderTemplate('x', []), (e) => e.code === 'INVALID_ARGUMENT');
});

test('validateMailMessage：契约形状通过；缺 html/空 subject/非法收件人/头注入分别报错', () => {
  assert.deepEqual(validateMailMessage({ to: 'u@example.com', subject: '主题', html: '<p>hi</p>', extra: '丢弃' }), {
    to: 'u@example.com', subject: '主题', html: '<p>hi</p>',
  });
  assert.deepEqual(validateMailMessage({ to: 'u@example.com', subject: 's', html: '<p>x</p>', text: 'x' }), {
    to: 'u@example.com', subject: 's', html: '<p>x</p>', text: 'x',
  });
  const code = (fn) => assert.throws(fn, (e) => e instanceof NotificationError);
  code(() => validateMailMessage(null));
  assert.throws(() => validateMailMessage({ to: 'u@example.com', subject: 's' }), (e) => e.code === 'INVALID_MESSAGE');
  assert.throws(() => validateMailMessage({ to: 'u@example.com', subject: 's', html: '<p>x</p>', text: 1 }), (e) => e.code === 'INVALID_MESSAGE');
  assert.throws(() => validateMailMessage({ to: 'not-an-email', subject: 's', html: 'h' }), (e) => e.code === 'INVALID_RECIPIENT');
  assert.throws(() => validateMailMessage({ to: 'a b@example.com', subject: 's', html: 'h' }), (e) => e.code === 'INVALID_RECIPIENT');
  assert.throws(() => validateMailMessage({ to: 'u@example.com', subject: 's\nBcc: x@evil.com', html: 'h' }), (e) => e.code === 'HEADER_INJECTION');
  assert.throws(() => validateMailMessage({ to: 'u@example.com\r\nBcc: x@evil.com', subject: 's', html: 'h' }), (e) => e.code === 'HEADER_INJECTION');
  assert.throws(() => validateMailMessage({ to: 'u@example.com', subject: '  ', html: 'h' }), (e) => e.code === 'INVALID_MESSAGE');
  assert.equal(hasHeaderInjection('ok'), false);
  assert.equal(hasHeaderInjection('a\rb'), true);
  assert.equal(hasHeaderInjection('a\u0000b'), true);
});

test('通知服务 email 渠道：渲染 subject/html/text → 交给 MailSender，只传契约字段，返回发送记录', async () => {
  let clock = 5000;
  const mailer = fakeMailer();
  const service = createNotificationService({ channels: { email: mailer }, now: () => clock });
  service.registerTemplate('welcome', {
    subject: '欢迎 {{name}}',
    html: '<p>你好 {{name}}，验证码 <b>{{code}}</b></p>',
    text: '你好 {{name}}，验证码 {{code}}',
  });
  const rec = await service.send({ channel: 'email', template: 'welcome', to: 'u@example.com', vars: { name: '王五', code: '<b>123</b>' } });
  assert.deepEqual(rec, { id: 'ntf-3uw-1', status: 'sent', channel: 'email', template: 'welcome', to: 'u@example.com', at: 5000 });
  assert.equal(mailer.sent.length, 1);
  assert.deepEqual(mailer.sent[0], {
    to: 'u@example.com',
    subject: '欢迎 王五',
    html: '<p>你好 王五，验证码 <b>&lt;b&gt;123&lt;/b&gt;</b></p>',
    text: '你好 王五，验证码 <b>123</b>',
  });
  assert.deepEqual(Object.keys(mailer.sent[0]).sort(), ['html', 'subject', 'text', 'to']);

  clock = 6000;
  service.registerTemplate('plain', { subject: '纯文本', html: '<p>仅 html</p>' });
  await service.send({ channel: 'email', template: 'plain', to: 'u@example.com' });
  assert.equal('text' in mailer.sent[1], false);
  assert.deepEqual(service.stats(), { total: 2, byChannel: { email: { sent: 2, failed: 0 } }, byStatus: { sent: 2, failed: 0 } });
});

test('HTML 注入防护：变量里的标签被转义后进入 html；主题不转义 HTML 但拒绝换行', async () => {
  const mailer = fakeMailer();
  const service = createNotificationService({ channels: { email: mailer } });
  service.registerTemplate('notice', { subject: '{{title}}', html: '<div>{{body}}</div>' });
  await service.send({
    channel: 'email', template: 'notice', to: 'u@example.com',
    vars: { title: '重要<b>通知</b>', body: '<img src=x onerror="alert(1)">' },
  });
  assert.equal(mailer.sent[0].subject, '重要<b>通知</b>');
  assert.equal(mailer.sent[0].html, '<div>&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</div>');

  await assert.rejects(
    service.send({ channel: 'email', template: 'notice', to: 'u@example.com', vars: { title: 'hi\r\nBcc: evil@x.com', body: 'ok' } }),
    (e) => e instanceof NotificationError && e.code === 'HEADER_INJECTION',
  );
  assert.equal(mailer.sent.length, 1);
  assert.equal(service.log({ status: 'failed' }).length, 1);
  assert.equal(service.log({ status: 'failed' })[0].errorCode, 'HEADER_INJECTION');
});

test('通知服务：未知渠道/未知模板/非法模板注册/非法渠道注册/非法收件人', async () => {
  const service = createNotificationService({ channels: { email: fakeMailer() } });
  service.registerTemplate('t', { subject: 's', html: 'h' });
  await assert.rejects(service.send({ channel: 'pigeon', template: 't', to: 'u@example.com' }), (e) => e.code === 'CHANNEL_UNKNOWN');
  await assert.rejects(service.send({ channel: 'email', template: 'nope', to: 'u@example.com' }), (e) => e.code === 'TEMPLATE_UNKNOWN');
  await assert.rejects(service.send({ channel: 'email', template: 't', to: '' }), (e) => e.code === 'INVALID_RECIPIENT');
  await assert.rejects(service.send({ channel: 'email', template: 't', to: 'u@example.com\r\nX: y', vars: {} }), (e) => e.code === 'HEADER_INJECTION');
  await assert.rejects(service.send({ channel: 'email', template: 't', to: 'u@example.com', idempotencyKey: '' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => service.registerTemplate('', { subject: 's', html: 'h' }), (e) => e.code === 'TEMPLATE_INVALID');
  assert.throws(() => service.registerTemplate('a', { subject: '', html: 'h' }), (e) => e.code === 'TEMPLATE_INVALID');
  assert.throws(() => service.registerTemplate('b', { subject: 's' }), (e) => e.code === 'TEMPLATE_INVALID');
  assert.throws(() => service.registerTemplate('c', { subject: 's', html: '  ' }), (e) => e.code === 'TEMPLATE_INVALID');
  assert.throws(() => service.registerTemplate('d', { subject: 's', text: '' }), (e) => e.code === 'TEMPLATE_INVALID');
  assert.throws(() => createNotificationService({ channels: { bad: {} } }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createNotificationService({ now: 1 }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createNotificationService({ dedupeStore: {} }), (e) => e.code === 'INVALID_CONFIG');
  assert.deepEqual(service.templates(), ['t']);
  assert.deepEqual(service.channels(), ['email']);
});

test('去重：同幂等键同渠道只发一次，第二次返回 duplicate 且渠道不再调用；不同键/无键正常发送', async () => {
  const mailer = fakeMailer();
  const service = createNotificationService({ channels: { email: mailer }, now: () => 100 });
  service.registerTemplate('t', { subject: 's', html: 'h' });
  const first = await service.send({ channel: 'email', template: 't', to: 'u@example.com', idempotencyKey: 'order-1' });
  assert.equal(first.status, 'sent');
  const second = await service.send({ channel: 'email', template: 't', to: 'u@example.com', idempotencyKey: 'order-1' });
  assert.deepEqual(second, { id: null, status: 'duplicate', skipped: true, channel: 'email', template: 't', to: 'u@example.com', at: 100, idempotencyKey: 'order-1' });
  assert.equal(mailer.sent.length, 1);
  await service.send({ channel: 'email', template: 't', to: 'u@example.com', idempotencyKey: 'order-2' });
  await service.send({ channel: 'email', template: 't', to: 'u@example.com' });
  await service.send({ channel: 'email', template: 't', to: 'u@example.com' });
  assert.equal(mailer.sent.length, 4);
  assert.equal(service.log({ status: 'sent' }).length, 4);
});

test('渠道失败：包装为 DELIVERY_FAILED（保留 cause/渠道/模板），记录失败日志，不占用幂等键可重试成功', async () => {
  let fail = true;
  const sent = [];
  const flaky = {
    async send(message) {
      if (fail) { fail = false; throw new Error('SMTP 554'); }
      sent.push(message);
    },
  };
  const service = createNotificationService({ channels: { email: flaky } });
  service.registerTemplate('t', { subject: 's', html: 'h' });
  await assert.rejects(
    service.send({ channel: 'email', template: 't', to: 'u@example.com', idempotencyKey: 'k1' }),
    (e) => e instanceof NotificationError && e.code === 'DELIVERY_FAILED' && e.channel === 'email' && e.template === 't' && /SMTP 554/.test(e.message),
  );
  assert.equal(service.log({ status: 'failed' }).length, 1);
  const retry = await service.send({ channel: 'email', template: 't', to: 'u@example.com', idempotencyKey: 'k1' });
  assert.equal(retry.status, 'sent');
  assert.equal(sent.length, 1);
  // 渠道抛 NotificationError 原样透传
  const upstream = createNotificationService({ channels: { email: { async send() { throw new NotificationError('PROVIDER_ERROR', '上游拒绝', { status: 500 }); } } } });
  upstream.registerTemplate('t', { subject: 's', html: 'h' });
  await assert.rejects(upstream.send({ channel: 'email', template: 't', to: 'u@example.com' }), (e) => e.code === 'PROVIDER_ERROR' && e.status === 500);
});

test('多渠道：sms/push/inapp 适配器共用服务；仅 text 的模板可用于非 email 渠道，email 渠道报 INVALID_MESSAGE', async () => {
  const got = { sms: [], push: [], inapp: [], email: [] };
  const mk = (name) => ({ async send(msg) { got[name].push(msg); } });
  const service = createNotificationService({ channels: { sms: mk('sms'), push: mk('push'), inapp: mk('inapp'), email: mk('email') } });
  service.registerTemplate('code', { subject: '验证码', text: '您的验证码是 {{code}}，5 分钟内有效' });
  await service.send({ channel: 'sms', template: 'code', to: '13800000000', vars: { code: 123456 } });
  assert.deepEqual(got.sms[0], { to: '13800000000', subject: '验证码', html: undefined, text: '您的验证码是 123456，5 分钟内有效' });
  await service.send({ channel: 'inapp', template: 'code', to: 'user-1', vars: { code: 999 } });
  assert.equal(got.inapp[0].text, '您的验证码是 999，5 分钟内有效');
  await assert.rejects(service.send({ channel: 'email', template: 'code', to: 'u@example.com', vars: { code: 1 } }), (e) => e.code === 'INVALID_MESSAGE');
  assert.equal(got.email.length, 0);
});

test('投递日志与统计：按渠道/状态过滤、limit 取末尾、返回副本、失败/成功计数', async () => {
  let clock = 100;
  const channels = {
    email: { async send(m) { if (m.to === 'bad@example.com') throw new Error('被拒'); } },
    sms: { async send() {} },
  };
  const service = createNotificationService({ channels, now: () => clock });
  service.registerTemplate('t', { subject: 's', html: 'h' });
  await service.send({ channel: 'email', template: 't', to: 'a@example.com' });
  clock = 200;
  await assert.rejects(service.send({ channel: 'email', template: 't', to: 'bad@example.com' }));
  clock = 300;
  await service.send({ channel: 'sms', template: 't', to: '138' });
  const all = service.log();
  assert.equal(all.length, 3);
  assert.deepEqual(all.map((r) => [r.id, r.channel, r.status, r.at]), [
    ['ntf-2s-1', 'email', 'sent', 100],
    ['ntf-5k-2', 'email', 'failed', 200],
    ['ntf-8c-3', 'sms', 'sent', 300],
  ]);
  all[0].status = 'hacked';
  assert.equal(service.log()[0].status, 'sent');
  assert.equal(service.log({ channel: 'email' }).length, 2);
  assert.equal(service.log({ status: 'failed' }).length, 1);
  assert.deepEqual(service.log({ channel: 'sms', limit: 1 }).map((r) => r.to), ['138']);
  assert.equal(service.log({ limit: 0 }).length, 0);
  assert.throws(() => service.log({ limit: -1 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.deepEqual(service.stats(), { total: 3, byChannel: { email: { sent: 1, failed: 1 }, sms: { sent: 1, failed: 0 } }, byStatus: { sent: 2, failed: 1 } });
});

test('可注入去重存储与 idFactory：作用域按渠道+幂等键隔离', async () => {
  const keys = [];
  const dedupeStore = {
    async has(k) { return keys.includes(k); },
    async mark(k) { keys.push(k); },
  };
  let n = 0;
  const service = createNotificationService({
    channels: { email: { async send() {} }, sms: { async send() {} } },
    dedupeStore,
    idFactory: () => `fixed-${++n}`,
  });
  service.registerTemplate('t', { subject: 's', html: 'h' });
  assert.equal((await service.send({ channel: 'email', template: 't', to: 'u@example.com', idempotencyKey: 'same' })).status, 'sent');
  assert.equal((await service.send({ channel: 'sms', template: 't', to: '138', idempotencyKey: 'same' })).status, 'sent');
  assert.equal((await service.send({ channel: 'email', template: 't', to: 'u@example.com', idempotencyKey: 'same' })).status, 'duplicate');
  assert.deepEqual(keys, ['email\u0000same', 'sms\u0000same']);
});

test('ZeptoMail 发送器：请求 URL/头/体与 API 形状一致，2xx 返回 undefined，token 不出现在错误消息', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return { status: 200, ok: true }; };
  const sender = createZeptoMailSender({ token: 'tok-secret', from: { address: 'no-reply@example.com', name: '开物' }, fetchImpl });
  const result = await sender.send({ to: 'u@example.com', subject: '主题', html: '<p>hi</p>', text: 'hi' });
  assert.equal(result, undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.zeptomail.com/v1.1/email');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(calls[0].init.headers, {
    Authorization: 'zoho-enczapikey tok-secret',
    'Content-Type': 'application/json',
    Accept: 'application/json',
  });
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    from: { address: 'no-reply@example.com', name: '开物' },
    to: [{ email_address: { address: 'u@example.com' } }],
    subject: '主题',
    htmlbody: '<p>hi</p>',
    textbody: 'hi',
  });
  await sender.send({ to: 'u@example.com', subject: '主题', html: '<p>hi</p>' });
  assert.equal('textbody' in JSON.parse(calls[1].init.body), false);
});

test('ZeptoMail 发送器：自定义国内端点；HTTP 非 2xx 与网络错误 → PROVIDER_ERROR（带 status，无 token）；配置校验', async () => {
  const sender = createZeptoMailSender({
    token: 'tok-secret', from: 'no-reply@example.com',
    endpoint: 'https://api.zeptomail.com.cn/v1.1/email',
    fetchImpl: async (url) => (url.includes('.com.cn') ? { status: 202 } : { status: 500 }),
  });
  await sender.send({ to: 'u@example.com', subject: 's', html: 'h' });

  const deny = createZeptoMailSender({ token: 'tok-secret', from: 'no-reply@example.com', fetchImpl: async () => ({ status: 401 }) });
  await assert.rejects(deny.send({ to: 'u@example.com', subject: 's', html: 'h' }), (e) => {
    assert.equal(e.code, 'PROVIDER_ERROR');
    assert.equal(e.status, 401);
    assert.equal(/tok-secret/.test(e.message), false);
    return true;
  });
  const broken = createZeptoMailSender({ token: 't', from: 'no-reply@example.com', fetchImpl: async () => { throw new Error('ECONNREFUSED'); } });
  await assert.rejects(broken.send({ to: 'u@example.com', subject: 's', html: 'h' }), (e) => e.code === 'PROVIDER_ERROR' && /ECONNREFUSED/.test(e.message));

  assert.throws(() => createZeptoMailSender({ token: '', from: 'a@b.com' }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createZeptoMailSender({ token: 'x', from: 'not-email' }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createZeptoMailSender({ token: 'x', from: { address: 'a@b.com', name: 'bad\r\nname' } }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createZeptoMailSender({ token: 'x', from: 'a@b.com', endpoint: 'http://insecure' }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createZeptoMailSender({ token: 'x', from: 'a@b.com', fetchImpl: null }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createZeptoMailSender({ token: 'x\r\ny', from: 'a@b.com' }), (e) => e.code === 'INVALID_CONFIG');
});

test('ZeptoMail 发送器：发送前校验消息，头注入/非法收件人不发请求', async () => {
  let hits = 0;
  const sender = createZeptoMailSender({ token: 't', from: { address: 'no-reply@example.com' }, fetchImpl: async () => { hits += 1; return { status: 200 }; } });
  await assert.rejects(sender.send({ to: 'u@example.com', subject: 's\r\nBcc: evil@x.com', html: 'h' }), (e) => e.code === 'HEADER_INJECTION');
  await assert.rejects(sender.send({ to: 'u@example.com\n', subject: 's', html: 'h' }), (e) => e.code === 'HEADER_INJECTION');
  await assert.rejects(sender.send({ to: 'bad', subject: 's', html: 'h' }), (e) => e.code === 'INVALID_RECIPIENT');
  await assert.rejects(sender.send({ to: 'u@example.com', subject: 's' }), (e) => e.code === 'INVALID_MESSAGE');
  assert.equal(hits, 0);
  await sender.send({ to: 'u@example.com', subject: 's', html: 'h' });
  assert.equal(hits, 1);
});

test('端到端：通知服务 email 渠道接 ZeptoMail 适配器（注入假 fetch）', async () => {
  const calls = [];
  const sender = createZeptoMailSender({
    token: 'tok', from: { address: 'no-reply@example.com', name: '开物' },
    fetchImpl: async (url, init) => { calls.push(JSON.parse(init.body)); return { status: 200 }; },
  });
  const service = createNotificationService({ channels: { email: sender } });
  service.registerTemplate('reset', { subject: '重置 {{app}} 密码', html: '<p>链接：{{link}}</p>', text: '链接：{{link}}' });
  const rec = await service.send({ channel: 'email', template: 'reset', to: 'u@example.com', vars: { app: '开物', link: 'https://app.example/reset?t=1&u="x"' } });
  assert.equal(rec.status, 'sent');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].subject, '重置 开物 密码');
  assert.equal(calls[0].htmlbody, '<p>链接：https://app.example/reset?t=1&amp;u=&quot;x&quot;</p>');
  assert.equal(calls[0].textbody, '链接：https://app.example/reset?t=1&u="x"');
});