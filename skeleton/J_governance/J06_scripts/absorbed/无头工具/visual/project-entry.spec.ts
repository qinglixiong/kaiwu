import { test, expect } from '@playwright/test'

test('项目入口标签随项目切换，不保留旧项目入口', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.hs-tab-name').first()).toHaveText('项目表')

  const switcher = page.getByRole('button', { name: '切换项目' })
  await switcher.click()
  await page.getByRole('menuitem', { name: '分层样板' }).click()
  await expect(page).toHaveURL(/\/storefront\/catalog$/)
  await expect(page.locator('.hs-tab-name').first()).toHaveText('商品目录')
  await expect(page.locator('.hs-tab-name').filter({ hasText: '项目表' })).toHaveCount(0)

  await switcher.click()
  await page.getByRole('menuitem', { name: '驾驶舱' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('.hs-tab-name').first()).toHaveText('项目表')
  await expect(page.locator('.hs-tab-name').filter({ hasText: '商品目录' })).toHaveCount(0)
})