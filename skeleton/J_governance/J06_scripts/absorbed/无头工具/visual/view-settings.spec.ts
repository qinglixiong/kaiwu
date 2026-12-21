import { test, expect } from '@playwright/test'

test('ManagedTable 视图设置：左固定与列宽', async ({ page }) => {
  await page.goto('/design-assets/content/table')
  const table = page.locator('.hs-cc-stage [data-managed-table]').first()

  await table.getByRole('button', { name: '显示设置' }).click()
  const panel = page.getByRole('dialog', { name: '视图设置' })
  await expect(panel).toBeVisible()

  await panel.getByRole('button', { name: '左固定 品名' }).click()
  await expect(table.locator('thead .hs-table-head-cell.is-pinned')).toHaveCount(1)

  await panel.getByRole('button', { name: '列宽 品名：自动' }).click()
  await expect(panel.getByRole('button', { name: '列宽 品名：窄' })).toBeVisible()
})