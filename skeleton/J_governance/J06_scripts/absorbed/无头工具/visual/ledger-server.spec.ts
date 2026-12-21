import { test, expect, type Page } from '@playwright/test'

type Row = {
  id: string
  projectId: string
  category: string
  categoryName: string
  subject: string
  summary: string
  content: string
  by: string
  at: number
  status?: 'open' | 'doing' | 'done'
}

const CAT_A = '管材'
const CAT_B = '电气'
const ID_A = 'cat_%E7%AE%A1%E6%9D%90'
const ID_B = 'cat_%E7%94%B5%E6%B0%94'

const ROWS: Row[] = Array.from({ length: 23 }, (_, index) => {
  const n = index + 1
  const status = n % 4 === 1 ? 'open' as const : n % 4 === 2 ? 'doing' as const : n % 4 === 3 ? 'done' as const : undefined
  const categoryName = n % 2 ? CAT_A : CAT_B
  return {
    id: `l${String(n).padStart(2, '0')}`,
    projectId: 'p1',
    category: n % 2 ? ID_A : ID_B,
    categoryName,
    subject: 'ledger-e2e',
    summary: `台账验收 ${String(n).padStart(2, '0')}`,
    content: `内容 ${n}`,
    by: '验收',
    at: 1_000 + n,
    status,
  }
})

const CATEGORIES = [
  { id: ID_A, name: CAT_A, description: '验收分类甲', updatedAt: 2_000, count: 12, firstAt: 1_001, lastAt: 1_023 },
  { id: ID_B, name: CAT_B, description: '验收分类乙', updatedAt: 2_000, count: 11, firstAt: 1_002, lastAt: 1_022 },
]

const captured: { method: string; args: unknown[] }[] = []

function filterRows(query: Record<string, any>): Row[] {
  const categories = Array.isArray(query.categories) ? query.categories as string[] : []
  const statuses = Array.isArray(query.statuses) ? query.statuses as string[] : []
  const logic = query.filterLogic === 'or' ? 'or' : 'and'
  const term = String(query.q ?? '').trim().toLowerCase()
  return ROWS.filter((row) => {
    if (query.projectId && row.projectId !== query.projectId) return false
    const categoryHit = !categories.length || categories.includes(row.categoryName)
    const statusHit = !statuses.length || (row.status !== undefined && statuses.includes(row.status))
    const either = !categories.length && !statuses.length
      ? true
      : !categories.length
        ? statusHit
        : !statuses.length
          ? categoryHit
          : logic === 'or' ? (categoryHit || statusHit) : (categoryHit && statusHit)
    if (!either) return false
    if (!term) return true
    return [row.summary, row.content, row.subject, row.by, row.categoryName].some((v) => v.toLowerCase().includes(term))
  })
}

function sortRows(rows: Row[], sort: { field: string; direction: 'asc' | 'desc' }[] | undefined): Row[] {
  const rules = sort?.length ? sort : [{ field: 'at', direction: 'desc' as const }]
  return [...rows].sort((a, b) => {
    for (const rule of rules) {
      const key = rule.field === 'category' ? 'categoryName' : rule.field
      const left = (a as Record<string, unknown>)[key]
      const right = (b as Record<string, unknown>)[key]
      if (left === right) continue
      if (left == null) return -1
      if (right == null) return 1
      const cmp = typeof left === 'number' && typeof right === 'number'
        ? left - right
        : String(left) < String(right) ? -1 : 1
      if (cmp !== 0) return rule.direction === 'desc' ? -cmp : cmp
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

async function mockLedgerRpc(page: Page, manyGroups = false) {
  await page.route('**/api.node.js**', async (route) => {
    const url = new URL(route.request().url())
    if (url.searchParams.get('action') !== 'rpc') return route.continue()
    const body = route.request().postDataJSON() as { method?: string; args?: unknown[] }
    const method = body.method ?? ''
    const args = body.args ?? []
    if (method === 'listProjects') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: [{ id: 'p1', name: '验收项目', summary: '', repo: '' }] }) })
    }
    if (method === 'listLedgerCategories') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: CATEGORIES }) })
    }
    if (method === 'ledgerStats') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: {
        [CAT_A]: { open: 3, doing: 3, done: 3, total: 12 },
        [CAT_B]: { open: 3, doing: 3, done: 3, total: 11 },
      } }) })
    }
    if (method === 'searchLedger') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: [] }) })
    }
    if (method === 'getTableViewSync') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: null }) })
    }
    if (method === 'saveTableViewSync') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: null }) })
    }
    if (method === 'searchLedgerPage') {
      const query = (args[0] ?? {}) as Record<string, any>
      captured.push({ method, args })
      const filtered = sortRows(filterRows(query), query.sort)
      const offset = Number(query.offset ?? 0)
      const limit = Number(query.limit ?? 20)
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: {
        rows: filtered.slice(offset, offset + limit),
        total: filtered.length,
        engine: 'memory',
      } }) })
    }
    if (method === 'searchLedgerGroups') {
      const query = (args[0] ?? {}) as Record<string, any>
      captured.push({ method, args })
      const field = String(query.groupBy ?? 'category')
      const limit = Number(query.limit ?? 20)
      if (manyGroups) {
        const start = query.cursor === 'cursor-20' ? 20 : 0
        const all = Array.from({ length: 25 }, (_, i) => {
          const n = i + 1
          const row: Row = { ...ROWS[0], id: `g${n}`, summary: `分组行 ${String(n).padStart(2, '0')}`, categoryName: `组${String(n).padStart(2, '0')}` }
          return { key: `g${n}`, label: `组${String(n).padStart(2, '0')}`, count: 1, rows: [row], metrics: {} }
        })
        const slice = all.slice(start, start + limit)
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: {
          groups: slice,
          nextCursor: start + limit < all.length ? `cursor-${start + limit}` : undefined,
          engine: 'memory',
        } }) })
      }
      const filtered = sortRows(filterRows(query), query.sort)
      const groups = new Map<string, Row[]>()
      const labelOf = (row: Row) => field === 'category' ? row.categoryName : field === 'status' ? (row.status ?? '（空）') : String((row as Record<string, unknown>)[field] ?? '（空）')
      for (const row of filtered) {
        const label = labelOf(row)
        const bucket = groups.get(label) ?? []
        bucket.push(row)
        groups.set(label, bucket)
      }
      const ordered = [...groups.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: {
        groups: ordered.slice(0, limit).map(([label, rows]) => ({
          key: label,
          label,
          count: rows.length,
          rows,
          metrics: {},
        })),
        nextCursor: ordered.length > limit ? 'next' : undefined,
        engine: 'memory',
      } }) })
    }
    return route.continue()
  })
}

test('台账页服务端查询：分页/搜索/视图筛选/排序/服务端分组', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cockpit:project', 'p1'))
  await mockLedgerRpc(page)
  await page.goto('/ledger')

  const table = page.locator('[data-managed-table]').first()
  await expect(page.locator('h1')).toHaveText('流水台账')
  await expect(table.locator('.hs-managed-footer')).toContainText('共 23 条 · 第 1/2 页')
  await expect(table.locator('tr.hs-table-row')).toHaveCount(20)

  // 翻页：由服务端按 offset 返回第二页，不在本地切分
  await table.getByRole('button', { name: 'next page' }).click()
  await expect(table.locator('.hs-managed-footer')).toContainText('共 23 条 · 第 2/2 页')
  await expect(table.locator('tr.hs-table-row')).toHaveCount(3)
  expect((captured.at(-1)?.args[0] as { offset?: number; limit?: number }).offset).toBe(20)
  expect((captured.at(-1)?.args[0] as { offset?: number; limit?: number }).limit).toBe(20)

  // 视图筛选下推：未完成 = 待办 + 处理中（6 + 6 = 12）
  await table.getByRole('tab', { name: '未完成' }).click()
  await expect(table.locator('.hs-managed-footer')).toContainText('共 12 条 · 第 1/1 页')
  expect((captured.at(-1)?.args[0] as { statuses?: string[] }).statuses).toEqual(['open', 'doing'])

  await table.getByRole('tab', { name: '已完成' }).click()
  await expect(table.locator('.hs-managed-footer')).toContainText('共 6 条 · 第 1/1 页')

  // 搜索由服务端匹配，不走本地行过滤
  await table.getByRole('tab', { name: '全部' }).click()
  await expect(table.locator('.hs-managed-footer')).toContainText('共 23 条 · 第 1/2 页')
  await table.getByPlaceholder('搜索流水（摘要 / 内容）').fill('台账验收 23')
  await expect(table.locator('.hs-managed-footer')).toContainText('共 1 条 · 第 1/1 页')
  await expect(table.locator('tr.hs-table-row')).toHaveCount(1)
  await expect(table.locator('tr.hs-table-row').first()).toContainText('台账验收 23')
  await table.getByPlaceholder('搜索流水（摘要 / 内容）').fill('')
  await expect(table.locator('.hs-managed-footer')).toContainText('共 23 条 · 第 1/2 页')

  // 表头排序下发服务端
  await table.getByRole('button', { name: /^摘要，未排序/ }).click()
  await expect(table.locator('tr.hs-table-row').first()).toContainText('台账验收 01')
  expect((captured.at(-1)?.args[0] as { sort?: unknown[] }).sort?.[0]).toEqual({ field: 'summary', direction: 'asc' })
  await table.getByRole('button', { name: /^摘要，升序/ }).click()
  await expect(table.locator('tr.hs-table-row').first()).toContainText('台账验收 23')

  // 服务端分组：组标签与组内行来自服务端聚合，不走客户端分组
  await table.getByRole('button', { name: '显示设置' }).click()
  const panel = page.getByRole('dialog', { name: '视图设置' })
  await expect(panel).toBeVisible()
  await panel.locator('.hs-view-settings-group [role="combobox"]').click()
  await page.getByRole('option', { name: '类别', exact: true }).click()
  await expect(table.locator('.hs-table-group-label')).toHaveCount(2)
  const labels = (await table.locator('.hs-table-group-label').allTextContents()).sort()
  expect(labels).toEqual([CAT_A, CAT_B].sort())
  const groupedQuery = captured.filter((item) => item.method === 'searchLedgerGroups').at(-1)?.args[0] as { groupBy?: string }
  expect(groupedQuery.groupBy).toBe('category')
})


test('台账页服务端分组：组游标加载更多按批追加', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cockpit:project', 'p1'))
  await mockLedgerRpc(page, true)
  await page.goto('/ledger')

  const table = page.locator('[data-managed-table]').first()
  await expect(table.locator('.hs-managed-footer')).toContainText('共 23 条 · 第 1/2 页')
  await table.getByRole('button', { name: '显示设置' }).click()
  const panel = page.getByRole('dialog', { name: '视图设置' })
  await panel.locator('.hs-view-settings-group [role="combobox"]').click()
  await page.getByRole('option', { name: '类别', exact: true }).click()

  await expect(table.locator('.hs-table-group-label')).toHaveCount(20)
  await expect(table.getByRole('button', { name: '加载更多' })).toBeEnabled()
  await table.getByRole('button', { name: '加载更多' }).click()
  await expect(table.locator('.hs-table-group-label')).toHaveCount(25)
  await expect(table.getByRole('button', { name: '已全部加载' })).toBeDisabled()
  const second = captured.filter((item) => item.method === 'searchLedgerGroups').at(-1)?.args[0] as { cursor?: string }
  expect(second.cursor).toBe('cursor-20')
})
