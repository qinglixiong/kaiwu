/**
 * F06 通知与推送层 · 统一出口
 * 层内标准：F_infrastructure/F06_notification/docs/层内结构标准.md
 */
export { NotificationError } from './errors.mjs';
export { escapeHtml, renderTemplate, hasHeaderInjection, validateMailMessage } from './template.mjs';
export { createZeptoMailSender } from './mail-http.mjs';
export { createNotificationService } from './service.mjs';