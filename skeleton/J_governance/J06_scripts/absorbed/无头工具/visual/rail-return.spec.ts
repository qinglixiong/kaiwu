import { test, expect } from '@playwright/test'

// 规则：进入项目工作台后必须留有明确回程，回项目表后标签与侧栏仍可用。
test.use({ viewport: { width: 1280, height: 800 } })

test('项目工作台保留返回项目表回路', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '登记项目' }).first().click()
  const dialog = page.getByRole('dialog', { name: '登记项目' })
  await dialog.getByPlaceholder('如：驾驶舱 / 地基').fill('返回验证项目')
  await dialog.getByPlaceholder('小写字母/数字/横线，最长 40 位').fill('rail-return')
  await dialog.getByPlaceholder('git@github.com:… 或 https://…').fill('git@github.com:example/rail-return.git')
  await dialog.getByRole('button', { name: '登记项目' }).click()
  await expect(dialog).toBeHidden()

  const row = page.locator('tbody tr').filter({ hasText: '返回验证项目' }).first()
  await row.getByRole('button', { name: '工作台' }).click()
  await expect(page).toHaveURL(/\/projects\/rail-return\/config$/)
  await expect(page.locator('h1')).toContainText('项目工作台 · 返回验证项目')

  await page.getByRole('button', { name: '返回项目表' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('h1')).toHaveText('项目表')
  await expect(page.locator('.hs-rail').getByRole('link', { name: '流水台账', exact: true })).toBeVisible()
})