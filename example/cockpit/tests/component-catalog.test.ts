/**
 * 组件目录与 registry.json 一致性：目录是侧栏与分组页的事实源，registry 是组件元数据的事实源，
 * 两者不允许漏项、多项、重名或中文名漂移。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  COMPONENT_GROUPS,
  componentGroupPageOf,
  componentPathOf,
  groupIdOfComponent,
} from '../shared/domain/component-groups.ts'

const registry = JSON.parse(
  readFileSync(new URL('../../../foundation/frontends/web/react/ui/registry.json', import.meta.url), 'utf8'),
) as { components: { name: string; zh: string; category: string }[] }

test('组件目录覆盖 registry 全部组件：不漏、不重、中文名一致', () => {
  const items = COMPONENT_GROUPS.flatMap((group) => group.items.map((item) => ({ ...item, groupId: group.id })))
  const names = items.map((item) => item.name)
  assert.equal(new Set(names).size, names.length, '目录中存在重复组件')
  assert.deepEqual([...names].sort(), registry.components.map((component) => component.name).sort())
  for (const component of registry.components) {
    const item = items.find((entry) => entry.name === component.name)
    assert.equal(item?.title, component.zh, `${component.name} 的中文名与 registry 不一致`)
    assert.equal(groupIdOfComponent(component.name, component.category), item?.groupId)
  }
})

test('每个分组派生出的页面声明：路径稳定、叶子指向组件详情、标签默认可切换', () => {
  for (const [index, group] of COMPONENT_GROUPS.entries()) {
    const page = componentGroupPageOf(group.id, (index + 1) * 10)
    assert.equal(page.path, `/design-assets/${group.id}`)
    assert.equal(page.match, 'prefix')
    assert.equal(page.order, (index + 1) * 10)
    assert.deepEqual(
      page.children?.map((leaf) => leaf.path),
      group.items.map((item) => componentPathOf(group.id, item.name)),
    )
    assert.ok(page.children?.every((leaf) => leaf.title && leaf.path && Array.isArray(leaf.children)))
  }
})