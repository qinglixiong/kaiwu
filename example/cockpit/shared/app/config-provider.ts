/** 配置来源端口：驾驶舱自己的配置从配置服务取，不从自身项目配置表自举。 */
export interface RuntimeConfigSource {
  resolve(projectId: string, runtimeId?: string): Promise<{
    config: Record<string, string>
    cacheDays: number
    graceDays: number
  } | null>
}

export function createRemoteConfigSource(baseUrl: string, adminToken?: string): RuntimeConfigSource {
  const root = baseUrl.replace(/\/$/, '')
  return {
    async resolve(projectId, runtimeId) {
      const res = await fetch(`${root}/api.node.js?action=config.resolve`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(runtimeId ? { 'x-project-id': runtimeId } : {}),
          ...(adminToken ? { 'x-config-admin-token': adminToken } : {}),
        },
        body: JSON.stringify({ projectId }),
      })
      if (!res.ok) return null
      const data = await res.json() as { config?: Record<string, string>; cacheDays?: number; graceDays?: number }
      return {
        config: data.config ?? {},
        cacheDays: data.cacheDays ?? 7,
        graceDays: data.graceDays ?? 3,
      }
    },
  }
}
