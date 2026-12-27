import * as ProjectModel from '../../../../platform/public/contracts/project-model/src/index.ts';
import { createProduct, listProductProfiles } from '../../../../platform/tools/create-product.ts';
import { resolvePlatformRepoRoot } from '../paths.ts';
import { setManagerPorts } from '../ports/index.ts';
import type { ManagerPorts } from '../ports/index.ts';

/**
 * 平台开发适配器：模板来自仓库 templates/，契约来自平台公开 project-model 源码。
 * 发布包应提供自己的 bundled adapter，不引用本文件。
 */
export function createPlatformPorts(): ManagerPorts {
  return {
    projectContract: {
      generateUuidV7: ProjectModel.generateUuidV7,
      loadProjectManifest: ProjectModel.loadProjectManifest,
      validateProjectManifest: ProjectModel.validateProjectManifest,
      parseWorkspaceManifest: ProjectModel.parseWorkspaceManifest,
      validateWorkspaceManifest: ProjectModel.validateWorkspaceManifest,
      analyzeWorkspaceManifest: ProjectModel.analyzeWorkspaceManifest,
    },
    templateCatalog: {
      listProfiles: listProductProfiles,
      createProduct,
    },
    host: {
      platformRepoRoot: resolvePlatformRepoRoot,
    },
  };
}

export function installPlatformPorts(): void {
  setManagerPorts(createPlatformPorts());
}
