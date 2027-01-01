import * as ProjectModel from '../../../../../platform/public/contracts/project-model/src/index.ts';
import { createProduct, listProductProfiles } from '../../../../../platform/tools/create-product.ts';
import type { TemplateResourceSource } from '../../../../../platform/tools/create-product.ts';
import { setManagerPorts } from '../../ports/index.ts';
import type { ManagerPorts } from '../../ports/index.ts';

/**
 * 发布包适配器（bundled）：业务实现与开发入口完全同一份，只替换资源与宿主身份。
 * - 资源来自包内只读目录 `resources/`，布局镜像仓库相对路径（`templates/`、`platform/scaffold-profiles/`）；
 * - 宿主身份返回 undefined：安装目录不是平台仓库，不冒充仓库身份（ADR-20261228 CLI 独立分发）。
 */
export function createBundledPorts(resourcesRoot: string): ManagerPorts {
  const source: TemplateResourceSource = { root: resourcesRoot };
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
      listProfiles: () => listProductProfiles(source),
      createProduct: (input) => createProduct(input, source),
    },
    host: {
      platformRepoRoot: () => undefined,
    },
  };
}

export function installBundledPorts(resourcesRoot: string): void {
  setManagerPorts(createBundledPorts(resourcesRoot));
}
