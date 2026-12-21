import { test, expect, type Page } from '@playwright/test'

const VIEW_STATE = {
  display: { hiddenColumns: [], columnOrder: [], columnWidths: {}, pinnedColumns: { start: [], end: [] }, density: 'comfortable' },
  query: { filters: { status: ['open'] }, sort: [], groupBy: null },
}

async function installViewSyncMock(page: Page) {
  const state: {
    remote: any
    loads: unknown[][]
    saves: unknown[][]
  } = { remote: null, loads: [], saves: [] }
  await page.route('**/api.node.js**', async (route) => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('action') !== 'rpc') return route.continue()
    const body = route.request().postDataJSON() as { method?: string; args?: unknown[] }
    const method = body.method ?? ''
    const args = body.args ?? []
    if (method === 'getTableViewSync') {
      state.loads.push(args)
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: state.remote }) })
    }
    if (method === 'saveTableViewSync') {
      state.saves.push(args)
      state.remote = args[1]
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: args[1] }) })
    }
    return route.continue()
  })
  return state
}

test('视图跨设备同步：云端偏好加载覆盖本机，本机已有视图首次迁移到账号', async ({ page }) => {
  const state = await installViewSyncMock(page)
  await page.goto('/ledger')
  await expect.poll(() => state.loads.some((args) => !String(args[0] ?? '').endsWith(':global'))).toBe(true)
  const key = String(state.loads.map((args) => String(args[0] ?? '')).find((value) => !value.endsWith(':global')) ?? '')
  expect(key).toContain('hs:table-views:ledger:')

  await page.evaluate(({ key, payload }) => {
    localStorage.setItem(key, JSON.stringify(payload))
  }, {
    key,
    payload: {
      defaultId: 'user-local',
      userViews: [{ id: 'user-local', label: '本地旧视图', state: {
        display: { hiddenColumns: [], columnOrder: [], columnWidths: {}, pinnedColumns: { start: [], end: [] }, density: 'comfortable' },
        query: { filters: { status: ['open'] }, sort: [], groupBy: null },
      } }],
    },
  })
  await page.reload()
  const table = page.locator('[data-managed-table]').first()
  await expect(table.getByRole('tab', { name: '本地旧视图' })).toBeVisible()
  // 云端首次无记录：本机已有用户视图自动迁移上传
  await expect.poll(() => state.saves.length).toBe(1)
  expect(state.saves[0]?.[0]).toBe(key)
  expect((state.saves[0]?.[1] as { userViews: { label: string }[] }).userViews[0]?.label).toBe('本地旧视图')

  // 设备二：清空本机缓存，仍能从云端取回同一视图并成为默认选中视图
  await page.evaluate((storageKey) => localStorage.removeItem(storageKey), key)
  await page.reload()
  const table2 = page.locator('[data-managed-table]').first()
  await expect(table2.getByRole('tab', { name: '本地旧视图' })).toBeVisible()
  await expect(table2.getByRole('tab', { name: '本地旧视图' })).toHaveAttribute('aria-selected', 'true')
  const cached = await page.evaluate((storageKey) => localStorage.getItem(storageKey), key)
  expect(cached).toContain('本地旧视图')
})

test('视图跨设备同步：创建/设为默认/重命名/删除都写入远端，清本机后仍按远端恢复', async ({ page }) => {
  const state = await installViewSyncMock(page)
  await page.goto('/ledger')
  const table = page.locator('[data-managed-table]').first()
  await expect(table.getByRole('tab', { name: '全部' })).toBeVisible()
  await expect.poll(() => state.loads.length).toBeGreaterThan(0)

  // 创建用户视图
  await table.getByRole('button', { name: '另存为视图' }).click()
  const createDialog = page.getByRole('dialog', { name: '另存为视图' })
  await createDialog.getByPlaceholder('例如：本周待办').fill('本周待办')
  await createDialog.getByRole('button', { name: '保存视图', exact: true }).click()
  await expect(table.getByRole('tab', { name: '本周待办' })).toBeVisible()
  await expect.poll(() => state.saves.length).toBe(1)
  const storageKey = String(state.saves[0]?.[0] ?? '')
  expect(storageKey).toContain('hs:table-views:ledger:')
  const created = state.saves[0]?.[1] as { userViews: { id: string; label: string }[] }
  expect(created.userViews[0]?.label).toBe('本周待办')
  const viewId = created.userViews[0]!.id

  // 设为默认视图
  await table.getByRole('button', { name: '管理当前视图' }).click()
  await page.getByRole('menuitem', { name: '设为默认视图' }).click()
  await expect.poll(() => state.saves.length).toBe(2)
  expect((state.saves[1]?.[1] as { defaultId?: string }).defaultId).toBe(viewId)

  // 设备二：清本机缓存后远端恢复默认视图
  await page.evaluate((key) => localStorage.removeItem(key), storageKey)
  await page.reload()
  const table2 = page.locator('[data-managed-table]').first()
  await expect(table2.getByRole('tab', { name: '本周待办' })).toHaveAttribute('aria-selected', 'true')

  // 重命名
  await table2.getByRole('button', { name: '管理当前视图' }).click()
  await page.getByRole('menuitem', { name: '重命名' }).click()
  const renameDialog = page.getByRole('dialog', { name: '重命名视图' })
  await renameDialog.getByPlaceholder('例如：本周待办').fill('重点视图')
  await renameDialog.getByRole('button', { name: '重命名', exact: true }).click()
  await expect(table2.getByRole('tab', { name: '重点视图' })).toBeVisible()
  await expect.poll(() => (state.saves.at(-1)?.[1] as { userViews: { label: string }[] }).userViews[0]?.label).toBe('重点视图')

  // 删除
  await table2.getByRole('button', { name: '管理当前视图' }).click()
  await page.getByRole('menuitem', { name: '删除视图' }).click()
  await expect(table2.getByRole('tab', { name: '重点视图' })).toHaveCount(0)
  await expect.poll(() => (state.saves.at(-1)?.[1] as { userViews: unknown[] }).userViews.length).toBe(0)
  expect((state.saves.at(-1)?.[1] as { defaultId?: string }).defaultId).toBeUndefined()
})
