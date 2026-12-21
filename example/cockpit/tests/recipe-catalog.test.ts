/**
 * 组合配方目录与生成物 catalog.json 的一致性：
 * 配方清单来源是 recipes/*.tsx 的生成物，目录负责标题、分类、组成与说明，两者不许漏项、多项或重名；
 * 每个配方也必须有可发现的预览模块，保证组件中心看到的不是空壳。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  RECIPES,
  RECIPE_CATEGORIES,
  RECIPE_GROUP,
  recipeById,
  recipeGroupPageOf,
  recipeGroupPath,
  recipePathOf,
  recipeSourceOf,
  recipesByCategory,
} from '../shared/domain/recipe-catalog.ts'

const catalog = JSON.parse(
  readFileSync(new URL('../../../foundation/kernel/design/catalog.json', import.meta.url), 'utf8'),
) as { types: { recipes: { id: string; name: string; layer: string; source: string }[] } }

const root = fileURLToPath(new URL('../../../', import.meta.url))

test('配方目录覆盖 catalog.json 全部配方：不漏、不重、名称与来源一致', () => {
  const generated = catalog.types.recipes.map((item) => ({
    name: item.id.replace(/^recipes\//, ''),
    source: item.source,
  }))
  assert.equal(new Set(RECIPES.map((recipe) => recipe.name)).size, RECIPES.length, '配方目录存在重复名称')
  assert.deepEqual(RECIPES.map((recipe) => recipe.name).sort(), generated.map((recipe) => recipe.name).sort())
  for (const item of generated) {
    const recipe = recipeById(item.name)
    assert.ok(recipe, `目录缺少配方 ${item.name}`)
    assert.equal(recipeSourceOf(item.name), item.source, `${item.name} 的来源路径与生成物不一致`)
    assert.ok(existsSync(`${root}/${item.source}`), `配方源码不存在：${item.source}`)
  }
})

test('每个配方：标题、摘要、场景、组成与分类齐全，且分类归属唯一', () => {
  const categoryIds = new Set(RECIPE_CATEGORIES.map((category) => category.id))
  for (const recipe of RECIPES) {
    assert.ok(recipe.title.trim(), `${recipe.name} 缺中文标题`)
    assert.ok(recipe.summary.trim().length >= 12, `${recipe.name} 摘要过短`)
    assert.ok(recipe.useCases.length > 0, `${recipe.name} 缺适用场景`)
    assert.ok(recipe.composition.length > 0, `${recipe.name} 缺组成说明`)
    assert.ok(recipe.note.trim(), `${recipe.name} 缺使用提醒`)
    assert.ok(categoryIds.has(recipe.category), `${recipe.name} 分类不存在`)
    assert.equal(
      RECIPE_CATEGORIES.filter((category) => recipesByCategory(category.id).includes(recipe)).length,
      1,
      `${recipe.name} 应且只属于一个分类`,
    )
  }
})

test('每个配方都有可加载的预览模块（previews/recipes/<Name>.preview.tsx）', () => {
  for (const recipe of RECIPES) {
    const preview = `${root}/foundation/frontends/web/react/demo/ui/previews/recipes/${recipe.name}.preview.tsx`
    assert.ok(existsSync(preview), `${recipe.name} 缺预览模块：${preview}`)
  }
})

test('配方分组页声明：/design-assets/recipes，子项指向每个配方详情', () => {
  const page = recipeGroupPageOf(60)
  assert.equal(page.title, '组合配方')
  assert.equal(page.path, recipeGroupPath())
  assert.equal(page.path, '/design-assets/recipes')
  assert.equal(page.match, 'prefix')
  assert.equal(page.order, 60)
  assert.deepEqual(
    page.children?.map((leaf) => leaf.path),
    RECIPES.map((recipe) => recipePathOf(recipe.name)),
  )
  assert.ok(page.children?.every((leaf) => leaf.title && leaf.path?.startsWith('/design-assets/recipes/') && Array.isArray(leaf.children)))
})