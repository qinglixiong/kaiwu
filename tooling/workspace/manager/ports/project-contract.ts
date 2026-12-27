import type * as ProjectModel from '../../../../platform/public/contracts/project-model/src/index.ts';
import type { ProjectManifest, WorkspaceManifest } from '../../../../platform/public/contracts/project-model/types/index.ts';

export type { ProjectManifest, WorkspaceManifest };

/**
 * ProjectContract port：用例只依赖契约能力，不直接绑定平台源码路径。
 * 实现必须来自 platform/public/contracts/project-model 的唯一源码与 Schema。
 */
export interface ProjectContractPort {
  readonly generateUuidV7: typeof ProjectModel.generateUuidV7;
  readonly loadProjectManifest: typeof ProjectModel.loadProjectManifest;
  readonly validateProjectManifest: typeof ProjectModel.validateProjectManifest;
  readonly parseWorkspaceManifest: typeof ProjectModel.parseWorkspaceManifest;
  readonly validateWorkspaceManifest: typeof ProjectModel.validateWorkspaceManifest;
  readonly analyzeWorkspaceManifest: typeof ProjectModel.analyzeWorkspaceManifest;
}
