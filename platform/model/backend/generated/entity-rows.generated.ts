/** 由平台规范模型代码生成引擎自动生成（Schema-First，源自 DataEntitySpec），请勿手工编辑。
 * 重新生成命令：node platform/model/backend/scripts/generate-entity-types.ts
 */
/** principal_identities：系统里的使用者身份（真人用户或 AI 代理）及其权限角色；涉及个人隐私信息 */
export type PrincipalIdentityEntityRow = { readonly id: string; readonly subject: string; readonly displayName: string; readonly role: "owner" | "admin" | "agent" | "viewer"; readonly createdAt: string; };

/** projects：用户在平台上创建的每个软件项目的主档案 */
export type ProjectEntityRow = { readonly id: string; readonly slug: string; readonly name: string; readonly archetypeId: string; readonly status?: "active" | "archived"; readonly createdAt: string; readonly updatedAt: string; };

/** project_artifacts：项目编译打包或导出后产生的文件包索引记录 */
export type ProjectArtifactEntityRow = { readonly id: string; readonly projectId: string; readonly kind: "source-bundle" | "build-output" | "design-snapshot" | "export-archive"; readonly storageKey: string; readonly byteSize?: number; readonly createdAt: string; };

export interface EntityRowByEntityId {
  readonly principal_identity: PrincipalIdentityEntityRow;
  readonly project: ProjectEntityRow;
  readonly project_artifact: ProjectArtifactEntityRow;
}
