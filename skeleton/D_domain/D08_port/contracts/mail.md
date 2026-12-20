# Mail 契约（D08 端口）

状态：冻结（Wave 0 自旧地基 foundation/kernel/ports/mail.contract.md 迁移）
一句话：业务只依赖"能发一封事务邮件"，通道（ZeptoMail / SMTP）归适配器。

## 接口面
- `MailMessage = { to: string; subject: string; html: string; text?: string }`
- `MailSender.send(message: MailMessage): Promise<void>`

## 行为条款
- 只发事务邮件（找回密码、邀请、通知），不发营销群发。
- `text` 是纯文本兜底，建议必填（部分客户端不渲染 HTML）。
- 凭据由装配根注入适配器，不进日志、不进 Git、不下发到前端。

## 限制
- 单封收件人 `to` 为单地址；不做抄送/附件。

## 不支持
- 不认识邮件模板、业务文案、前端路由——链接与正文由调用方拼装。
- 不提供发送结果回执查询。

## 实现
- 迁移源：foundation/backends/mail/zeptomail.ts（ZeptoMail HTTP v1.1；国内区端点 .com.cn）。
- 新实现落点：F_infrastructure/F06_notification（Wave 1，机动层）；端口形状冻结，换通道只换适配器。