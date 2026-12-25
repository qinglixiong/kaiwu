/**
 * F06 通知与推送层 · 统一出口
 * 层内标准：governance/J02_docs/层内结构/F06_通知与推送层层内结构标准.md
 */
export { NotificationError } from './errors.mjs';
export { escapeHtml, renderTemplate, hasHeaderInjection, validateMailMessage } from './template.mjs';
export { createZeptoMailSender } from './mail-http.mjs';
export { createSmtpMailSender } from './mail-smtp.mjs';
export { createNotificationService } from './service.mjs';
