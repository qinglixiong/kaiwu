import type { HostEnvironmentPort } from './host-environment.ts';
import type { ProjectContractPort } from './project-contract.ts';
import type { TemplateCatalogPort } from './template-catalog.ts';

export type { HostEnvironmentPort, ProjectContractPort, TemplateCatalogPort };
export type { CreateProductInput, CreateProductResult, ProductProfileInfo } from './template-catalog.ts';
export type { ProjectManifest, WorkspaceManifest } from './project-contract.ts';
export type { Diagnostic } from '../../../../platform/public/contracts/shared/types/index.ts';

export interface ManagerPorts {
  readonly projectContract: ProjectContractPort;
  readonly templateCatalog: TemplateCatalogPort;
  readonly host: HostEnvironmentPort;
}

let active: ManagerPorts | undefined;

/** 读取当前装配的端口；调用方（平台开发入口或发布 bin）必须在启动前安装适配器。 */
export function managerPorts(): ManagerPorts {
  if (active === undefined) {
    throw new Error('manager ports 尚未装配：请先调用 setManagerPorts() 安装平台或发布适配器');
  }
  return active;
}

export function setManagerPorts(ports: ManagerPorts | undefined): void {
  active = ports;
}
