/**
 * 服务适配器端口：地基只定义"能力 → 适配器 → 配置字段声明"的形状。
 * 与代码一一对应的适配器目录不进数据库：每个适配器在约定位置导出 adapterSpec，
 * 由生成器汇总（adapters.generated.ts），驾驶舱只登记运行时服务实例。
 */

/** 能力（固定枚举）：新增一类能力改这里一处 */
export const SERVICE_CAPABILITIES = [
  { key: 'mail', label: '邮件', description: '事务邮件发送（找回密码、邀请、通知）' },
  { key: 'sms', label: '短信', description: '短信验证码与通知' },
  { key: 'database', label: '数据库', description: '项目数据存储' },
  { key: 'storage', label: '对象存储', description: '文件与静态资源' },
  { key: 'deploy', label: '部署', description: '部署发布通道' },
  { key: 'credential', label: '通用凭据', description: 'API Key、访问令牌、私钥等通用凭据' },
] as const

export type ServiceCapability = (typeof SERVICE_CAPABILITIES)[number]['key']

export type AdapterFieldType = 'text' | 'secret' | 'select' | 'switch' | 'number'

/** 适配器的一个配置字段（界面据此自动渲染表单） */
export interface AdapterField {
  key: string
  label: string
  type: AdapterFieldType
  required: boolean
  placeholder?: string
  options?: { value: string; label: string }[]
  defaultValue?: string
  help?: string
}

/** 适配器目录里的描述（不含函数，给界面表单与接口用） */
export interface AdapterDescriptor {
  capability: ServiceCapability
  key: string
  name: string
  description: string
  fields: AdapterField[]
}

/** 适配器目录端口：组合根把生成的目录注入项目，项目不直接认识具体适配器实现 */
export interface AdapterCatalog {
  descriptors(): AdapterDescriptor[]
  has(key: string): boolean
  capabilityOf(key: string): ServiceCapability | undefined
  /** 按适配器 key + 字段值构造实例；未在册直接抛错 */
  create(key: string, config: Record<string, string>): unknown
}

/** 适配器声明：能力归属 + 唯一标识 + 配置字段 + 构造器（config 为按字段填好的值） */
export interface ServiceAdapterSpec {
  capability: ServiceCapability
  key: string
  name: string
  description?: string
  fields: AdapterField[]
  create(config: Record<string, string>): unknown
}
