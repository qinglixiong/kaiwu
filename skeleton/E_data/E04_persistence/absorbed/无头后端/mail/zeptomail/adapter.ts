/**
 * 邮件能力 · ZeptoMail 适配器声明（代码即目录：生成器扫描本文件汇总进 adapters.generated.ts）。
 * 国内区端点；令牌与发件地址来自驾驶舱服务实例的字段值。
 */

import type { ServiceAdapterSpec } from '../../../kernel/ports/service-adapter.ts'
import type { MailSender } from '../../../kernel/ports/mail.ts'
import { createZeptoMailSender } from '../zeptomail.ts'

export const adapterSpec: ServiceAdapterSpec = {
  capability: 'mail',
  key: 'zeptomail',
  name: 'ZeptoMail',
  description: '事务邮件发送（ZeptoMail 国内区端点 api.zeptomail.com.cn）',
  fields: [
    { key: 'token', label: 'API 令牌', type: 'secret', required: true, help: 'ZeptoMail Send Mail Token，或登记成 JSON 的 {token, from, fromName} 整段' },
    { key: 'from', label: '发件地址', type: 'text', required: true, placeholder: 'noreply@mail.example.com', help: '已在 ZeptoMail 验证过的发件域名地址' },
    { key: 'fromName', label: '发件人名称', type: 'text', required: false, defaultValue: '驾驶舱' },
  ],
  create(config): MailSender {
    return createZeptoMailSender({
      token: config.token ?? '',
      from: config.from ?? '',
      fromName: config.fromName || '驾驶舱',
    })
  },
}
