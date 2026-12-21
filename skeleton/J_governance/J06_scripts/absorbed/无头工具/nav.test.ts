/**
 * 导航模型：三级结构（模块 › 页面 › 页面子项）、结构不变量、激活链、管理分区沉底、合法叶子校验。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { discoverModules } from './module-discovery.mjs'
import {
  buildAppNav,
  findModulePage,
  resolveModuleTab,
  validateModules,
  validatePlacements,
  type ModuleManifest,
  type ModulePlacement,
  type NavSectionId,
  type ProjectManifest,
} from '../kernel/domain/module.ts'
import {
  activationPath,
  activeNavPath,
  attrsOf,
  blockedOf,
  behaviorOf,
  breadcrumbs,
  canCollapse,
  flattenLeaves,
  findActivePath,
  iconLeaves,
  isNodeActive,
  isOpen,
  isReachable,
  kindOf,
  navForProject,
  projectOfPath,
  projectOptions,
  reachableChildren,
  resolvedOpen,
  sectionEntry,
  splitSections,
  validateNav,
  validateVisibleNav,
  type NavSection,
} from '../kernel/domain/nav.ts'

const sections: NavSection[] = [
  {
    id: 'work',
    title: '工作台',
    nodes: [
      {
        id: 'cockpit',
        title: '驾驶舱',
        children: [
          { id: 'overview', title: '总览', path: '/', children: [] },
          { id: 'tasks', title: '任务', path: '/tasks', children: [] },
        ],
      },
      { id: 'planned', title: '待开放', status: 'planned', tool: 'later', children: [] },
    ],
  },
  {
    id: 'console',
    title: '管理',
    layer: '管理分区',
    nodes: [{ id: 'settings', title: '设置', path: '/settings', children: [] }],
  },
]

test('拍平只留叶子，且按声明顺序', () => {
  assert.deepEqual(
    flattenLeaves(sections[0].nodes).map((node) => node.id),
    ['overview', 'tasks', 'planned'],
  )
})

test('当前路径按最长前缀落在叶子上', () => {
  const tree: NavSection[] = [{
    id: 'assets-tree',
    title: '前端地基',
    nodes: [{
      id: 'assets',
      title: '前端地基',
      children: [
        { id: 'overview', title: '总览', path: '/assets', children: [] },
        { id: 'components', title: '组件', path: '/assets/components', children: [] },
      ],
    }],
  }]
  assert.equal(activeNavPath(tree, '/assets/components/table')?.at(-1)?.id, 'components')
  assert.equal(activeNavPath(tree, '/assets/unknown')?.at(-1)?.id, 'overview')
  assert.equal(activeNavPath(tree, '/nothing'), null)
})

test('图标栏：一级项各一个图标，分组落到第一个可进入叶子', () => {
  const icons = iconLeaves(sections[0].nodes)
  assert.deepEqual(icons.map((node) => node.id), ['cockpit'])
  assert.equal(icons[0]?.path, '/')
})

test('分区沉底：业务分区在前，管理分区在后', () => {
  const { business, platform } = splitSections(sections)
  assert.deepEqual(business.map((s) => s.id), ['work'])
  assert.deepEqual(platform.map((s) => s.id), ['console'])
})

test('激活链从分区根一直找到叶子', () => {
  const path = findActivePath(sections, (node) => node.path === '/tasks')
  assert.deepEqual(path?.map((node) => node.id), ['cockpit', 'tasks'])
})

test('分区落点取第一张可进入页面', () => {
  assert.equal(sectionEntry(sections[0])?.path, '/')
  assert.equal(sectionEntry(sections[1])?.path, '/settings')
})

test('展开状态：显式优先，其次声明默认，最后收起', () => {
  const group = sections[0].nodes[0]
  assert.equal(isOpen(group, {}), false)
  assert.equal(isOpen(group, { cockpit: true }), true)
  assert.equal(isOpen({ ...group, navDefaultOpen: true }, {}), true)
})

test('合法叶子 / 不合法叶子', () => {
  assert.equal(isReachable({ id: 'a', title: 'A', path: '/a', children: [] }), true)
  assert.equal(isReachable({ id: 'b', title: 'B', tool: 'panel', children: [] }), true)
  assert.equal(isReachable({ id: 'c', title: 'C', children: [] }), false)
  assert.equal(isReachable({ id: 'g', title: 'G', children: [{ id: 'x', title: 'X', path: '/x', children: [] }] }), true)
})

test('校验：缺 path 的叶子与四级套娃都会被指出；三级（分区 › 模块 › 页面）合法', () => {
  const bad: NavSection[] = [
    {
      id: 'bad',
      nodes: [
        { id: 'empty', title: '空叶子', children: [] },
        {
          id: 'project',
          title: '项目',
          children: [
            {
              id: 'module',
              title: '模块',
              children: [
                {
                  id: 'nested',
                  title: '四级的套娃',
                  children: [{ id: 'leaf', title: '叶子', path: '/leaf', children: [] }],
                },
              ],
            },
          ],
        },
      ],
    },
  ]
  const errors = validateNav(bad)
  assert.equal(errors.length, 2)
  assert.ok(errors.some((e) => e.includes('empty')))
  assert.ok(errors.some((e) => e.includes('nested')))
  assert.deepEqual(validateNav(sections), [])
  const threeLevels: NavSection[] = [{
    id: 'three',
    nodes: [{
      id: 'project',
      title: '项目',
      children: [{
        id: 'module',
        title: '模块',
        children: [{ id: 'page', title: '页面', path: '/p', children: [] }],
      }],
    }],
  }]
  assert.deepEqual(validateNav(threeLevels), [])
})

test('面包屑：分区 › 分组 › 当前叶子', () => {
  assert.deepEqual(
    breadcrumbs(sections, '/tasks').map((crumb) => crumb.label),
    ['工作台', '驾驶舱', '任务'],
  )
  assert.equal(breadcrumbs(sections, '/nope').length, 0)
})

// 真实项目落位派生导航：与生成器、门禁共用同一个目录发现器，不另写一套扫描逻辑。
const root = path.resolve(import.meta.dirname, '../..')

async function realPlacements(): Promise<ModulePlacement[]> {
  return discoverModules(root)
}

test('真实落位 → 有几个分区就有几栏、树不超过三级、模块按目录分区、路径唯一、order 排序', async () => {
  const placements = await realPlacements()
  assert.ok(placements.length >= 1, '至少要有一个模块')
  assert.deepEqual(validatePlacements(placements), [])
  assert.deepEqual(validateModules(placements.map((item) => item.module)), [])

  const byKey = new Map(placements.map((item) => [`${item.project.id}/${item.module.id}`, item.module]))
  const projectIds = new Set(placements.map((item) => item.project.id))

  const appNav = buildAppNav(placements)
  assert.deepEqual(validateVisibleNav(appNav), [])
  const visible = placements.filter((item) => item.module.pages.some((page) => !page.hidden))
  const expectedSections = ['business', 'manage'].filter((section) => visible.some((item) => item.section === section))
  assert.equal(appNav.length, expectedSections.length, '有几个分区就几栏，不补空栏')
  assert.deepEqual(appNav.map((section) => section.id), expectedSections, '业务在前、管理沉底')
  if (appNav.length > 1) {
    assert.deepEqual(appNav.map((section) => section.title), ['业务', '后台管理'], '两个分区齐全时才有分区标题')
  } else {
    assert.equal(appNav[0]?.title, undefined, '单分区不显示分区标题')
  }
  for (const section of appNav) {
    assert.equal(section.layer, section.id === 'business' ? '业务分区' : '管理分区')
  }

  // 单项目：项目这一层不占行，一级项就是模块；多项目：一级项是项目分组，模块在其下
  const leafIds = (section?: NavSection) => {
    const nodes = section?.nodes ?? []
    if (projectIds.size === 1) return nodes.map((node) => node.id)
    return nodes.flatMap((project) => project.children.map((child) => child.id.split(':').at(-1)!))
  }
  const idsBySection = new Map(appNav.map((section) => [section.id, leafIds(section)]))
  for (const item of visible) {
    const ids = idsBySection.get(item.section) ?? []
    assert.ok(ids.includes(item.module.id), `模块 ${item.project.id}/${item.module.id} 未出现在 ${item.section} 分区`)
  }
  for (const [sectionId, ids] of idsBySection) {
    for (const id of ids) {
      const placed = placements.some((item) => item.section === sectionId && item.module.id === id)
      assert.ok(placed, `一级项 ${id} 没有对应 ${sectionId} 模块`)
    }
  }

  const paths = new Set<string>()
  const walk = (nodes: NavSection['nodes']) => {
    for (const node of nodes) {
      if (node.path) {
        assert.ok(!paths.has(node.path), `导航路径重复：${node.path}`)
        paths.add(node.path)
      }
      walk(node.children)
    }
  }
  for (const section of appNav) walk(section.nodes)

  const orderOf = (node: NavSection['nodes'][number]) => {
    const parts = node.id.split(':')
    const moduleId = parts.at(-1)!
    const projectId = parts.length > 1 ? parts[0]! : placements[0]!.project.id
    return byKey.get(`${projectId}/${moduleId}`)?.order ?? 0
  }
  // 多项目时排序以项目分组为单位（与门禁 modules 同口径）：每组内按 order/id 排
  const groupsOf = (section: NavSection | undefined): NavSection['nodes'][] =>
    projectIds.size === 1 ? [section?.nodes ?? []] : (section?.nodes ?? []).map((project) => project.children)
  const sorted = (nodes: NavSection['nodes']) =>
    [...nodes]
      .map((node) => ({ node, key: `${orderOf(node)}:${node.id.split(':').at(-1)!}` }))
      .sort((a, b) => {
        const [ao, ai] = a.key.split(':')
        const [bo, bi] = b.key.split(':')
        return Number(ao) - Number(bo) || String(ai).localeCompare(String(bi))
      })
      .map((item) => item.key)
  for (const section of appNav) {
    for (const nodes of groupsOf(section)) {
      const actual = nodes.map((node) => `${orderOf(node)}:${node.id.split(':').at(-1)!}`)
      assert.deepEqual(actual, sorted(nodes), '分组内一级未按 order/id 排序')
    }
  }
})

// 分区可以缺：导航只生成真正存在的分区，单分区不给分区标题；分区由目录决定，声明里没有 kind。
const demoProject: ProjectManifest = { id: 'demo', title: '示例项目', defaultRoute: '/demo' }

function placement(id: string, section: NavSectionId, order: number): ModulePlacement {
  return {
    project: demoProject,
    section,
    module: { id, title: id, order, pages: [{ id, title: id, path: `/${id}` }] },
  }
}

test('分区可以缺：只有业务分区时导航只有一栏，且不显示分区标题', () => {
  const nav = buildAppNav([placement('home', 'business', 10)])
  assert.equal(nav.length, 1)
  assert.equal(nav[0]?.id, 'business')
  assert.equal(nav[0]?.title, undefined, '单分区不显示分区标题')
  assert.deepEqual(validateNav(nav), [])
})

test('分区可以缺：只有管理分区时同样只有一栏、无标题，且落在管理分区', () => {
  const nav = buildAppNav([placement('settings', 'manage', 10)])
  assert.equal(nav.length, 1)
  assert.equal(nav[0]?.id, 'manage')
  assert.equal(nav[0]?.title, undefined, '单分区不显示分区标题')
  assert.equal(nav[0]?.layer, '管理分区')
})

test('多项目分组：装第二个项目时一级项是项目分组，单项目时不占行', () => {
  const second: ProjectManifest = { id: 'demo-shop', title: '门店演示', defaultRoute: '/demo-shop' }
  const mk = (project: ProjectManifest, id: string, section: NavSectionId, order: number): ModulePlacement => ({
    project,
    section,
    module: { id, title: id, order, pages: [{ id, title: id, path: `/${project.id}/${id}` }] },
  })

  const single = buildAppNav([mk(demoProject, 'home', 'business', 10)])
  assert.ok(single[0]?.nodes[0] && !single[0]!.nodes[0]!.children.length, '单项目：一级项直接是模块叶子')

  const nav = buildAppNav([
    mk(demoProject, 'home', 'business', 10),
    mk(second, 'shopfront', 'business', 10),
  ])
  assert.deepEqual(validateNav(nav), [])
  const groups = nav[0]!.nodes
  assert.deepEqual(groups.map((node) => node.id), ['demo', 'demo-shop'], '双项目：一级项是项目分组，按 order/id 排')
  assert.deepEqual(groups[0]!.children.map((child) => child.id), ['demo:home'], '模块收进项目分组内')
})

test('页面 children 槽位：单页带 children 也保留模块 › 页面 › 叶子三级，不拍平', () => {
  const leaf = (id: string) => ({ id, title: id, path: `/help/${id}`, children: [] })
  const nav = buildAppNav([{
    project: demoProject, section: 'business',
    module: {
      id: 'help', title: '帮助文档', order: 20, navDefaultOpen: true,
      pages: [{
        id: 'new', title: '新增', path: '/help', match: 'prefix', navDefaultOpen: true,
        children: [leaf('atom-prep'), leaf('atom-signoff')],
      }],
    },
  }])
  assert.deepEqual(validateNav(nav), [])
  const moduleNode = nav[0]!.nodes[0]!
  assert.equal(moduleNode.id, 'help', '模块成组由结构决定，不因单页被拍平')
  assert.equal(moduleNode.title, '帮助文档')
  assert.equal(moduleNode.path, undefined, '分组不路由')
  assert.equal(moduleNode.navDefaultOpen, true)
  const pageNode = moduleNode.children[0]!
  assert.equal(pageNode.id, 'help:new', '页面是模块的子项')
  assert.equal(pageNode.title, '新增', '分组语义落在页面上')
  assert.equal(pageNode.path, undefined, '带 children 的页面不路由')
  assert.deepEqual(pageNode.children.map((node) => node.path), ['/help/atom-prep', '/help/atom-signoff'])
  assert.equal(activeNavPath(nav, '/help/atom-signoff')?.at(-1)?.id, 'atom-signoff')
  assert.deepEqual(breadcrumbs(nav, '/help/atom-signoff').map((crumb) => crumb.label), ['帮助文档', '新增', 'atom-signoff'])
})

test('结构校验：模块成组由 pages 表达，页面子项只能一层，拒绝抬升与套娃', () => {
  const leaf = { id: 'leaf', title: '叶子', path: '/help/leaf', children: [] }
  const ok: ModuleManifest = {
    id: 'help', title: '帮助文档', order: 20, navDefaultOpen: true,
    pages: [{ id: 'new', title: '新增', path: '/help', match: 'prefix', navDefaultOpen: true, children: [leaf] }],
  }
  assert.deepEqual(validateModules([ok]), [])
  const nested: ModuleManifest = {
    ...ok,
    pages: [{ ...ok.pages[0]!, children: [{ id: 'group', title: '子分组', children: [leaf] }] }],
  }
  assert.ok(validateModules([nested]).some((error) => error.includes('页面 children 只能一层')))
  const noPath: ModuleManifest = {
    ...ok,
    pages: [{ ...ok.pages[0]!, children: [{ id: 'broken', title: '断链', children: [] }] }],
  }
  assert.ok(validateModules([noPath]).some((error) => error.includes('必须有 path / tool / action')))
})

test('结构不变量：单页且页面无 children 才把模块与页面合并成一行', () => {
  const nav = buildAppNav([{
    project: demoProject, section: 'business',
    module: {
      id: 'plain', title: '单页模块', order: 10,
      pages: [{ id: 'only', title: '唯一页面', path: '/plain' }],
    },
  }])
  const node = nav[0]!.nodes[0]!
  assert.equal(node.id, 'plain')
  assert.equal(node.path, '/plain')
  assert.equal(node.children.length, 0, '没有子项就不生空分组')
  assert.deepEqual(validateNav(nav), [])
})

test('页面 children 槽位：多页模块里页面自成分组，另一页仍是叶子', () => {
  const page = (id: string, children?: { id: string; title: string; path: string; children: [] }[]) => ({
    id, title: id, path: `/x/${id}`, ...(children ? { children } : {}),
  })
  const nav = buildAppNav([{
    project: demoProject, section: 'business',
    module: {
      id: 'multi', title: '多页模块', order: 10,
      pages: [
        page('grouped', [{ id: 'leaf', title: '叶子', path: '/x/grouped/leaf', children: [] }]),
        page('plain'),
      ],
    },
  }])
  assert.deepEqual(validateNav(nav), [])
  const pages = nav[0]!.nodes[0]!.children
  assert.deepEqual(pages.map((node) => node.id), ['multi:grouped', 'multi:plain'])
  assert.equal(pages[0]?.path, undefined, '带子项的页面是分组')
  assert.equal(pages[0]?.children[0]?.path, '/x/grouped/leaf')
  assert.equal(pages[1]?.path, '/x/plain', '无子项的页面是叶子')
  const modules = [{
    id: 'multi', title: '多页模块', order: 10,
    pages: [
      page('grouped', [{ id: 'leaf', title: '叶子', path: '/x/grouped/leaf', children: [] }]),
      page('plain'),
    ],
  }]
  assert.equal(findModulePage(modules, '/x/grouped/leaf')?.page.id, 'grouped')
})

test('多项目切换器不占侧栏层级：项目 › 模块 › 分组 › 叶子按渲染后的三级校验', () => {
  const leaf = (id: string) => ({ id, title: id, path: `/help/${id}`, children: [] })
  const second: ProjectManifest = { id: 'other', title: '另一个项目', defaultRoute: '/other' }
  const nav = buildAppNav([
    {
      project: demoProject, section: 'business',
      module: {
        id: 'help', title: '帮助文档', order: 10,
        pages: [{ id: 'new', title: '新增', path: '/help', match: 'prefix', children: [
          leaf('atom-prep'), leaf('atom-signoff'),
        ] }],
      },
    },
    {
      project: second, section: 'business',
      module: { id: 'home', title: '首页', order: 10, pages: [{ id: 'home', title: '首页', path: '/other' }] },
    },
  ])
  assert.ok(projectOptions(nav).length > 0, '多项目确实生成切换器')
  const projected = navForProject(nav, 'demo')
  assert.deepEqual(validateNav(projected), [])
  assert.equal(projected[0]!.nodes[0]!.children[0]!.title, '新增', '投影后仍是模块 › 页面 › 叶子')
  assert.deepEqual(validateVisibleNav(nav), [], '按真正渲染的树校验，项目切换器不算一级')
})

test('两个分区齐全：业务在前、管理沉底，标题各归其位', () => {
  const nav = buildAppNav([
    placement('settings', 'manage', 10),
    placement('home', 'business', 10),
  ])
  assert.deepEqual(nav.map((section) => section.id), ['business', 'manage'])
  assert.deepEqual(nav.map((section) => section.title), ['业务', '后台管理'])
})

test('分区只有 business / manage 两个，其它分区名判非法', () => {
  assert.deepEqual(validatePlacements([
    placement('home', 'business', 10),
    placement('settings', 'manage', 20),
  ]), [])
  assert.ok(validatePlacements([placement('home', 'system' as unknown as NavSectionId, 10)])
    .some((error) => error.includes('的导航分区非法：system')))
})

// ===== v2 标准：三条判定 + 优先级（形态 / 行为 / 属性） =====

test('形态判定：显式声明优先，否则有子项即分组、无子项即叶子', () => {
  const leaf = { id: 'a', title: 'A', children: [] }
  const group = { id: 'g', title: 'G', children: [leaf] }
  assert.equal(kindOf(leaf), 'leaf')
  assert.equal(kindOf(group), 'group')
  assert.equal(kindOf({ ...group, kind: 'drill' }), 'drill')
})

test('行为判定：显式优先，否则按 path / href / tool / action 回落', () => {
  assert.equal(behaviorOf({ id: 'a', title: 'A', path: '/a', children: [] }), 'page')
  assert.equal(behaviorOf({ id: 'a', title: 'A', href: 'https://x', children: [] }), 'external')
  assert.equal(behaviorOf({ id: 'a', title: 'A', tool: 'panel', children: [] }), 'tool')
  assert.equal(behaviorOf({ id: 'a', title: 'A', action: 'export', children: [] }), 'action')
  assert.equal(behaviorOf({ id: 'a', title: 'A', tool: 'panel', behavior: 'action', children: [] }), 'action')
})

test('判定 A：可达子项 ≥2 才可折叠；禁用 / 未开放不算可达', () => {
  const page = (id: string) => ({ id, title: id, path: `/${id}`, children: [] })
  assert.equal(reachableChildren({ id: 'g', title: 'G', children: [page('a'), page('b')] }), 2)
  assert.equal(canCollapse({ id: 'g', title: 'G', children: [page('a'), page('b')] }), true)
  // 只有一个可达项 → 拍平，不折叠
  assert.equal(canCollapse({ id: 'g', title: 'G', children: [page('a')] }), false)
  // 三个子项里两个被禁用/未开放 → 只剩一个可达 → 不折叠
  const mixed = {
    id: 'g', title: 'G', children: [
      page('a'),
      { id: 'off', title: 'off', path: '/off', status: 'planned' as const, children: [] },
      { id: 'dis', title: 'dis', path: '/dis', attrs: { state: 'disabled' as const }, children: [] },
    ],
  }
  assert.equal(reachableChildren(mixed), 1)
  assert.equal(canCollapse(mixed), false)
})

test('开合状态机：手动 > 激活 > 结构默认 > 收起（用户点击永远生效）', () => {
  const g = { id: 'g', title: 'G', children: [{ id: 'p', title: 'P', path: '/p', children: [] }] }
  // 铁律：即使用户手动收起了当前激活链上的分组，也必须保持收起——点击不能被吞掉
  assert.equal(resolvedOpen(g, new Set(['g']), { g: false }), false, '激活链上的分组，用户点收起必须生效')
  // 手动开合同样压过非激活的默认收起
  assert.equal(resolvedOpen(g, new Set(), { g: true }), true, '用户点展开必须生效')
  // 无手动意见：激活链默认展开
  assert.equal(resolvedOpen(g, new Set(['g']), {}), true, '激活链默认展开')
  assert.equal(resolvedOpen(g, new Set(), {}), false, '非激活默认收起')
  // 无手动、无激活：结构默认值
  assert.equal(resolvedOpen({ ...g, navDefaultOpen: true }, new Set(), {}), true)
  // 结构默认压不过激活链的收起手动态
  assert.equal(resolvedOpen({ ...g, navDefaultOpen: true }, new Set(), { g: false }), false)
})

test('属性归一：缺省 state=normal、source=declared，显式值覆盖', () => {
  assert.deepEqual(attrsOf({ id: 'a', title: 'A', children: [] }), { state: 'normal', source: 'declared' })
  assert.deepEqual(
    attrsOf({ id: 'a', title: 'A', children: [], attrs: { badge: 12, state: 'disabled', source: 'runtime' } }),
    { badge: 12, state: 'disabled', source: 'runtime' },
  )
})

test('旧声明零迁移：v2 字段全缺省时，旧行为判定与折叠判定不回归', () => {
  const old = sections[0]!.nodes[0]! // 老格式分组，没有任何 v2 字段
  assert.equal(kindOf(old), 'group')
  assert.equal(canCollapse(old), true) // 两个可达叶子
  assert.equal(behaviorOf(old.children[0]!), 'page')
})

// ===== 项目切换器：提取项目列表 + 投影单项目树 =====

const multiProjectNav: NavSection[] = [
  {
    id: 'business', title: '业务', layer: '业务分区',
    nodes: [
      { id: 'cockpit', title: '驾驶舱', icon: 'folder', children: [
        { id: 'cockpit:overview', title: '总览', path: '/', children: [] },
      ] },
      { id: 'sample-app', title: '样例应用', children: [
        { id: 'sample-app:home', title: '样例首页', path: '/sample/home', children: [] },
      ] },
    ],
  },
]

test('项目提取：多项目返回选项，单项目返回空（切换器不渲染）', () => {
  assert.deepEqual(projectOptions(multiProjectNav), [
    { id: 'cockpit', title: '驾驶舱', icon: 'folder' },
    { id: 'sample-app', title: '样例应用', icon: undefined },
  ])
  assert.deepEqual(projectOptions(sections), [], '老的单项目树不产生项目选项')
})

test('项目投影：多项目树按项目抽出单项目树，分区结构不变', () => {
  const cockpit = navForProject(multiProjectNav, 'cockpit')
  assert.equal(cockpit.length, 1)
  assert.deepEqual(cockpit[0]!.nodes.map((n) => n.id), ['cockpit:overview'], '项目分组被拍平，模块直接落进分区')
  const client = navForProject(multiProjectNav, 'sample-app')
  assert.deepEqual(client[0]!.nodes.map((n) => n.id), ['sample-app:home'])
  assert.equal(validateNav(cockpit).length, 0, '投影后仍是合法导航树')
})

test('项目投影：单项目 / 未知项目不破坏导航', () => {
  assert.deepEqual(navForProject(sections, undefined), sections, '无 projectId 原样返回')
  assert.deepEqual(navForProject(sections, 'ghost'), sections, '单项目树不投影')
  assert.deepEqual(navForProject(multiProjectNav, 'ghost')[0]!.nodes, [], '多项目里未知项目给空树')
})

test('路径归属：路径反推所属项目，用于标签归属与反向切换', () => {
  assert.equal(projectOfPath(multiProjectNav, '/'), 'cockpit', '首页落点归 cockpit')
  assert.equal(projectOfPath(multiProjectNav, '/sample/home'), 'sample-app')
  assert.equal(projectOfPath(multiProjectNav, '/sample/home/detail'), 'sample-app', '前缀匹配')
  assert.equal(projectOfPath(multiProjectNav, '/unknown'), undefined, '匹配不到不归属')
  assert.equal(projectOfPath(sections, '/tasks'), undefined, '单项目不强制归属')
})


// ===== 页面排序与标签模式（切换型 / 独立型） =====
test('页面 order 决定模块内顺序；缺省 order 按 id 排在后面', () => {
  const nav = buildAppNav([{
    project: demoProject, section: 'business',
    module: {
      id: 'assets', title: '设计资产', order: 10,
      pages: [
        { id: 'zeta', title: '末页', path: '/assets/zeta' },
        { id: 'group', title: '分组', path: '/assets/group', order: 10 },
        { id: 'overview', title: '总览', path: '/assets', order: 0 },
      ],
    },
  }])
  assert.deepEqual(nav[0]!.nodes[0]!.children.map((node) => node.title), ['总览', '分组', '末页'])
})

test('标签解析：带 children 的页面默认切换型，标题跟随子项；普通页面独立型按实际路径开标签', () => {
  const modules: ModuleManifest[] = [{
    id: 'assets', title: '设计资产', order: 10,
    pages: [
      { id: 'overview', title: '组件中心', path: '/assets', order: 0 },
      {
        id: 'content', title: '数据与内容', path: '/assets/content', order: 10, match: 'prefix',
        children: [{ id: 'table', title: '表格', path: '/assets/content/table', children: [] }],
      },
      { id: 'config', title: '项目配置', path: '/projects', match: 'prefix' },
    ],
  }]
  const child = resolveModuleTab(modules, '/assets/content/table')
  assert.equal(child?.id, '/assets/content')
  assert.equal(child?.title, '表格')
  assert.equal(child?.path, '/assets/content/table')
  assert.equal(child?.mode, 'switch')
  const group = resolveModuleTab(modules, '/assets/content')
  assert.equal(group?.id, '/assets/content')
  assert.equal(group?.title, '数据与内容')
  assert.equal(group?.mode, 'switch')
  const overview = resolveModuleTab(modules, '/assets')
  assert.equal(overview?.id, '/assets')
  assert.equal(overview?.title, '组件中心')
  assert.equal(overview?.mode, 'document')
  const a = resolveModuleTab(modules, '/projects/a/config')
  const b = resolveModuleTab(modules, '/projects/b/config')
  assert.equal(a?.id, '/projects/a/config')
  assert.equal(b?.id, '/projects/b/config')
  assert.notEqual(a?.id, b?.id, '不同对象各自独立标签')
  assert.equal(a?.mode, 'document')
})

test('标签解析：显式 tab.id/title/mode 优先，可让多个页面共用一个切换型标签', () => {
  const modules: ModuleManifest[] = [{
    id: 'settings', title: '设置', order: 10,
    pages: [
      { id: 'general', title: '通用', path: '/settings/general', tab: { id: 'settings', title: '设置', mode: 'switch' } },
      { id: 'security', title: '安全', path: '/settings/security', tab: { id: 'settings', title: '设置', mode: 'switch' } },
    ],
  }]
  const general = resolveModuleTab(modules, '/settings/general')
  const security = resolveModuleTab(modules, '/settings/security')
  assert.equal(general?.id, 'settings')
  assert.equal(security?.id, 'settings')
  assert.equal(general?.title, '设置')
  assert.equal(security?.title, '设置')
  assert.equal(security?.path, '/settings/security')
})

test('分组落地页：分组页路径高亮分组本身并自动展开；exact 页面不抢子路由高亮', () => {
  const nav = buildAppNav([{
    project: demoProject, section: 'business',
    module: {
      id: 'assets', title: '设计资产', order: 10,
      pages: [
        { id: 'overview', title: '组件中心', path: '/assets', order: 0, match: 'exact' },
        {
          id: 'content', title: '数据与内容', path: '/assets/content', order: 10, match: 'prefix',
          children: [{ id: 'table', title: '表格', path: '/assets/content/table', children: [] }],
        },
      ],
    },
  }])
  assert.equal(activeNavPath(nav, '/assets')?.at(-1)?.title, '组件中心')
  const groupChain = activeNavPath(nav, '/assets/content')
  assert.equal(groupChain?.at(-1)?.id, 'assets:content', '分组页应激活分组自身')
  assert.equal(groupChain?.at(-1)?.path, undefined, '分组仍不路由，点击行为不变')
  assert.equal(activeNavPath(nav, '/assets/content/table')?.at(-1)?.id, 'table')
  assert.equal(activeNavPath(nav, '/assets/content/missing')?.at(-1)?.id, 'assets:content', '分组子路径兜底高亮分组')
})

test('叶子独立标签：子项显式 tab.mode=document 时按实际路径单独开标签，其余子项仍继承切换型', () => {
  const modules: ModuleManifest[] = [{
    id: 'assets', title: '设计资产', order: 10,
    pages: [{
      id: 'content', title: '数据与内容', path: '/assets/content', match: 'prefix',
      tab: { id: 'assets-content', title: '资产内容' },
      children: [
        { id: 'table', title: '表格', path: '/assets/content/table', children: [] },
        {
          id: 'playground', title: '演练场', path: '/assets/content/playground', children: [],
          tab: { mode: 'document', title: '表格演练场', icon: 'flask' },
        },
      ],
    }],
  }]
  const table = resolveModuleTab(modules, '/assets/content/table')
  assert.equal(table?.mode, 'switch')
  assert.equal(table?.id, 'assets-content')
  assert.equal(table?.title, '资产内容')
  assert.equal(table?.path, '/assets/content/table')
  const playground = resolveModuleTab(modules, '/assets/content/playground')
  assert.equal(playground?.mode, 'document')
  assert.equal(playground?.id, '/assets/content/playground', '独立子项不继承父页面切换型 id')
  assert.equal(playground?.title, '表格演练场')
  assert.equal(playground?.icon, 'flask')
})

test('标签校验：分组不能声明 tab，只有带 path 的叶子能声明独立标签', () => {
  const bad: NavSection[] = [{
    id: 'biz',
    nodes: [
      {
        id: 'group', title: '组', tab: { mode: 'document' },
        children: [{ id: 'leaf', title: '叶', path: '/leaf', children: [] }],
      },
      { id: 'tool', title: '工具', tool: 'panel', tab: { mode: 'document' }, children: [] },
    ],
  }]
  const errors = validateNav(bad)
  assert.equal(errors.length, 2)
  assert.ok(errors.some((e) => e.includes('group')))
  assert.ok(errors.some((e) => e.includes('tool')))
})

test('阻断态：status planned 与 attrs.state disabled/planned 归一，均不可进入', () => {
  assert.equal(blockedOf({ id: 'a', title: 'A', path: '/a', children: [] }), null)
  assert.equal(blockedOf({ id: 'a', title: 'A', path: '/a', status: 'planned', children: [] }), 'planned')
  assert.equal(blockedOf({ id: 'a', title: 'A', path: '/a', attrs: { state: 'planned' }, children: [] }), 'planned')
  assert.equal(blockedOf({ id: 'a', title: 'A', path: '/a', attrs: { state: 'disabled' }, children: [] }), 'disabled')
})

test('canonical 规范路径：多入口按 canonical 判定激活与项目归属', () => {
  const node = { id: 'alias', title: '别名入口', path: '/legacy', canonical: '/work/items', children: [] }
  assert.equal(activationPath(node), '/work/items')
  assert.equal(isNodeActive(node, '/work/items'), true)
  assert.equal(isNodeActive(node, '/work/items/42'), true)
  assert.equal(isNodeActive(node, '/legacy'), false)
  const tree: NavSection[] = [{ id: 'biz', nodes: [node] }]
  assert.equal(activeNavPath(tree, '/work/items/42')?.at(-1)?.id, 'alias')
})
