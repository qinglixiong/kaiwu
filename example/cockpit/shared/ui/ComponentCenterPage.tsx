/**
 * 组件中心（设计资产模块：总览 + 5 个分组页 + 组件详情，对应侧栏三级树）：
 *   /design-assets                       总览：按「用户要做的事」分组导览全部组件，可搜索
 *   /design-assets/<group>               分组页：该用途组的组件卡片与组内搜索
 *   /design-assets/<group>/<component>   组件详情：场景预览 / 用法 / 属性 / 设计
 * 数据只读 registry.json、component-api.json、component-groups 与 previews 自动发现，不手写组件清单。
 * 预览按场景逐个展示（如表格的浏览 / 服务端分页 / 状态异常 / 快速编辑 / 批量录入），
 * 尚未接入业务页面的组件，也能在这里看清接入后的真实长相与行为。
 */

import { useMemo, useState } from 'react'
import type { ComponentType } from 'react'
import registry from '@frontends/web/react/ui/registry.json'
import api from '@frontends/web/react/ui/component-api.json'
import { PageShell } from '@frontends/web/react/ui/recipes/PageShell.tsx'
import { Tabs } from '@frontends/web/react/ui/components/Tabs.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import { Badge } from '@frontends/web/react/ui/components/Badge.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Input } from '@frontends/web/react/ui/components/Input.tsx'
import { Icon } from '@frontends/web/react/ui/components/Icon.tsx'
import { CodeView } from '@frontends/web/react/ui/components/CodeView.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { Surface } from '@frontends/web/react/ui/components/Surface.tsx'
import {
  COMPONENT_GROUPS,
  DESIGN_ASSETS_BASE,
  componentPathOf,
  groupById,
  groupIdOfComponent,
  groupPathOf,
  type ComponentGroupDef,
} from '../domain/component-groups.ts'
import {
  RECIPE_CATEGORIES,
  RECIPE_GROUP,
  RECIPES,
  recipeById,
  recipeCategoryOf,
  recipeGroupPath,
  recipePathOf,
  recipeSourceOf,
  recipesByCategory,
  type RecipeDef,
} from '../domain/recipe-catalog.ts'
import './component-center.css'

/** 预览场景的最小契约：由路由壳注入（地基 demo 的预览注册表实现），本页不直接依赖 demo。 */
export interface PreviewScenario {
  id: string
  label: string
  description: string
  Demo: ComponentType
}

interface RegistryVariant {
  name: string
  contractPath: string
  provenance?: string
}

interface RegistryExample {
  title: string
  code: string
}

interface RegistryComponent {
  name: string
  zh: string
  category: string
  summary: string
  useCases: string[]
  aliases?: string[]
  notFor: string
  caveat: string
  binding?: string
  examples: RegistryExample[]
  variants: RegistryVariant[]
}

interface ApiProp {
  name: string
  type: string
  optional: boolean
  description: string
  default: string
}

const COMPONENTS = (registry.components as unknown as RegistryComponent[])
const CATEGORY_LABELS = registry.categoryLabels as Record<string, string>
const PROPS = api.components as unknown as Record<string, ApiProp[]>

/** 行为引擎（开源）标记：卡片与详情用于区分「原生语义」与「引擎增强」。 */
const ARK_ENGINE = new Set(['checkbox', 'dialog', 'field', 'menu', 'pagination', 'select', 'sheet', 'switch', 'tabs', 'toast', 'tree'])

function engineOf(name: string): string {
  if (ARK_ENGINE.has(name)) return 'Ark UI 引擎'
  if (name === 'icon') return 'Lucide 图标'
  return '原生语义'
}

function engineNoteOf(name: string): string {
  if (ARK_ENGINE.has(name)) return 'Ark UI（MIT）提供行为、浮层定位与状态机；长相与令牌归设计层。'
  if (name === 'icon') return 'Lucide（ISC）按名取件，只打包实际用到的图标。'
  return '浏览器原生语义：行为交给原生元素，不额外引入状态机。'
}

function provenanceLabel(provenance?: string): string {
  if (provenance === 'original') return '自研'
  if (provenance === 'derived') return '衍生'
  if (provenance === 'imported') return '收编'
  return '未标注'
}

function ComponentCard({
  component,
  groupId,
  navigate,
  scenariosOf,
}: {
  component: RegistryComponent
  groupId: string
  navigate: (path: string) => void
  scenariosOf: (name: string) => PreviewScenario[]
}) {
  const scenarioCount = scenariosOf(component.name).length
  return (
    <button
      type="button"
      className="hs-cc-card"
      onClick={() => navigate(componentPathOf(groupId, component.name))}
    >
      <span className="hs-cc-card-top">
        <span className="hs-cc-card-title">{component.zh}</span>
        <Icon name="chevron-right" size="sm" tone="tertiary" className="hs-cc-card-arrow" />
      </span>
      <span className="hs-cc-card-name">{component.name}</span>
      <span className="hs-cc-card-desc">{component.summary}</span>
      <span className="hs-cc-card-foot">
        <span className="hs-cc-card-uses">{component.useCases.slice(0, 2).join(' · ')}</span>
        {scenarioCount > 1
          ? <Badge tone="brand">{scenarioCount} 个场景</Badge>
          : <span className="hs-cc-engine">{engineOf(component.name)}</span>}
      </span>
    </button>
  )
}

function ComponentDirectory({
  navigate,
  scenariosOf,
  group,
}: {
  navigate: (path: string) => void
  scenariosOf: (name: string) => PreviewScenario[]
  /** 给定分组时只展示该组（分组页）；缺省展示全部（总览）。 */
  group?: ComponentGroupDef
}) {
  const [query, setQuery] = useState('')
  const keyword = query.trim().toLowerCase()
  const scope = group ? [group] : COMPONENT_GROUPS

  const matched = useMemo(() => {
    const inScope = COMPONENTS.filter((component) => {
      const groupId = groupIdOfComponent(component.name, component.category)
      return group ? groupId === group.id : true
    })
    if (!keyword) return inScope
    return inScope.filter((component) => {
      const haystack = [component.zh, component.name, component.summary, ...component.useCases, ...(component.aliases ?? [])].join(' ').toLowerCase()
      return haystack.includes(keyword)
    })
  }, [keyword, group])

  const sections = scope.map((item) => {
    const items = matched
      .filter((component) => groupIdOfComponent(component.name, component.category) === item.id)
      .sort((a, b) => {
        const rank = (name: string) => {
          const index = item.items.findIndex((entry) => entry.name === name)
          return index < 0 ? Number.MAX_SAFE_INTEGER : index
        }
        return rank(a.name) - rank(b.name) || a.zh.localeCompare(b.zh)
      })
    return { group: item, items }
  }).filter((section) => section.items.length > 0)

  const total = group ? group.items.length : COMPONENTS.length
  const badge = keyword
    ? `${matched.length} / ${total} 个组件`
    : group ? `${total} 个组件` : `${total} 个组件 · ${COMPONENT_GROUPS.length} 组 · ${RECIPES.length} 个配方`

  return (
    <PageShell
      title={group ? group.title : '组件中心'}
      description={group
        ? group.blurb
        : '设计资产里的界面零件。按你要做的事分组，点开就能看到真实长相与交互；还没接入页面的组件，也能先看清它接入后的样子。'}
      actions={<Badge tone="neutral">{badge}</Badge>}
    >
      <div className="hs-cc-toolbar">
        <Input
          className="hs-cc-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          prefix={<Icon name="search" size="sm" tone="tertiary" />}
          placeholder={group ? `在${group.title}中搜索组件…` : '搜索组件：表格、录入、弹窗…'}
          aria-label="搜索组件"
          clearable
        />
      </div>

      {sections.length > 0 ? (
        <div className="hs-cc-groups">
          {sections.map(({ group: sectionGroup, items }) => (
            <section key={sectionGroup.id} className="hs-cc-group" aria-labelledby={group ? undefined : `hs-cc-group-${sectionGroup.id}`}>
              {group ? null : (
                <div className="hs-cc-group-head">
                  <div className="hs-cc-group-titles">
                    <h2 id={`hs-cc-group-${sectionGroup.id}`} className="hs-heading-2 hs-cc-group-title">
                      <Icon name={sectionGroup.icon} size="sm" tone="tertiary" />
                      {sectionGroup.title}
                    </h2>
                    <p className="hs-cc-group-blurb">{sectionGroup.blurb}</p>
                  </div>
                  <div className="hs-cc-group-actions">
                    <span className="hs-cc-group-count">{items.length} 个</span>
                    <Button variant="ghost" size="sm" onClick={() => navigate(groupPathOf(sectionGroup.id))}>
                      查看分组
                      <Icon name="arrow-right" size="sm" />
                    </Button>
                  </div>
                </div>
              )}
              <div className="hs-cc-grid">
                {items.map((component) => (
                  <ComponentCard
                    key={component.name}
                    component={component}
                    groupId={sectionGroup.id}
                    navigate={navigate}
                    scenariosOf={scenariosOf}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <Empty
          title="没有匹配的组件"
          description={group ? `「${group.title}」组里没有匹配的组件，换个关键词试试。` : '换个关键词试试，比如「表格」「录入」「弹窗」。'}
          action={<Button size="sm" onClick={() => setQuery('')}>清空搜索</Button>}
        />
      )}
      {!group && !keyword ? <RecipeOverview navigate={navigate} /> : null}
    </PageShell>
  )
}

function RecipeOverview({ navigate }: { navigate: (path: string) => void }) {
  return (
    <div className="hs-cc-groups">
      <section aria-labelledby="hs-cc-group-recipes">
        <Stack gap={4}>
          <div className="hs-cc-group-head">
            <div className="hs-cc-group-titles">
              <h2 id="hs-cc-group-recipes" className="hs-heading-2 hs-cc-group-title">
                <Icon name={RECIPE_GROUP.icon} size="sm" tone="tertiary" />
                {RECIPE_GROUP.title}
              </h2>
              <p className="hs-cc-group-blurb">{RECIPE_GROUP.blurb}</p>
            </div>
            <div className="hs-cc-group-actions">
              <span className="hs-cc-group-count">{RECIPES.length} 个配方</span>
              <Button variant="ghost" size="sm" onClick={() => navigate(recipeGroupPath())}>
                查看配方
                <Icon name="arrow-right" size="sm" />
              </Button>
            </div>
          </div>
          <div className="hs-cc-grid">
            {RECIPE_CATEGORIES.map((category) => {
              const items = recipesByCategory(category.id)
              return (
                <Surface key={category.id} variant="outline" padding="md">
                  <Stack gap={2}>
                    <span className="hs-cc-card-top">
                      <span className="hs-cc-card-title">{category.title}</span>
                      <span className="hs-cc-engine">{items.length} 个</span>
                    </span>
                    <span className="hs-cc-card-desc">{category.blurb}</span>
                    <span className="hs-cc-chips">
                      {items.slice(0, 4).map((item) => <Badge key={item.name} tone="neutral">{item.title}</Badge>)}
                      {items.length > 4 ? <Badge tone="neutral">+{items.length - 4}</Badge> : null}
                    </span>
                  </Stack>
                </Surface>
              )
            })}
          </div>
        </Stack>
      </section>
    </div>
  )
}

function RecipeCard({
  recipe,
  navigate,
  scenariosOf,
}: {
  recipe: RecipeDef
  navigate: (path: string) => void
  scenariosOf: (name: string) => PreviewScenario[]
}) {
  const scenarioCount = scenariosOf(recipe.name).length
  return (
    <button
      type="button"
      className="hs-cc-card"
      onClick={() => navigate(recipePathOf(recipe.name))}
    >
      <span className="hs-cc-card-top">
        <span className="hs-cc-card-title">{recipe.title}</span>
        <Icon name="chevron-right" size="sm" tone="tertiary" className="hs-cc-card-arrow" />
      </span>
      <span className="hs-cc-card-name">{recipe.name}</span>
      <span className="hs-cc-card-desc">{recipe.summary}</span>
      <span className="hs-cc-card-foot">
        <span className="hs-cc-card-uses">{recipe.composition.slice(0, 3).join(' · ')}</span>
        <Badge tone="brand">{scenarioCount > 1 ? `${scenarioCount} 个场景` : `${recipe.composition.length} 个件`}</Badge>
      </span>
    </button>
  )
}

function RecipeDirectory({
  navigate,
  scenariosOf,
}: {
  navigate: (path: string) => void
  scenariosOf: (name: string) => PreviewScenario[]
}) {
  const [query, setQuery] = useState('')
  const keyword = query.trim().toLowerCase()
  const matched = useMemo(() => {
    if (!keyword) return RECIPES
    return RECIPES.filter((recipe) => {
      const haystack = [
        recipe.title,
        recipe.name,
        recipe.summary,
        recipe.note,
        ...recipe.useCases,
        ...recipe.composition,
        recipeCategoryOf(recipe).title,
      ].join(' ').toLowerCase()
      return haystack.includes(keyword)
    })
  }, [keyword])
  const sections = RECIPE_CATEGORIES.map((category) => ({
    category,
    items: matched.filter((recipe) => recipe.category === category.id),
  })).filter((section) => section.items.length > 0)

  return (
    <PageShell
      title={RECIPE_GROUP.title}
      description={RECIPE_GROUP.blurb}
      actions={<Badge tone="neutral">{keyword ? `${matched.length} / ${RECIPES.length} 个配方` : `${RECIPES.length} 个配方 · ${RECIPE_CATEGORIES.length} 类`}</Badge>}
    >
      <Stack gap={4}>
        <div className="hs-cc-toolbar">
          <Input
            className="hs-cc-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            prefix={<Icon name="search" size="sm" tone="tertiary" />}
            placeholder="搜索配方：表格、弹层、页面骨架…"
            aria-label="搜索配方"
            clearable
          />
        </div>
        {sections.length > 0 ? (
          <Stack gap={6}>
            {sections.map(({ category, items }) => (
              <section key={category.id} aria-labelledby={`hs-cc-recipe-${category.id}`}>
                <Stack gap={4}>
                  <div className="hs-cc-group-head">
                    <div className="hs-cc-group-titles">
                      <h2 id={`hs-cc-recipe-${category.id}`} className="hs-heading-2 hs-cc-group-title">{category.title}</h2>
                      <p className="hs-cc-group-blurb">{category.blurb}</p>
                    </div>
                    <span className="hs-cc-group-count">{items.length} 个</span>
                  </div>
                  <div className="hs-cc-grid">
                    {items.map((recipe) => (
                      <RecipeCard key={recipe.name} recipe={recipe} navigate={navigate} scenariosOf={scenariosOf} />
                    ))}
                  </div>
                </Stack>
              </section>
            ))}
          </Stack>
        ) : (
          <Empty
            title="没有匹配的配方"
            description="换个关键词试试，比如「表格」「弹层」「筛选」。"
            action={<Button size="sm" onClick={() => setQuery('')}>清空搜索</Button>}
          />
        )}
      </Stack>
    </PageShell>
  )
}

function RecipeDetail({
  recipe,
  navigate,
  scenariosOf,
}: {
  recipe: RecipeDef
  navigate: (path: string) => void
  scenariosOf: (name: string) => PreviewScenario[]
}) {
  const scenarios = useMemo(() => scenariosOf(recipe.name), [recipe.name, scenariosOf])
  const [scenarioId, setScenarioId] = useState(scenarios[0]?.id ?? '')
  const active = scenarios.find((scenario) => scenario.id === scenarioId) ?? scenarios[0]
  const ActiveDemo = active?.Demo
  const category = recipeCategoryOf(recipe)

  return (
    <PageShell
      className="hs-cc-detail"
      title={(
        <span className="hs-cc-title">
          {recipe.title}
          <code className="hs-cc-key">{recipe.name}</code>
        </span>
      )}
      description={recipe.summary}
      actions={(
        <div className="hs-cc-badges">
          <Badge tone="brand">{RECIPE_GROUP.title}</Badge>
          <Badge tone="neutral">{category.title}</Badge>
          <Badge tone="neutral">{recipe.composition.length} 个件</Badge>
        </div>
      )}
    >
      <Stack gap={4}>
        <nav className="hs-cc-crumbs" aria-label="面包屑">
          <Button variant="ghost" size="sm" onClick={() => navigate(DESIGN_ASSETS_BASE)}>
            <Icon name="arrow-left" size="sm" />
            组件中心
          </Button>
          <Icon name="chevron-right" size="sm" tone="tertiary" />
          <Button variant="ghost" size="sm" onClick={() => navigate(recipeGroupPath())}>{RECIPE_GROUP.title}</Button>
          <Icon name="chevron-right" size="sm" tone="tertiary" />
          <span className="hs-cc-crumb-current">{recipe.title}</span>
        </nav>

        <Surface variant="outline" padding="md">
          <Stack gap={3}>
            <div className="hs-cc-fact">
              <span className="hs-cc-fact-label">适用场景</span>
              <div className="hs-cc-chips">
                {recipe.useCases.map((useCase) => <Badge key={useCase} tone="neutral">{useCase}</Badge>)}
              </div>
            </div>
            <div className="hs-cc-fact">
              <span className="hs-cc-fact-label">组成</span>
              <div className="hs-cc-chips">
                {recipe.composition.map((part) => <Badge key={part} tone="neutral">{part}</Badge>)}
              </div>
            </div>
            <Stack gap={2}>
              <span className="hs-cc-fact-label">使用提醒</span>
              <span className="hs-cc-fact-text">{recipe.note}</span>
            </Stack>
            <Stack gap={2}>
              <span className="hs-cc-fact-label">实现来源</span>
              <Text variant="code" tone="tertiary" className="hs-cc-source">{recipeSourceOf(recipe.name)}</Text>
            </Stack>
          </Stack>
        </Surface>

        <div className="hs-cc-preview">
          {active ? (
            <>
              {scenarios.length > 1 ? (
                <div className="hs-cc-scenarios" role="group" aria-label="预览场景">
                  {scenarios.map((scenario) => (
                    <button
                      key={scenario.id}
                      type="button"
                      className="hs-cc-scenario"
                      aria-pressed={scenario.id === active.id}
                      onClick={() => setScenarioId(scenario.id)}
                    >
                      {scenario.label}
                    </button>
                  ))}
                </div>
              ) : null}
              <p className="hs-cc-scenario-desc">{active.description}</p>
              <div className="hs-cc-stage">
                {ActiveDemo ? <ActiveDemo key={active.id} /> : null}
              </div>
            </>
          ) : (
            <Empty
              title="该配方暂无预览"
              description={`补充 previews/recipes/${recipe.name}.preview.tsx 后会自动出现在这里。`}
            />
          )}
        </div>
      </Stack>
    </PageShell>
  )
}

function ComponentDetail({
  component,
  group,
  navigate,
  scenariosOf,
}: {
  component: RegistryComponent
  group: ComponentGroupDef
  navigate: (path: string) => void
  scenariosOf: (name: string) => PreviewScenario[]
}) {
  const [tab, setTab] = useState('preview')
  const scenarios = useMemo(() => scenariosOf(component.name), [component.name, scenariosOf])
  const [scenarioId, setScenarioId] = useState(scenarios[0]?.id ?? '')
  const active = scenarios.find((scenario) => scenario.id === scenarioId) ?? scenarios[0]
  const ActiveDemo = active?.Demo
  const props = PROPS[component.name] ?? []
  const categoryLabel = CATEGORY_LABELS[component.category] ?? component.category

  return (
    <PageShell
      className="hs-cc-detail"
      title={(
        <span className="hs-cc-title">
          {component.zh}
          <code className="hs-cc-key">{component.name}</code>
        </span>
      )}
      description={component.summary}
      actions={(
        <div className="hs-cc-badges">
          <Badge tone="brand">{group.title}</Badge>
          <Badge tone="neutral">{categoryLabel}</Badge>
          <Badge tone="neutral">{engineOf(component.name)}</Badge>
        </div>
      )}
    >
      <nav className="hs-cc-crumbs" aria-label="面包屑">
        <Button variant="ghost" size="sm" onClick={() => navigate(DESIGN_ASSETS_BASE)}>
          <Icon name="arrow-left" size="sm" />
          组件中心
        </Button>
        <Icon name="chevron-right" size="sm" tone="tertiary" />
        <Button variant="ghost" size="sm" onClick={() => navigate(groupPathOf(group.id))}>{group.title}</Button>
        <Icon name="chevron-right" size="sm" tone="tertiary" />
        <span className="hs-cc-crumb-current">{component.zh}</span>
      </nav>

      <div className="hs-cc-facts">
        <div className="hs-cc-fact">
          <span className="hs-cc-fact-label">适用场景</span>
          <div className="hs-cc-chips">
            {component.useCases.map((useCase) => <Badge key={useCase} tone="neutral">{useCase}</Badge>)}
          </div>
        </div>
        {component.notFor ? (
          <div className="hs-cc-fact">
            <span className="hs-cc-fact-label">不适用</span>
            <span className="hs-cc-fact-text">{component.notFor}</span>
          </div>
        ) : null}
        <div className="hs-cc-fact">
          <span className="hs-cc-fact-label">使用提醒</span>
          <span className="hs-cc-fact-text">{component.caveat}</span>
        </div>
      </div>

      <Tabs
        value={tab}
        onValueChange={setTab}
        items={[
          { value: 'preview', label: '场景预览' },
          { value: 'usage', label: '用法' },
          { value: 'props', label: '属性' },
          { value: 'design', label: '设计' },
        ]}
      >
        <Tabs.Panel value="preview">
          {active ? (
            <div className="hs-cc-preview">
              {scenarios.length > 1 ? (
                <div className="hs-cc-scenarios" role="group" aria-label="预览场景">
                  {scenarios.map((scenario) => (
                    <button
                      key={scenario.id}
                      type="button"
                      className="hs-cc-scenario"
                      aria-pressed={scenario.id === active.id}
                      onClick={() => setScenarioId(scenario.id)}
                    >
                      {scenario.label}
                    </button>
                  ))}
                </div>
              ) : null}
              <p className="hs-cc-scenario-desc">{active.description}</p>
              <div className="hs-cc-stage">
                {ActiveDemo ? <ActiveDemo key={active.id} /> : null}
              </div>
            </div>
          ) : (
            <Empty title="该组件暂无预览" description="补充 previews/<组件>.preview.tsx 后会自动出现在这里。" />
          )}
        </Tabs.Panel>

        <Tabs.Panel value="usage">
          {component.examples.length > 0 ? (
            <Stack gap={4}>
              {component.examples.map((example) => (
                <div key={example.title} className="hs-cc-example">
                  <Text variant="caption" tone="tertiary">{example.title}</Text>
                  <CodeView code={example.code} language="tsx" />
                </div>
              ))}
            </Stack>
          ) : (
            <Empty title="暂无用法示例" description="按上方适用场景接入即可。" />
          )}
        </Tabs.Panel>

        <Tabs.Panel value="props">
          {props.length > 0 ? (
            <div className="hs-cc-prop-list">
              {props.map((prop) => (
                <div key={prop.name} className="hs-cc-prop">
                  <div className="hs-cc-prop-name">
                    <Text variant="code">{prop.name}</Text>
                    {prop.optional ? null : <Badge tone="warn">必填</Badge>}
                  </div>
                  <div className="hs-cc-prop-body">
                    {prop.description ? <Text tone="secondary">{prop.description}</Text> : null}
                    <div className="hs-cc-prop-meta">
                      <Text variant="code" tone="tertiary">{prop.type}</Text>
                      <Text variant="caption" tone="tertiary">默认 {prop.default}</Text>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="该组件没有对外属性" description="直接按用法示例使用即可。" />
          )}
        </Tabs.Panel>

        <Tabs.Panel value="design">
          <div className="hs-cc-design">
            <div className="hs-cc-block">
              <Text variant="caption" tone="tertiary">长相方案</Text>
              <div className="hs-cc-variants">
                {component.variants.map((variant) => (
                  <div key={variant.name} className="hs-cc-variant">
                    <div className="hs-cc-variant-head">
                      <Badge tone="brand">{variant.name}</Badge>
                      <Text variant="caption" tone="tertiary">{provenanceLabel(variant.provenance)}</Text>
                    </div>
                    <Text variant="code" tone="tertiary">{variant.contractPath}</Text>
                  </div>
                ))}
              </div>
            </div>
            <div className="hs-cc-block">
              <Text variant="caption" tone="tertiary">行为引擎（开源）</Text>
              <Text tone="secondary">{engineOf(component.name)} · {engineNoteOf(component.name)}</Text>
            </div>
            <div className="hs-cc-block">
              <Text variant="caption" tone="tertiary">实现绑定</Text>
              <Text variant="code" tone="secondary">{component.binding ?? '—'}</Text>
            </div>
          </div>
        </Tabs.Panel>
      </Tabs>
    </PageShell>
  )
}

function NotFound({ message, onBack }: { message: string; onBack: () => void }) {
  return (
    <PageShell title="没有找到这个组件" description={message}>
      <div>
        <Button onClick={onBack}>返回组件中心</Button>
      </div>
    </PageShell>
  )
}

export default function ComponentCenter({
  path,
  navigate,
  scenariosOf,
  recipeScenariosOf,
}: {
  path: string
  navigate: (path: string) => void
  scenariosOf: (name: string) => PreviewScenario[]
  recipeScenariosOf?: (name: string) => PreviewScenario[]
}) {
  const segments = path.split('/').filter(Boolean)
  const groupId = segments[0] === 'design-assets' ? segments[1] : undefined
  const selectedName = segments[0] === 'design-assets' ? segments[2] : undefined

  // 总览
  if (!groupId) return <ComponentDirectory navigate={navigate} scenariosOf={scenariosOf} />

  // 组合配方：分组页与配方详情
  if (groupId === RECIPE_GROUP.id) {
    const recipeScenarios = recipeScenariosOf ?? (() => [])
    if (!selectedName) return <RecipeDirectory navigate={navigate} scenariosOf={recipeScenarios} />
    const recipe = recipeById(selectedName)
    if (!recipe) {
      return <NotFound message={`组合配方里没有「${selectedName}」这个配方。`} onBack={() => navigate(recipeGroupPath())} />
    }
    return <RecipeDetail recipe={recipe} navigate={navigate} scenariosOf={recipeScenarios} />
  }

  const group = groupById(groupId)
  if (!group) {
    return <NotFound message={`组件中心里没有「${groupId}」这个分组。`} onBack={() => navigate(DESIGN_ASSETS_BASE)} />
  }

  // 分组页
  if (!selectedName) return <ComponentDirectory group={group} navigate={navigate} scenariosOf={scenariosOf} />

  // 详情：按 URL 里的分组定位组件；组件实际归属不一致时以目录为准
  const component = COMPONENTS.find((item) => item.name === selectedName)
  if (!component) {
    return <NotFound message={`「${group.title}」里没有「${selectedName}」这个组件。`} onBack={() => navigate(groupPathOf(group.id))} />
  }
  const actualGroup = groupById(groupIdOfComponent(component.name, component.category)) ?? group
  return (
    <ComponentDetail
      key={component.name}
      component={component}
      group={actualGroup}
      navigate={navigate}
      scenariosOf={scenariosOf}
    />
  )
}