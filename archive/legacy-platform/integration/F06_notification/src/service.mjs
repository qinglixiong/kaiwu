/**
 * F06 通知与推送层 · 多渠道通知服务（模板 → 渠道适配器 → 投递日志 + 幂等去重）
 * 契约锚：contracts/D08_port/contracts/mail.md（email 渠道把消息交给 MailSender；单收件人；正文由模板/调用方拼装）。
 * 边界：mail.md 的 MailSender 本身不认识模板；模板能力属于本层通知服务（由调用方注册模板与变量）。
 */
import { NotificationError } from './errors.mjs';
import { hasHeaderInjection, renderTemplate, validateMailMessage } from './template.mjs';

function createMemoryDedupeStore() {
  const set = new Set();
  return {
    async has(key) { return set.has(key); },
    async mark(key) { set.add(key); },
  };
}

function validateTemplateDefinition(def) {
  if (!def || typeof def !== 'object' || Array.isArray(def)) throw new NotificationError('TEMPLATE_INVALID', '模板定义必须是对象');
  const { subject, html, text } = def;
  if (typeof subject !== 'string' || subject.trim() === '') throw new NotificationError('TEMPLATE_INVALID', '模板必须有非空 subject');
  if (html === undefined && text === undefined) throw new NotificationError('TEMPLATE_INVALID', '模板至少要有 html 或 text');
  if (html !== undefined && (typeof html !== 'string' || html.trim() === '')) throw new NotificationError('TEMPLATE_INVALID', '模板 html 必须是非空字符串');
  if (text !== undefined && (typeof text !== 'string' || text.trim() === '')) throw new NotificationError('TEMPLATE_INVALID', '模板 text 必须是非空字符串');
  const out = { subject };
  if (html !== undefined) out.html = html;
  if (text !== undefined) out.text = text;
  return out;
}

/**
 * @param {{
 *   channels: Record<string, { send: (message: object) => Promise<unknown> }>,
 *   now?: () => number,
 *   idFactory?: () => string,
 *   dedupeStore?: { has: Function, mark: Function },
 * }} config
 */
function buildNotificationMessage({ def, vars, to, channel, template }) {
  const subject = renderTemplate(def.subject, vars, { escape: false });
  const html = def.html !== undefined ? renderTemplate(def.html, vars, { escape: true }) : undefined;
  const text = def.text !== undefined ? renderTemplate(def.text, vars, { escape: false }) : undefined;
  if (hasHeaderInjection(subject)) throw new NotificationError('HEADER_INJECTION', 'subject 含有禁止的换行/控制字符', { channel, template });
  let message = { to: to.trim(), subject, html, text };
  if (channel === 'email') {
    return validateMailMessage(message);
  }
  if (typeof to !== 'string' || hasHeaderInjection(to)) throw new NotificationError('HEADER_INJECTION', 'to 含有禁止的换行/控制字符', { channel, template });
  if (html === undefined && text === undefined) throw new NotificationError('INVALID_MESSAGE', '通知消息缺少正文', { channel, template });
  return message;
}

async function sendNotification({ channelMap, templates, dedupe, nextId, logEntry, now }, { channel, template, to, vars = {}, idempotencyKey } = {}) {
  const channelAdapter = channelMap.get(channel);
  if (!channelAdapter) throw new NotificationError('CHANNEL_UNKNOWN', `未知通知渠道：${String(channel)}`, { channel, template });
  const def = templates.get(template);
  if (!def) throw new NotificationError('TEMPLATE_UNKNOWN', `未知通知模板：${String(template)}`, { channel, template });
  if (typeof to !== 'string' || to.trim() === '') throw new NotificationError('INVALID_RECIPIENT', 'to 必须是非空字符串', { channel, template });
  if (idempotencyKey !== undefined && (typeof idempotencyKey !== 'string' || idempotencyKey.trim() === '')) {
    throw new NotificationError('INVALID_ARGUMENT', 'idempotencyKey 必须是非空字符串');
  }
  const dedupeScope = idempotencyKey !== undefined ? `${channel}\u0000${idempotencyKey}` : undefined;
  if (dedupeScope !== undefined && await dedupe.has(dedupeScope)) {
    return { id: null, status: 'duplicate', skipped: true, channel, template, to, at: now(), idempotencyKey };
  }
  const id = nextId();
  const at = now();
  try {
    const message = buildNotificationMessage({ def, vars, to, channel, template });
    try {
      await channelAdapter.send(message);
    } catch (err) {
      if (err instanceof NotificationError) throw err;
      throw new NotificationError('DELIVERY_FAILED', `渠道 ${channel} 发送失败：${err?.message ?? String(err)}`, { channel, template, cause: err });
    }
    logEntry({ id, channel, template, to: to.trim(), status: 'sent', at, ...(idempotencyKey !== undefined ? { idempotencyKey } : {}) });
    if (dedupeScope !== undefined) await dedupe.mark(dedupeScope);
    return { id, status: 'sent', channel, template, to: to.trim(), at };
  } catch (err) {
    const error = err instanceof NotificationError ? err : new NotificationError('DELIVERY_FAILED', err?.message ?? String(err), { channel, template, cause: err });
    logEntry({ id, channel, template, to: typeof to === 'string' ? to.trim() : to, status: 'failed', at, errorCode: error.code });
    throw error;
  }
}

export function createNotificationService(config) {
  const { channels = {}, now = Date.now, dedupeStore, idFactory } = config ?? {};
  if (typeof now !== 'function') throw new NotificationError('INVALID_CONFIG', 'now 必须是函数');
  const channelMap = new Map();
  for (const [name, channel] of Object.entries(channels)) {
    if (!channel || typeof channel.send !== 'function') throw new NotificationError('INVALID_CONFIG', `渠道 ${name} 必须提供 send 函数`);
    channelMap.set(name, channel);
  }
  const templates = new Map();
  const dedupe = dedupeStore ?? createMemoryDedupeStore();
  if (typeof dedupe.has !== 'function' || typeof dedupe.mark !== 'function') {
    throw new NotificationError('INVALID_CONFIG', 'dedupeStore 必须提供 has/mark');
  }
  const logs = [];
  let sequence = 0;
  const nextId = idFactory ?? (() => `ntf-${now().toString(36)}-${++sequence}`);

  function registerTemplate(name, definition) {
    if (typeof name !== 'string' || name.trim() === '') throw new NotificationError('TEMPLATE_INVALID', '模板名必须是非空字符串');
    templates.set(name, validateTemplateDefinition(definition));
  }

  function logEntry(entry) {
    logs.push(Object.freeze(entry));
  }

  /**
   * 渲染并发送通知。返回 { id, status: 'sent'|'duplicate', channel, template, to, at }。
   * 失败抛 NotificationError（渲染/校验/渠道错误），同时在投递日志留下 failed 记录；不占用幂等键，可重试。
   */
  const send = (args) => sendNotification({ channelMap, templates, dedupe, nextId, logEntry, now }, args);

  function log({ channel, status, limit } = {}) {
    let rows = logs;
    if (channel !== undefined) rows = rows.filter((r) => r.channel === channel);
    if (status !== undefined) rows = rows.filter((r) => r.status === status);
    if (limit !== undefined) {
      if (!Number.isInteger(limit) || limit < 0) throw new NotificationError('INVALID_ARGUMENT', 'limit 必须是非负整数');
      rows = limit === 0 ? [] : rows.slice(-limit);
    }
    return rows.map((r) => ({ ...r }));
  }

  function stats() {
    const byChannel = {};
    const byStatus = { sent: 0, failed: 0 };
    for (const r of logs) {
      byChannel[r.channel] = byChannel[r.channel] ?? { sent: 0, failed: 0 };
      byChannel[r.channel][r.status] += 1;
      byStatus[r.status] += 1;
    }
    return { total: logs.length, byChannel, byStatus };
  }

  return Object.freeze({ registerTemplate, send, log, stats, channels: () => [...channelMap.keys()], templates: () => [...templates.keys()] });
}
