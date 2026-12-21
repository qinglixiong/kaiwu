/** 驾驶舱在本机开发的能力声明：SQLite 文件提供数据能力。 */
export const profile = {
  target: 'local',
  required: ['data', 'kv', 'clock', 'ids', 'password'],
  provided: ['data:sqlite', 'kv:sqlite', 'http:node'],
  adapters: { data: 'sqlite', kv: 'sqlite' },
} as const
