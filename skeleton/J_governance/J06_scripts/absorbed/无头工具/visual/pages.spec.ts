import { test, expect } from '@playwright/test'

// 基线图只能证明「和上次一样」，证明不了「长得对」：长相层集体不加载时，
// 重录基线会把坏样子固化。这条不看图，直接问长相层在不在。
test('长相层已加载：工具栏横排由 look.css 提供', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.hs-toolbar').first()).toHaveCSS('display', 'flex')
})

test('项目表 · 亮色基线', { tag: '@pixel' }, async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('项目表')
  await expect(page).toHaveScreenshot('page-projects-light.png')
})

test('项目表 · 暗色基线', { tag: '@pixel' }, async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('hs.theme', 'qoder-dark'))
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('项目表')
  await expect(page).toHaveScreenshot('page-projects-dark.png')
})

test.describe('手机', () => {
  test.use({ viewport: { width: 390, height: 844 } })
  test('项目表 · 手机基线', { tag: '@pixel' }, async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('h1')).toHaveText('项目表')
    await expect(page).toHaveScreenshot('page-projects-mobile.png')
  })
})

test('流水台账 · 基线', { tag: '@pixel' }, async ({ page }) => {
  await page.goto('/ledger')
  await expect(page.locator('h1')).toHaveText('流水台账')
  await expect(page).toHaveScreenshot('page-ledger-light.png')
})

test('组件中心 · 基线', { tag: '@pixel' }, async ({ page }) => {
  await page.goto('/design-assets')
  await expect(page.locator('h1')).toContainText('组件中心')
  await expect(page).toHaveScreenshot('page-design-assets-light.png')
})