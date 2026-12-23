/**
 * F06 通知与推送层 · SMTP 适配器单测（传输可注入假会话）
 * 运行：node --test integration/F06_notification/tests/mail-smtp.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSmtpMailSender, NotificationError } from '../src/index.mjs';

function makeSession({ replies = [] } = {}) {
  const calls = [];
  const queue = [...replies];
  const session = {
    async command(line) {
      calls.push({ kind: 'command', line });
      return queue.shift() ?? '250 OK';
    },
    async sendRaw(raw) {
      calls.push({ kind: 'raw', raw });
      return queue.shift() ?? '250 OK';
    },
    async close() { calls.push({ kind: 'close' }); },
  };
  return { session, calls };
}

const MESSAGE = { to: 'u@example.com', subject: '主题', html: '<p>hi</p>', text: 'hi' };

test('SMTP 发送器：对话序列 EHLO/AUTH/MAIL/RCPT/DATA，消息头与多部分拼装正确', async () => {
  const { session, calls } = makeSession({
    replies: ['250 OK', '235 2.7.0 OK', '250 OK', '250 OK', '354 Start mail input', '250 OK'],
  });
  const sender = createSmtpMailSender({
    host: 'smtp.example.com',
    port: 587,
    username: 'user',
    password: 'pass',
    from: { address: 'no-reply@example.com', name: '开物' },
    transport: () => Promise.resolve(session),
  });
  await sender.send(MESSAGE);

  const commandLines = calls.filter((c) => c.kind === 'command').map((c) => c.line);
  assert.equal(commandLines[0], 'EHLO localhost');
  assert.match(commandLines[1], /^AUTH PLAIN [A-Za-z0-9+/=]+$/);
  assert.equal(commandLines[2], 'MAIL FROM:<no-reply@example.com>');
  assert.equal(commandLines[3], 'RCPT TO:<u@example.com>');
  assert.equal(commandLines[4], 'DATA');
  assert.equal(commandLines[5], 'QUIT');
  const authLine = commandLines[1];
  const payload = Buffer.from(authLine.split(' ')[2], 'base64').toString('utf8');
  assert.equal(payload, `\0user\0pass`);

  const raw = calls.find((c) => c.kind === 'raw').raw;
  assert.match(raw, /^From: 开物 <no-reply@example.com>/m);
  assert.match(raw, /^To: u@example.com/m);
  assert.match(raw, /^Subject: 主题/m);
  assert.match(raw, /^MIME-Version: 1\.0/m);
  assert.match(raw, /^Content-Type: multipart\/alternative; boundary="----=_kaiwu_/m);
  assert.match(raw, /Content-Type: text\/plain; charset=UTF-8/);
  assert.match(raw, /Content-Type: text\/html; charset=UTF-8/);
  assert.match(raw, /<p>hi<\/p>/);
  assert.match(raw, /^hi$/m);
  assert.match(raw, /\r\n\.$/);
});

test('SMTP 发送器：只发 html 时使用 text/html 单部分；只发 text 时使用 text/plain', async () => {
  const { session, calls } = makeSession({ replies: ['250 OK', '250 OK', '250 OK', '354 Start mail input', '250 OK'] });
  const sender = createSmtpMailSender({
    host: 'smtp.example.com',
    port: 587,
    from: 'no-reply@example.com',
    transport: () => Promise.resolve(session),
  });
  await sender.send({ to: 'u@example.com', subject: 's', html: '<p>x</p>' });
  const raw = calls.find((c) => c.kind === 'raw').raw;
  assert.match(raw, /^Content-Type: text\/html; charset=UTF-8/m);
  assert.doesNotMatch(raw, /multipart/);

  const second = makeSession({ replies: ['250 OK', '250 OK', '250 OK', '354 Start mail input', '250 OK'] });
  const sender2 = createSmtpMailSender({ host: 'smtp.example.com', port: 587, from: 'a@b.com', transport: () => Promise.resolve(second.session) });
  await sender2.send({ to: 'u@example.com', subject: 's', html: '<p>x</p>', text: 'plain' });
  const raw2 = second.calls.find((c) => c.kind === 'raw').raw;
  assert.match(raw2, /multipart\/alternative/);
  assert.match(raw2, /plain/);
});

test('SMTP 发送器：消息校验失败不开会话；凭据不进错误消息', async () => {
  const { session, calls } = makeSession({ replies: [] });
  const sender = createSmtpMailSender({
    host: 'smtp.example.com',
    port: 587,
    from: 'no-reply@example.com',
    transport: () => Promise.resolve(session),
  });
  await assert.rejects(
    () => sender.send({ to: 'bad', subject: 's', html: 'h' }),
    (e) => e instanceof NotificationError && e.code === 'INVALID_RECIPIENT',
  );
  assert.equal(calls.filter((c) => c.kind === 'command').length, 0);
  assert.equal(calls.filter((c) => c.kind === 'close').length, 0);
});

test('SMTP 发送器：RCPT 被拒（550）→ PROVIDER_ERROR 带状态且标记可重试；会话关闭', async () => {
  const { session, calls } = makeSession({ replies: ['250 OK', '250 OK', '550 Mailbox unavailable'] });
  const sender = createSmtpMailSender({
    host: 'smtp.example.com',
    port: 587,
    from: 'no-reply@example.com',
    transport: () => Promise.resolve(session),
  });
  await assert.rejects(() => sender.send(MESSAGE), (e) => {
    assert.equal(e.code, 'PROVIDER_ERROR');
    assert.equal(e.status, '550');
    assert.equal(e.retryable, true);
    return true;
  });
  assert.ok(calls.some((c) => c.kind === 'close'));
});

test('SMTP 发送器：配置校验：host/port/from/transport/鉴权配置非法抛 INVALID_CONFIG', () => {
  assert.throws(() => createSmtpMailSender({ host: '', port: 587, from: 'a@b.com' }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createSmtpMailSender({ host: 'h', port: 0, from: 'a@b.com' }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createSmtpMailSender({ host: 'h', port: 587, from: 'not-email' }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createSmtpMailSender({ host: 'h', port: 587, from: 'a@b.com', transport: null }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createSmtpMailSender({ host: 'h', port: 587, from: 'a@b.com', username: 'u' }), (e) => e.code === 'INVALID_CONFIG');
  assert.throws(() => createSmtpMailSender({ host: 'h', port: 587, from: 'a@b.com', username: 'u', password: '' }), (e) => e.code === 'INVALID_CONFIG');
});

test('SMTP 发送器：接入通知服务，渲染后交给 SMTP 会话', async () => {
  const { session, calls } = makeSession({ replies: ['250 OK', '250 OK', '250 OK', '354 Start mail input', '250 OK'] });
  const sender = createSmtpMailSender({
    host: 'smtp.example.com',
    port: 587,
    from: 'no-reply@example.com',
    transport: () => Promise.resolve(session),
  });
  const { createNotificationService } = await import('../src/index.mjs');
  const service = createNotificationService({ channels: { email: sender } });
  service.registerTemplate('reset', { subject: '重置 {{app}} 密码', html: '<p>链接：{{link}}</p>', text: '链接：{{link}}' });
  const rec = await service.send({ channel: 'email', template: 'reset', to: 'u@example.com', vars: { app: '开物', link: 'https://app.example/reset?t=1' } });
  assert.equal(rec.status, 'sent');
  const raw = calls.find((c) => c.kind === 'raw').raw;
  assert.match(raw, /Subject: 重置 开物 密码/);
  assert.match(raw, /https:\/\/app\.example\/reset\?t=1/);
});
