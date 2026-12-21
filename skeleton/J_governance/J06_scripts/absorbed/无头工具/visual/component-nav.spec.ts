import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

// 组件名与数量取自生成物，不手写清单
const catalog = JSON.parse(readFileSync('foundation/kernel/design/catalog.json', 'utf8')) as {
  types: { components: Array<{ id: string }>; recipes: Array<{ id: string }> }
}
const COMPONENT_COUNT = catalog.types.components.length
const RECIPE_COUNT = catalog.types.recipes.length

test('组件中心：总览 → 分组 → 组件详情，标签共用且详情有真实预览', async ({ page }) => {
  await page.goto('/design-assets')

  const rail = page.locator('.hs-rail')
  await expect(rail.getByRole('button', { name: '组合配方' })).toBeVisible()
  await expect(page.locator('h1')).toContainText('组件中心')
  await expect(page.getByText(`${COMPONENT_COUNT} 个组件 · 5 组 · ${RECIPE_COUNT} 个配方`)).toBeVisible()

  // 分组页与组件详情共用同一个切换型标签：只更新标签名，不多开
  await rail.getByRole('button', { name: '数据与内容' }).click()
  await rail.getByRole('link', { name: '表格', exact: true }).click()
  await expect(page).toHaveURL(/\/design-assets\/content\/table$/)
  await expect(page.locator('h1')).toContainText('表格')
  // 总览是独立标签；分组是切换型标签，组内切组件只改标签名
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '组件中心', '表格'])
  await expect(page.getByRole('button', { name: '浏览与流程' })).toBeVisible()
  await expect(page.locator('.hs-cc-stage [data-managed-table]')).toHaveCount(1)

  await page.getByRole('tab', { name: '属性' }).click()
  await expect(page.locator('.hs-cc-prop-list').getByText('columns', { exact: true })).toBeVisible()

  await rail.getByRole('link', { name: '代码视图', exact: true }).click()
  await expect(page).toHaveURL(/\/design-assets\/content\/codeview$/)
  await expect(page.locator('h1')).toContainText('代码视图')
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '组件中心', '代码视图'])
})

test('组合配方：目录按用途分类，详情展示组成与场景预览，切换不新开标签', async ({ page }) => {
  await page.goto('/design-assets/recipes')

  await expect(page.locator('h1')).toHaveText('组合配方')
  await expect(page.getByRole('heading', { name: '列表与数据' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '表单与操作' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '页面骨架' })).toBeVisible()
  await expect(page.getByRole('button', { name: /表格列表页/ })).toBeVisible()
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '组合配方'])

  await page.getByRole('button', { name: /表格列表页/ }).click()
  await expect(page).toHaveURL(/\/design-assets\/recipes\/ManagedTable$/)
  await expect(page.locator('h1')).toContainText('表格列表页')
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '表格列表页'])
  await expect(page.getByText('适用场景')).toBeVisible()
  await expect(page.getByText('组成', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '筛选与条件条' })).toBeVisible()
  await expect(page.locator('.hs-cc-stage [data-managed-table]')).toHaveCount(1)

  await page.getByRole('button', { name: '筛选与条件条' }).click()
  await expect(page.locator('.hs-cc-stage [data-managed-table]')).toHaveCount(1)

  await page.locator('.hs-cc-crumbs').getByRole('button', { name: '组合配方' }).click()
  await expect(page).toHaveURL(/\/design-assets\/recipes$/)

  // 配方详情也共用同一个切换型标签
  await page.goto('/design-assets/recipes/FormDialog')
  await expect(page.locator('h1')).toContainText('表单弹层')
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '表单弹层'])
  await expect(page.getByRole('button', { name: '新增物料' })).toBeVisible()
})