/**
 * 邮件发送端口：业务只依赖"能发一封事务邮件"。
 * 具体通道（ZeptoMail / SMTP）藏在适配器后；凭据由组合根注入，不进日志。
 */

export interface MailMessage {
  to: string
  subject: string
  html: string
  /** 纯文本兜底（部分客户端不渲染 HTML） */
  text?: string
}

export interface MailSender {
  send(message: MailMessage): Promise<void>
}
