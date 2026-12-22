/**
 * F06 通知与推送层 · 模板渲染与转义
 * 安全来源：Twilio《Protect your users against email HTML injections》（用户输入嵌入 HTML 邮件前必须 HTML 转义）；
 *           MailTester SMTP Header Injection（邮件头禁止 CR/LF 等控制字符）。
 */
import { NotificationError } from './errors.mjs';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const PLACEHOLDER = /\{\{([^{}]*)\}\}/g;
const VALID_VAR_NAME = /^[A-Za-z0-9_.-]+$/;
const NESTED_PLACEHOLDER = /\{\{[^{}]*\{\{[^{}]*\}\}[^{}]*\}\}/;

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

function lookup(vars, path) {
  const direct = Object.prototype.hasOwnProperty.call(vars, path) ? vars[path] : undefined;
  if (direct !== undefined) return direct;
  if (!path.includes('.')) return undefined;
  let current = vars;
  for (const part of path.split('.')) {
    if (current === null || typeof current !== 'object' || !Object.prototype.hasOwnProperty.call(current, part)) return undefined;
    current = current[part];
  }
  return current;
}

/**
 * 渲染 {{var}} 占位符。html 模板传 escape=true（默认）防 HTML 注入；纯文本/主题传 escape=false。
 * 变量缺失抛 TEMPLATE_VAR_MISSING（默认严格模式，避免发出半成品通知）。
 */
export function renderTemplate(template, vars = {}, { escape = true } = {}) {
  if (typeof template !== 'string') throw new NotificationError('TEMPLATE_INVALID', '模板必须是字符串');
  if (vars === null || typeof vars !== 'object' || Array.isArray(vars)) {
    throw new NotificationError('INVALID_ARGUMENT', '模板变量必须是对象');
  }
  if (NESTED_PLACEHOLDER.test(template)) throw new NotificationError('TEMPLATE_SYNTAX_INVALID', '模板存在嵌套占位符');
  const names = new Set();
  for (const match of template.matchAll(PLACEHOLDER)) {
    const name = match[1].trim();
    if (!VALID_VAR_NAME.test(name)) throw new NotificationError('TEMPLATE_SYNTAX_INVALID', `占位符名称非法：{{${match[1]}}}`);
    names.add(name);
  }
  const rendered = template.replace(PLACEHOLDER, (_m, rawName) => {
    const name = rawName.trim();
    const value = lookup(vars, name);
    if (value === undefined || value === null) throw new NotificationError('TEMPLATE_VAR_MISSING', `模板变量缺失：${name}`);
    const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
    return escape ? escapeHtml(text) : text;
  });
  return rendered;
}

/** 邮件头字段（to/subject）校验：禁止 CR/LF/NUL 控制字符（防 SMTP 头注入）。 */
export function hasHeaderInjection(value) {
  return typeof value === 'string' && /[\r\n\u0000]/.test(value);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 校验 mail.md 契约形状 MailMessage = { to, subject, html, text? }。
 * 返回仅含契约字段的规范化副本。
 */
export function validateMailMessage(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    throw new NotificationError('INVALID_MESSAGE', '邮件消息必须是对象');
  }
  const { to, subject, html, text } = message;
  if (typeof to !== 'string' || to.trim() === '') throw new NotificationError('INVALID_RECIPIENT', 'to 必须是非空字符串');
  if (hasHeaderInjection(to)) throw new NotificationError('HEADER_INJECTION', 'to 含有禁止的换行/控制字符');
  if (!EMAIL.test(to.trim()) || to !== to.trim() || /\s/.test(to)) throw new NotificationError('INVALID_RECIPIENT', `to 不是合法邮箱地址：${to}`);
  if (typeof subject !== 'string' || subject.trim() === '') throw new NotificationError('INVALID_MESSAGE', 'subject 必须是非空字符串');
  if (hasHeaderInjection(subject)) throw new NotificationError('HEADER_INJECTION', 'subject 含有禁止的换行/控制字符');
  if (typeof html !== 'string' || html.trim() === '') throw new NotificationError('INVALID_MESSAGE', 'html 必须是非空字符串');
  if (text !== undefined && typeof text !== 'string') throw new NotificationError('INVALID_MESSAGE', 'text 必须是字符串');
  const out = { to, subject, html };
  if (text !== undefined) out.text = text;
  return out;
}
