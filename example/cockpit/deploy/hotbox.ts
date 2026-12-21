/** 驾驶舱在热铁盒环境的能力声明：平台 KV 提供数据能力。 */
export const profile = {
  target: 'hotbox',
  required: ['data', 'kv', 'clock', 'ids', 'password'],
  provided: ['data:kv', 'kv:hotbox', 'http:hotbox'],
  adapters: { data: 'kv', kv: 'hotbox' },
} as const
