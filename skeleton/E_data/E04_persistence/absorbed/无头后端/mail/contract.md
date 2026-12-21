# mail / zeptomail 适配器契约

状态：冻结
一句话：ZeptoMail HTTP v1.1 事务邮件发送；实现 MailSender 端口。

## 接口面
- `ZeptoMailOptions = { token; from?; fromName?; endpoint? }`

## 行为条款
- 国内区端点 `api.zeptomail.com.cn`（国际区 `.com` 会拒该区令牌）；`endpoint` 可覆盖。
- `token` 既可是原始 token，也兼容登记成 JSON 的 `{token, from, fromName}` 形态。
- 不输出令牌；凭据由组合根注入，不进日志、不进 Git。

## 限制
- 仅事务邮件；`to` 单收件人（见 mail 端口契约）。

## 不支持
- 不做营销群发、附件、模板管理。

## 实现
- `foundation/backends/mail/zeptomail.ts`（+ `zeptomail/` 目录实现）。
