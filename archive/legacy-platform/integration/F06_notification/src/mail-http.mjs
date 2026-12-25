/**
 * F06 通知与推送层 · 邮件 HTTP 适配器（ZeptoMail v1.1 请求形状，可注入 fetch）
 * 权威来源：ZeptoMail Send Email API（POST /v1.1/email；Authorization: zoho-enczapikey <token>；
 *           from{address,name}、to[{email_address{address}}]、subject、htmlbody、textbody）；
 * 契约锚：contracts/D08_port/contracts/mail.md（MailSender.send(message): Promise<void>；单收件人；凭据不进日志）。
 */
import { NotificationError } from './errors.mjs';
import { hasHeaderInjection, validateMailMessage } from './template.mjs';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_ENDPOINT = 'https://api.zeptomail.com/v1.1/email';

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

/**
 * @param {{ token: string, from: string | { address: string, name?: string }, endpoint?: string, fetchImpl?: Function }} config
 * @returns {{ send: (message: { to: string, subject: string, html: string, text?: string }) => Promise<void> }}
 */
export function createZeptoMailSender(config) {
  const { token, from, endpoint = DEFAULT_ENDPOINT, fetchImpl = globalThis.fetch } = config ?? {};
  if (typeof token !== 'string' || token.trim() === '') throw new NotificationError('INVALID_CONFIG', 'token 必须是非空字符串');
  if (hasHeaderInjection(token)) throw new NotificationError('INVALID_CONFIG', 'token 含有非法控制字符');
  const fromAddress = normalizeFrom(from);
  if (typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint)) throw new NotificationError('INVALID_CONFIG', `endpoint 必须是 https 地址：${String(endpoint)}`);
  if (typeof fetchImpl !== 'function') throw new NotificationError('INVALID_CONFIG', 'fetchImpl 必须是函数');

  async function send(message) {
    const clean = validateMailMessage(message);
    const payload = {
      from: fromAddress,
      to: [{ email_address: { address: clean.to } }],
      subject: clean.subject,
      htmlbody: clean.html,
      ...(clean.text !== undefined ? { textbody: clean.text } : {}),
    };
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `zoho-enczapikey ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      throw new NotificationError('PROVIDER_ERROR', `ZeptoMail 请求失败：${err?.message ?? String(err)}`, { cause: err });
    }
    const status = response?.status;
    if (!Number.isInteger(status)) throw new NotificationError('PROVIDER_ERROR', 'ZeptoMail 响应缺少状态码');
    if (status < 200 || status >= 300) {
      throw new NotificationError('PROVIDER_ERROR', `ZeptoMail 返回 HTTP ${status}`, { status });
    }
  }

  return Object.freeze({ send, endpoint });
}
