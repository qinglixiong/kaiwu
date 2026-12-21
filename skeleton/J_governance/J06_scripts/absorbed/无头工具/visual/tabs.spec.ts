import { test, expect } from '@playwright/test'

test('侧边栏页面打开独立标签，关闭后回到首页', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表'])

  await page.locator('.hs-rail').getByRole('link', { name: '流水台账', exact: true }).click()
  await expect(page).toHaveURL(/\/ledger$/)
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表', '流水台账'])
  await expect(page.locator('.hs-tab.is-active .hs-tab-name')).toHaveText('流水台账')

  await page.locator('.hs-tab').filter({ hasText: '流水台账' }).hover()
  await page.getByRole('button', { name: '关闭 流水台账' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('.hs-tab-name')).toHaveText(['项目表'])
})