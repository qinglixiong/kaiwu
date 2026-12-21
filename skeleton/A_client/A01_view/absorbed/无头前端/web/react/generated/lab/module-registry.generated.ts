/**
 * 装配清单（生成物）：由 foundation/tools/build-loaders.mjs 生成，入口「lab」。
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
]
