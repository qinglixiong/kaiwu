/**
 * 装配清单（生成物）：由 foundation/tools/build-loaders.mjs 生成，入口「cockpit」。
 * 禁手改；改 pages/<id>/page.ts、module.ts 或 shell.config.ts 后重跑生成器。
 */

import { project as p_cockpit } from '../../../../../../projects/cockpit/project.ts'
import { module as m_cockpit_design_assets } from '../../../../../../projects/cockpit/modules/business/design-assets/module.ts'
import { page as pg_cockpit_design_assets_components } from '../../../../../../projects/cockpit/modules/business/design-assets/pages/components/page.ts'
import { page as pg_cockpit_design_assets_content } from '../../../../../../projects/cockpit/modules/business/design-assets/pages/content/page.ts'
import { page as pg_cockpit_design_assets_feedback } from '../../../../../../projects/cockpit/modules/business/design-assets/pages/feedback/page.ts'
import { page as pg_cockpit_design_assets_input } from '../../../../../../projects/cockpit/modules/business/design-assets/pages/input/page.ts'
import { page as pg_cockpit_design_assets_layout } from '../../../../../../projects/cockpit/modules/business/design-assets/pages/layout/page.ts'
import { page as pg_cockpit_design_assets_navigation } from '../../../../../../projects/cockpit/modules/business/design-assets/pages/navigation/page.ts'
import { page as pg_cockpit_design_assets_recipes } from '../../../../../../projects/cockpit/modules/business/design-assets/pages/recipes/page.ts'
import { module as m_cockpit_help } from '../../../../../../projects/cockpit/modules/business/help/module.ts'
import { page as pg_cockpit_help_architecture } from '../../../../../../projects/cockpit/modules/business/help/pages/architecture/page.ts'
import { page as pg_cockpit_help_development } from '../../../../../../projects/cockpit/modules/business/help/pages/development/page.ts'
import { page as pg_cockpit_help_legacy } from '../../../../../../projects/cockpit/modules/business/help/pages/legacy/page.ts'
import { page as pg_cockpit_help_operations } from '../../../../../../projects/cockpit/modules/business/help/pages/operations/page.ts'
import { module as m_cockpit_registry } from '../../../../../../projects/cockpit/modules/business/registry/module.ts'
import { page as pg_cockpit_registry_artifacts } from '../../../../../../projects/cockpit/modules/business/registry/pages/artifacts/page.ts'
import { page as pg_cockpit_registry_categories } from '../../../../../../projects/cockpit/modules/business/registry/pages/categories/page.ts'
import { page as pg_cockpit_registry_ledger } from '../../../../../../projects/cockpit/modules/business/registry/pages/ledger/page.ts'
import { page as pg_cockpit_registry_project_config } from '../../../../../../projects/cockpit/modules/business/registry/pages/project-config/page.ts'
import { page as pg_cockpit_registry_projects } from '../../../../../../projects/cockpit/modules/business/registry/pages/projects/page.ts'
import { module as m_cockpit_services } from '../../../../../../projects/cockpit/modules/manage/services/module.ts'
import { page as pg_cockpit_services_adapters } from '../../../../../../projects/cockpit/modules/manage/services/pages/adapters/page.ts'
import { module as m_cockpit_system } from '../../../../../../projects/cockpit/modules/manage/system/module.ts'
import { page as pg_cockpit_system_accounts } from '../../../../../../projects/cockpit/modules/manage/system/pages/accounts/page.ts'
import { page as pg_cockpit_system_audit } from '../../../../../../projects/cockpit/modules/manage/system/pages/audit/page.ts'
import { page as pg_cockpit_system_roles } from '../../../../../../projects/cockpit/modules/manage/system/pages/roles/page.ts'
import { page as pg_cockpit_system_settings } from '../../../../../../projects/cockpit/modules/manage/system/pages/settings/page.ts'
import { project as p_storefront } from '../../../../../../projects/storefront/project.ts'
import { module as m_storefront_catalog } from '../../../../../../projects/storefront/modules/business/catalog/module.ts'
import { page as pg_storefront_catalog_catalog } from '../../../../../../projects/storefront/modules/business/catalog/pages/catalog/page.ts'
import { module as m_storefront_orders } from '../../../../../../projects/storefront/modules/business/orders/module.ts'
import { page as pg_storefront_orders_orders } from '../../../../../../projects/storefront/modules/business/orders/pages/orders/page.ts'

import type { ModuleManifest, ModulePlacement } from '../../../../../../foundation/kernel/domain/module.ts'

export const placements: ModulePlacement[] = [
  { project: p_cockpit, section: 'business', module: { ...m_cockpit_design_assets, pages: [
      { id: 'components', ...pg_cockpit_design_assets_components },
      { id: 'content', ...pg_cockpit_design_assets_content },
      { id: 'feedback', ...pg_cockpit_design_assets_feedback },
      { id: 'input', ...pg_cockpit_design_assets_input },
      { id: 'layout', ...pg_cockpit_design_assets_layout },
      { id: 'navigation', ...pg_cockpit_design_assets_navigation },
      { id: 'recipes', ...pg_cockpit_design_assets_recipes },
    ] } as ModuleManifest },
  { project: p_cockpit, section: 'business', module: { ...m_cockpit_help, pages: [
      { id: 'architecture', ...pg_cockpit_help_architecture },
      { id: 'development', ...pg_cockpit_help_development },
      { id: 'legacy', ...pg_cockpit_help_legacy },
      { id: 'operations', ...pg_cockpit_help_operations },
    ] } as ModuleManifest },
  { project: p_cockpit, section: 'business', module: { ...m_cockpit_registry, pages: [
      { id: 'artifacts', ...pg_cockpit_registry_artifacts },
      { id: 'categories', ...pg_cockpit_registry_categories },
      { id: 'ledger', ...pg_cockpit_registry_ledger },
      { id: 'project-config', ...pg_cockpit_registry_project_config },
      { id: 'projects', ...pg_cockpit_registry_projects },
    ] } as ModuleManifest },
  { project: p_cockpit, section: 'manage', module: { ...m_cockpit_services, pages: [
      { id: 'adapters', ...pg_cockpit_services_adapters },
    ] } as ModuleManifest },
  { project: p_cockpit, section: 'manage', module: { ...m_cockpit_system, pages: [
      { id: 'accounts', ...pg_cockpit_system_accounts },
      { id: 'audit', ...pg_cockpit_system_audit },
      { id: 'roles', ...pg_cockpit_system_roles },
      { id: 'settings', ...pg_cockpit_system_settings },
    ] } as ModuleManifest },
  { project: p_storefront, section: 'business', module: { ...m_storefront_catalog, pages: [
      { id: 'catalog', ...pg_storefront_catalog_catalog },
    ] } as ModuleManifest },
  { project: p_storefront, section: 'business', module: { ...m_storefront_orders, pages: [
      { id: 'orders', ...pg_storefront_orders_orders },
    ] } as ModuleManifest },
]
