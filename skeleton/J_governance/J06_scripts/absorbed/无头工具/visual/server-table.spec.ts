import { test, expect } from '@playwright/test'

test('ManagedTable 服务端模式：总数/搜索/分页', async ({ page }) => {
  await page.goto('/design-assets/content/table')
  await page.getByRole('button', { name: '服务端分页' }).click()
  const table = page.locator('.hs-cc-stage [data-managed-table]').first()
  await expect(table.getByText('共 23 条 · 第 1/8 页')).toBeVisible()

  await table.getByPlaceholder('服务端搜索品名/规格').fill('01')
  await expect(table.getByText('共 1 条 · 第 1/1 页')).toBeVisible()
  await expect(table.getByText('示例物料 01', { exact: true })).toBeVisible()

  await table.getByPlaceholder('服务端搜索品名/规格').fill('')
  await expect(table.getByText('共 23 条 · 第 1/8 页')).toBeVisible()
})

test('ManagedTable 服务端全选结果：按当前查询异步取回全部 ID，不依赖已加载页', async ({ page }) => {
  await page.goto('/design-assets/content/table')
  await page.getByRole('button', { name: '服务端分页' }).click()
  const table = page.locator('.hs-cc-stage [data-managed-table]').first()
  await expect(table.getByText('共 23 条 · 第 1/8 页')).toBeVisible()
  await expect(table.locator('tr.hs-table-row')).toHaveCount(3)

  await table.locator('td.hs-table-select-cell input[type=checkbox]').first().click()
  await expect(table.getByText('已选 1 项（跨页保留）')).toBeVisible()
  await table.getByRole('button', { name: '选择全部 23 条结果' }).click()
  await expect(table.getByText('已选 23 项（跨页保留）')).toBeVisible()
  await expect(table.getByText('已选全部 23 条结果')).toBeVisible()
  // 每页仍只有已加载的 3 行，没有为了全选把全部行伪造进本地
  await expect(table.locator('tr.hs-table-row')).toHaveCount(3)

  await table.getByPlaceholder('服务端搜索品名/规格').fill('01')
  await expect(table.getByText('共 1 条 · 第 1/1 页')).toBeVisible()
  await table.getByRole('button', { name: '清空选择' }).click()
  await expect(table.locator('.hs-selection-bar')).toHaveCount(0)
})

test('ManagedTable 服务端分组：组小计来自服务端、按组游标加载更多不拆组', async ({ page }) => {
  await page.goto('/design-assets/content/table')
  await page.getByRole('button', { name: '服务端分组与全选' }).click()
  const table = page.locator('.hs-cc-stage [data-managed-table]').first()
  await expect(table.locator('.hs-table-group-label')).toHaveText(['工具', '灯具'])
  await expect(table.locator('.hs-managed-footer')).toContainText('已加载 5/12 条')
  await expect(table.getByText('库存 小计 95')).toBeVisible()
  await expect(table.getByText('库存 小计 129')).toBeVisible()
  await expect(table.locator('tr.hs-table-row')).toHaveCount(5)

  await table.getByRole('button', { name: '加载更多' }).click()
  await expect(table.locator('.hs-table-group-label')).toHaveText(['工具', '灯具', '电气', '管材'])
  await expect(table.locator('.hs-managed-footer')).toContainText('已加载 12/12 条')
  await expect(table.getByText('库存 小计 520')).toBeVisible()
  await expect(table.getByText('库存 小计 260')).toBeVisible()
  await expect(table.getByRole('button', { name: '已全部加载' })).toBeDisabled()
})

test('ManagedTable 服务端分组 + 全选结果：加载中按当前条件取回全部 id 并交给批量动作', async ({ page }) => {
  await page.goto('/design-assets/content/table')
  await page.getByRole('button', { name: '服务端分组与全选' }).click()
  const table = page.locator('.hs-cc-stage [data-managed-table]').first()
  await expect(table.locator('.hs-table-group-label')).toHaveText(['工具', '灯具'])
  await expect(table.locator('tr.hs-table-row')).toHaveCount(5)

  await table.locator('td.hs-table-select-cell input[type=checkbox]').first().click()
  await expect(table.getByText('已选 1 项（跨页保留）')).toBeVisible()
  await table.getByRole('button', { name: '选择全部 12 条结果' }).click()
  await expect(table.getByText('已选 12 项（跨页保留）')).toBeVisible()
  await expect(table.getByText('已选全部 12 条结果')).toBeVisible()
  // 仍未加载的组没有被伪造进表格
  await expect(table.locator('tr.hs-table-row')).toHaveCount(5)
  await table.getByRole('button', { name: '批量完成' }).click()
  await expect(page.getByText('批量完成 12 项')).toBeVisible()

  // 查询结果变化后分组与总数随服务端结果更新，已选键跨页保留
  await table.getByPlaceholder('服务端搜索品名/类别').fill('PPR')
  await expect(table.locator('.hs-table-group-label')).toHaveText(['管材'])
  await expect(table.locator('.hs-managed-footer')).toContainText('已加载 2/2 条')
})