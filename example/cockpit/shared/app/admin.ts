/** 管理端接口由平台侧内核端口提供；本模块只 re-export，保持视图 import 路径稳定。 */

export type { AdminApi, MeState, TokenView, RoleDetailView, PolicyView, ChannelStatus, ProjectItemView } from '@kernel/ports/admin.ts'
export type { AccountView } from '@kernel/ports/auth.ts'
