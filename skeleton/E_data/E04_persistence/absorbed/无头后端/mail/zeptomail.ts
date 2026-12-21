/**
 * ZeptoMail 适配器（ZeptoMail HTTP v1.1）：事务邮件发送。
 * 国内区端点 api.zeptomail.com.cn（国际区 .com 会拒该区令牌）；令牌既可是原始 token，
 * 也兼容登记成 JSON 的 {token, from, fromName} 形态。不输出令牌。
 */

import type { MailSender, MailMessage } from '../../kernel/ports/mail.ts'

export interface ZeptoMailOptions {
  /** 原始 API token，或 JSON 串 {"token","from","fromName"} */
  token: string
  from?: string
  fromName?: string
  endpoint?: string
  fetch?: typeof fetch
}

interface ZeptoConfig { token: string; from: string; fromName: string }

function parseConfig(opts: ZeptoMailOptions): ZeptoConfig {
  let token = opts.token.trim()
  let from = opts.from ?? ''
  let fromName = opts.fromName ?? '驾驶舱'
  if (token.startsWith('{')) {
    const j = JSON.parse(token) as { token?: string; from?: string; fromName?: string }
    token = (j.token ?? '').trim()
    from = from || (j.from ?? '')
    fromName = opts.fromName ?? j.fromName ?? fromName
  }
  if (token.startsWith('Zoho-enczapikey ')) token = token.slice('Zoho-enczapikey '.length).trim()
  if (!token) throw new Error('ZeptoMail 令牌为空')
  if (!from) throw new Error('ZeptoMail 发件地址为空（配置 MAIL_FROM 或凭据 JSON 的 from）')
  return { token, from, fromName }
}

export function createZeptoMailSender(opts: ZeptoMailOptions): MailSender {
  const cfg = parseConfig(opts)
  const endpoint = opts.endpoint ?? 'https://api.zeptomail.com.cn/v1.1/email'
  const http = opts.fetch ?? fetch
  return {
    async send(msg: MailMessage) {
      const res = await http(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Zoho-enczapikey ${cfg.token}` },
        body: JSON.stringify({
          from: { address: cfg.from, name: cfg.fromName },
          to: [{ email_address: { address: msg.to } }],
          subject: msg.subject,
          htmlbody: msg.html,
          ...(msg.text ? { textbody: msg.text } : {}),
        }),
      })
      if (!res.ok) {
        const body = await res.text().catch(() => '')
        throw new Error(`邮件发送失败（${res.status}）：${body.slice(0, 160)}`)
      }
    },
  }
}
