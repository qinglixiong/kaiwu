import { test, expect } from '@playwright/test'

test('导航规则：分区≤3、模块前缀路由复用切换型标签、设计资产三级树可展开', async ({ page }) => {
  await page.goto('/')
  const rail = page.locator('.hs-rail')
  await expect(rail.locator('.hs-nav-section').first()).toBeVisible()
  const sections = rail.locator('.hs-nav-section')
  expect(await sections.count()).toBeGreaterThanOrEqual(1)
  expect(await sections.count()).toBeLessThanOrEqual(3)
  await expect(rail.getByRole('link', { name: '流水台账', exact: true })).toBeVisible()
  await expect(rail.getByRole('button', { name: '设计资产' })).toBeVisible()

  await page.goto('/design-assets')
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '组件中心'])
  await rail.getByRole('button', { name: '数据与内容' }).click()
  await expect(rail.getByRole('link', { name: '表格', exact: true })).toBeVisible()

  // 同一分组页下切换子项复用切换型标签，只更新标签名
  await page.goto('/design-assets/content/table')
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '表格'])
  await page.locator('.hs-rail').getByRole('link', { name: '代码视图', exact: true }).click()
  await expect(page).toHaveURL(/\/design-assets\/content\/codeview$/)
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '代码视图'])

  // 组合配方是独立的分组页：有自己的一枚切换型标签，组内切配方不新增
  await page.locator('.hs-rail').getByRole('button', { name: '组合配方' }).click()
  await page.locator('.hs-rail').getByRole('link', { name: '表格列表页', exact: true }).click()
  await expect(page).toHaveURL(/\/design-assets\/recipes\/ManagedTable$/)
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '代码视图', '表格列表页'])
  await page.locator('.hs-rail').getByRole('link', { name: '表单弹层', exact: true }).click()
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '代码视图', '表单弹层'])

  // 其他模块的叶子页开独立标签
  await page.goto('/ledger')
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '流水台账'])
})