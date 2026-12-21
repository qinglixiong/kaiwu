import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'

test('ManagedTable CSV 导出与导入', async ({ page }) => {
  await page.goto('/design-assets/content/table')
  const table = page.locator('.hs-cc-stage [data-managed-table]').first()

  await table.getByRole('button', { name: '导出 CSV' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: /导出当前结果/ }).click(),
  ])
  expect(download.suggestedFilename()).toBe('products.csv')
  const file = await download.path()
  const csv = await readFile(file!, 'utf8')
  expect(csv.split('\n')[0]).toBe('品名,库存')
  expect(csv).toContain('伟星 PPR 管')

  await table.locator('input[type="file"]').setInputFiles({
    name: 'products.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('品名,规格\n新物料,SN1\n'),
  })
  await expect(page.getByRole('dialog', { name: '导入 CSV' })).toBeVisible()
  await expect(page.getByText('原始矩阵预览')).toBeVisible()
  await page.getByRole('button', { name: /确认导入（1 行）/ }).click()
  await expect(page.getByText('导入 1 行')).toBeVisible()
})