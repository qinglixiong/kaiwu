/**
 * 页面加载器（生成物）：由 foundation/tools/build-loaders.mjs 生成，入口「cockpit」。
 * 禁手改；改 pages/<id>/page.ts、module.ts 或 shell.config.ts 后重跑生成器。
 */

type Loader = () => Promise<{ default: unknown }>

export const MODULE_LOADERS: Record<string, Loader> = {
  'cockpit:design-assets:components': () => import('../../../../../../projects/cockpit/modules/business/design-assets/pages/components/view.tsx'),
  'cockpit:design-assets:content': () => import('../../../../../../projects/cockpit/modules/business/design-assets/pages/content/view.tsx'),
  'cockpit:design-assets:feedback': () => import('../../../../../../projects/cockpit/modules/business/design-assets/pages/feedback/view.tsx'),
  'cockpit:design-assets:input': () => import('../../../../../../projects/cockpit/modules/business/design-assets/pages/input/view.tsx'),
  'cockpit:design-assets:layout': () => import('../../../../../../projects/cockpit/modules/business/design-assets/pages/layout/view.tsx'),
  'cockpit:design-assets:navigation': () => import('../../../../../../projects/cockpit/modules/business/design-assets/pages/navigation/view.tsx'),
  'cockpit:design-assets:recipes': () => import('../../../../../../projects/cockpit/modules/business/design-assets/pages/recipes/view.tsx'),
  'cockpit:help:architecture': () => import('../../../../../../projects/cockpit/modules/business/help/pages/architecture/view.tsx'),
  'cockpit:help:development': () => import('../../../../../../projects/cockpit/modules/business/help/pages/development/view.tsx'),
  'cockpit:help:legacy': () => import('../../../../../../projects/cockpit/modules/business/help/pages/legacy/view.tsx'),
  'cockpit:help:operations': () => import('../../../../../../projects/cockpit/modules/business/help/pages/operations/view.tsx'),
  'cockpit:registry:artifacts': () => import('../../../../../../projects/cockpit/modules/business/registry/pages/artifacts/view.tsx'),
  'cockpit:registry:categories': () => import('../../../../../../projects/cockpit/modules/business/registry/pages/categories/view.tsx'),
  'cockpit:registry:ledger': () => import('../../../../../../projects/cockpit/modules/business/registry/pages/ledger/view.tsx'),
  'cockpit:registry:project-config': () => import('../../../../../../projects/cockpit/modules/business/registry/pages/project-config/view.tsx'),
  'cockpit:registry:projects': () => import('../../../../../../projects/cockpit/modules/business/registry/pages/projects/view.tsx'),
  'cockpit:services:adapters': () => import('../../../../../../projects/cockpit/modules/manage/services/pages/adapters/view.tsx'),
  'cockpit:system:accounts': () => import('../../../../../../projects/cockpit/modules/manage/system/pages/accounts/view.tsx'),
  'cockpit:system:audit': () => import('../../../../../../projects/cockpit/modules/manage/system/pages/audit/view.tsx'),
  'cockpit:system:roles': () => import('../../../../../../projects/cockpit/modules/manage/system/pages/roles/view.tsx'),
  'cockpit:system:settings': () => import('../../../../../../projects/cockpit/modules/manage/system/pages/settings/view.tsx'),
  'storefront:catalog:catalog': () => import('../../../../../../projects/storefront/modules/business/catalog/pages/catalog/view.tsx'),
  'storefront:orders:orders': () => import('../../../../../../projects/storefront/modules/business/orders/pages/orders/view.tsx'),
}
