// 自动生成，勿手改：node foundation/tools/build-adapters.mjs（verify generated 门禁检查新鲜度）
import type { AdapterCatalog, AdapterDescriptor, ServiceAdapterSpec, ServiceCapability } from '../kernel/ports/service-adapter.ts'
import { adapterSpec as s0 } from './mail/zeptomail/adapter.ts'

/** 适配器实现表：key → 声明与构造器（服务实例按 key 找它构造出可用对象） */
export const ADAPTER_SPECS: Record<string, ServiceAdapterSpec> = {
  "zeptomail": s0,
}

/** 适配器目录描述（界面表单与接口用，不含函数） */
export const ADAPTER_DESCRIPTORS: AdapterDescriptor[] = [
  {
    "capability": "mail",
    "key": "zeptomail",
    "name": "ZeptoMail",
    "description": "事务邮件发送（ZeptoMail 国内区端点 api.zeptomail.com.cn）",
    "fields": [
      {
        "key": "token",
        "label": "API 令牌",
        "type": "secret",
        "required": true,
        "help": "ZeptoMail Send Mail Token，或登记成 JSON 的 {token, from, fromName} 整段"
      },
      {
        "key": "from",
        "label": "发件地址",
        "type": "text",
        "required": true,
        "placeholder": "noreply@mail.example.com",
        "help": "已在 ZeptoMail 验证过的发件域名地址"
      },
      {
        "key": "fromName",
        "label": "发件人名称",
        "type": "text",
        "required": false,
        "defaultValue": "驾驶舱"
      }
    ]
  }
]

/** 适配器目录（实现 AdapterCatalog 端口，由组合根注入项目） */
export const adapterCatalog: AdapterCatalog = {
  descriptors: () => ADAPTER_DESCRIPTORS,
  has: (key) => Object.prototype.hasOwnProperty.call(ADAPTER_SPECS, key),
  capabilityOf: (key) => ADAPTER_SPECS[key]?.capability,
  create: (key, config) => {
    const spec = ADAPTER_SPECS[key]
    if (!spec) throw new Error(`未知适配器：${key}`)
    return spec.create(config)
  },
}
