/** 驾驶舱在传统 Node 环境的能力声明：Turso 提供数据能力。 */
export const profile = {
  target: 'full-server',
  required: ['data', 'kv', 'clock', 'ids', 'password'],
  provided: ['data:turso', 'kv:turso', 'http:node'],
  adapters: { data: 'turso', kv: 'turso' },
} as const
