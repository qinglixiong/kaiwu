/**
 * F06 通知与推送层 · SMTP 适配器（传输可注入）
 * 契约锚：contracts/D08_port/contracts/mail.md（MailSender.send(message): Promise<void>；单收件人；凭据不进日志）。
 * 权威来源：RFC 5321（SMTP：EHLO/MAIL FROM/RCPT TO/DATA/QUIT；354 收件开始；250 成功）、
 *           RFC 5322（消息头与多部分 MIME）、RFC 4616（AUTH PLAIN）。
 * 边界：传输层（socket/stream）经 `transport` 工厂注入；适配器只编排 SMTP 对话与消息拼装，不藏业务规则。
 */
import net from 'node:net';
import tls from 'node:tls';
import { randomUUID } from 'node:crypto';
import { NotificationError } from './errors.mjs';
import { hasHeaderInjection, validateMailMessage } from './template.mjs';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RETRYABLE_CODES = new Set(['421', '450', '451', '452', '550', '551', '552', '553', '554']);

function normalizeFrom(from) {
  if (typeof from === 'string') {
    if (!EMAIL.test(from) || hasHeaderInjection(from)) throw new NotificationError('INVALID_CONFIG', 'from 地址不合法');
    return { address: from };
  }
  if (!from || typeof from !== 'object' || typeof from.address !== 'string' || !EMAIL.test(from.address) || hasHeaderInjection(from.address)) {
    throw new NotificationError('INVALID_CONFIG', 'from 必须是合法邮箱地址或 { address, name }');
  }
  if (from.name !== undefined && (typeof from.name !== 'string' || hasHeaderInjection(from.name))) {
    throw new NotificationError('INVALID_CONFIG', 'from.name 必须是无换行的字符串');
  }
  return from.name !== undefined ? { address: from.address, name: from.name } : { address: from.address };
}

function statusCodeOf(response) {
  const m = String(response ?? '').match(/^(\d{3})/);
  return m ? m[1] : null;
}

function expectCode(response, expected, { step } = {}) {
  const code = statusCodeOf(response);
  if (!expected.includes(code)) {
    const retryable = code !== null && RETRYABLE_CODES.has(code);
    throw new NotificationError('PROVIDER_ERROR', `SMTP ${step} 返回 ${code ?? '未知状态'}`, { status: code, retryable });
  }
}

function buildRfcMessage({ from, fromName, message, host, now, messageId }) {
  const { to, subject, html, text } = message;
  const nl = '\r\n';
  const headers = [
    `From: ${fromName ? `${fromName} <${from}>` : from}`,
    `To: ${to}`,
    `Subject: ${subject}`,
    `Date: ${new Date(now()).toUTCString()}`,
    `Message-ID: <${messageId}@${host}>`,
    'MIME-Version: 1.0',
  ];
  if (text !== undefined && html !== undefined) {
    const boundary = `----=_kaiwu_${messageId}`;
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    const partPlain = ['Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: 8bit', '', text].join(nl);
    const partHtml = ['Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: 8bit', '', html].join(nl);
    const body = [
      `--${boundary}`, partPlain, '',
      `--${boundary}`, partHtml, '',
      `--${boundary}--`,
    ].join(nl);
    return `${headers.join(nl)}${nl}${nl}${body}`;
  }
  if (html !== undefined) {
    headers.push('Content-Type: text/html; charset=UTF-8');
    headers.push('Content-Transfer-Encoding: 8bit');
    return `${headers.join(nl)}${nl}${nl}${html}`;
  }
  headers.push('Content-Type: text/plain; charset=UTF-8');
  headers.push('Content-Transfer-Encoding: 8bit');
  return `${headers.join(nl)}${nl}${nl}${text ?? ''}`;
}

/**
 * 默认 socket 传输（node:net/tls）：建立会话并返回命令/原始发送/关闭三个方法。
 * 注入测试用假会话时不走本工厂；真实连接的超时/错误由本工厂归一为 PROVIDER_ERROR。
 */
function createNodeSmtpTransport({ host, port, secure, connectTimeoutMs }) {
  return async () => {
    const socket = secure
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });
    socket.setTimeout(connectTimeoutMs);
    await new Promise((resolve, reject) => {
      const onReady = () => resolve();
      socket.once('connect', onReady);
      if (secure) socket.once('secureConnect', onReady);
      socket.once('error', reject);
    });
    let buffer = '';
    const readResponse = () => new Promise((resolve, reject) => {
      const onData = (chunk) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split('\r\n');
        const pending = lines[lines.length - 2];
        if (pending && /^\d{3} /.test(pending)) {
          socket.off('data', onData);
          const full = buffer.trim();
          buffer = '';
          resolve(full);
        }
      };
      socket.on('data', onData);
      socket.once('error', reject);
    });
    const command = async (line) => {
      socket.write(`${line}\r\n`);
      return readResponse();
    };
    const sendRaw = async (raw) => {
      socket.write(`${raw}\r\n`);
      return readResponse();
    };
    const close = async () => { socket.destroy(); };
    // 读取服务器问候（220）
    const greeting = await readResponse();
    expectCode(greeting, ['220'], { step: 'greeting' });
    return { command, sendRaw, close };
  };
}

/**
 * @param {{
 *   host: string,
 *   port: number,
 *   secure?: boolean,
 *   ehloHost?: string,
 *   username?: string,
 *   password?: string,
 *   from: string | { address: string, name?: string },
 *   transport?: () => Promise<{ command: Function, sendRaw: Function, close: Function }>,
 *   now?: () => number,
 * }} config
 * @returns {{ send: (message: { to: string, subject: string, html: string, text?: string }) => Promise<void> }}
 */
export function createSmtpMailSender(config) {
  const {
    host,
    port,
    secure = false,
    ehloHost = 'localhost',
    username,
    password,
    from,
    transport,
    now = Date.now,
  } = config ?? {};
  if (typeof host !== 'string' || host.trim() === '') throw new NotificationError('INVALID_CONFIG', 'host 必须是非空字符串');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new NotificationError('INVALID_CONFIG', 'port 必须是 1..65535 整数');
  if (typeof ehloHost !== 'string' || ehloHost.trim() === '') throw new NotificationError('INVALID_CONFIG', 'ehloHost 必须是非空字符串');
  const fromAddress = normalizeFrom(from);
  if (username !== undefined && (typeof username !== 'string' || username.trim() === '')) {
    throw new NotificationError('INVALID_CONFIG', 'username 必须是非空字符串');
  }
  if (password !== undefined && (typeof password !== 'string' || password.trim() === '')) {
    throw new NotificationError('INVALID_CONFIG', 'password 必须是非空字符串');
  }
  if (typeof now !== 'function') throw new NotificationError('INVALID_CONFIG', 'now 必须是函数');
  const hasAuth = username !== undefined;
  if (hasAuth && password === undefined) throw new NotificationError('INVALID_CONFIG', 'SMTP 鉴权需要 password');
  if (transport !== undefined && typeof transport !== 'function') {
    throw new NotificationError('INVALID_CONFIG', 'transport 必须是函数');
  }
  const connect = transport ?? createNodeSmtpTransport({ host, port, secure, connectTimeoutMs: 10000 });

  async function send(message) {
    const clean = validateMailMessage(message);
    const session = await connect();
    try {
      const ehloResponse = await session.command(`EHLO ${ehloHost}`);
      expectCode(ehloResponse, ['250'], { step: 'EHLO' });
      if (hasAuth) {
        const credentials = Buffer.from(`\0${username}\0${password}`, 'utf8').toString('base64');
        const authResponse = await session.command(`AUTH PLAIN ${credentials}`);
        expectCode(authResponse, ['235'], { step: 'AUTH' });
      }
      const mailResponse = await session.command(`MAIL FROM:<${fromAddress.address}>`);
      expectCode(mailResponse, ['250'], { step: 'MAIL FROM' });
      const rcptResponse = await session.command(`RCPT TO:<${clean.to}>`);
      expectCode(rcptResponse, ['250', '251'], { step: 'RCPT TO' });
      const dataResponse = await session.command('DATA');
      expectCode(dataResponse, ['354'], { step: 'DATA' });
      const messageId = randomUUID();
      const rfcMessage = buildRfcMessage({
        from: fromAddress.address,
        fromName: fromAddress.name,
        message: clean,
        host,
        now,
        messageId,
      });
      const sentResponse = await session.sendRaw(`${rfcMessage}\r\n.`);
      expectCode(sentResponse, ['250'], { step: 'message' });
      await session.command('QUIT');
    } catch (err) {
      if (err instanceof NotificationError) throw err;
      throw new NotificationError('PROVIDER_ERROR', `SMTP 会话失败：${err?.message ?? String(err)}`, { cause: err });
    } finally {
      await session.close();
    }
  }

  return Object.freeze({ send, host, port, secure });
}
