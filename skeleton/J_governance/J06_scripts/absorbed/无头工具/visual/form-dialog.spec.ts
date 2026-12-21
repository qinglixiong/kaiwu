import { test, expect } from '@playwright/test'

test('列表页新增走 FormDialog：表格不位移，提交后出现新行', async ({ page }) => {
  await page.goto('/')
  const table = page.locator('[data-managed-table]').first()
  const before = await table.boundingBox()
  expect(before).not.toBeNull()

  await page.getByRole('button', { name: '登记项目' }).first().click()
  const dialog = page.getByRole('dialog', { name: '登记项目' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('登记项目').first()).toBeVisible()

  const after = await table.boundingBox()
  expect(after).not.toBeNull()
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(1)

  await dialog.getByPlaceholder('如：驾驶舱 / 地基').fill('演示项目')
  await dialog.getByPlaceholder('小写字母/数字/横线，最长 40 位').fill('demo-app')
  await dialog.getByPlaceholder('git@github.com:… 或 https://…').fill('git@github.com:example/demo-app.git')
  await dialog.getByRole('button', { name: '登记项目' }).click()

  await expect(dialog).toBeHidden()
  await expect(page.getByText('演示项目', { exact: true })).toBeVisible()
})