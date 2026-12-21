import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

const catalog = JSON.parse(readFileSync('foundation/kernel/design/catalog.json', 'utf8')) as {
  types: { recipes: Array<{ id: string }> }
}
const RECIPE_COUNT = catalog.types.recipes.length

test('组合配方：每个配方详情都渲染真实预览且无运行时报错', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto('/design-assets/recipes/ManagedTable')
  await expect(page.locator('h1')).toContainText('表格列表页')
  const links = page.locator('.hs-rail a[href^="/design-assets/recipes/"]')
  await expect(links).toHaveCount(RECIPE_COUNT)
  const hrefs = await links.evaluateAll((elements) => elements.map((element) => element.getAttribute('href') ?? ''))

  for (const href of hrefs) {
    await page.locator(`.hs-rail a[href="${href}"]`).click()
    const escaped = href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    await expect(page).toHaveURL(new RegExp(`${escaped}$`))
    await expect(page.locator('h1')).toBeVisible()
    await expect(page.getByText('该配方暂无预览')).toHaveCount(0)
    await expect(page.locator('.hs-cc-stage')).toBeVisible()
    const text = (await page.locator('.hs-cc-stage').innerText()).trim()
    expect(text.length, `${href} 的预览舞台为空`).toBeGreaterThan(0)
  }

  expect(errors).toEqual([])
})