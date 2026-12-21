/**
 * 帮助原子领域测试：全局一份、两级树、按 order、可单独寻址更新。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import path from 'node:path'
import {
  buildAtomTree,
  createHelpAtom,
  defaultHelpAtoms,
  ensureHelpScopes,
  helpAtomContentEqual,
  mergeHelpAtoms,
  nextOrder,
  resolveHelpScope,
  updateHelpAtom,
} from '../shared/domain/helpatom.ts'
import { HELP_GATE_LABELS, HELP_TOPIC_CHECKS, helpCheckIssuesFor, helpGateRepairsFor, type HelpCheckRun } from '../shared/domain/help-checks.ts'
import { HELP_SCOPES, HELP_SCOPE_IDS, helpTopicPath, isHelpScope } from '../shared/domain/help-scopes.ts'
import type { HelpAtom } from '../shared/domain/types.ts'
import { module as helpModule } from '../modules/business/help/module.ts'
import { page as architecturePage } from '../modules/business/help/pages/architecture/page.ts'
import { page as developmentPage } from '../modules/business/help/pages/development/page.ts'
import { page as operationsPage } from '../modules/business/help/pages/operations/page.ts'
import { page as legacyPage } from '../modules/business/help/pages/legacy/page.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'

const helpDir = path.resolve(import.meta.dirname, '../modules/business/help')
const ids: IdGenerator = { newId: () => `a${Math.random().toString(36).slice(2, 9)}` }
const clock: Clock = { now: () => 1797000000000 }

test('原子可建、可改，标题与内容不能为空', () => {
  const a = createHelpAtom({ ids, clock }, { parentId: null, order: 1, title: '  新增  ', content: ' 正文 ' })
  assert.equal(a.title, '新增')
  assert.equal(a.content, '正文')
  assert.equal(a.audience, 'both')
  assert.equal(a.parentId, null)
  assert.throws(() => createHelpAtom({ ids, clock }, { order: 1, title: '', content: 'x' }), /标题/)
  assert.throws(() => createHelpAtom({ ids, clock }, { order: 1, title: 'x', content: '' }), /内容/)
  const moved = updateHelpAtom(a, { order: 3, audience: 'ai' }, clock)
  assert.equal(moved.order, 3)
  assert.equal(moved.audience, 'ai')
  assert.throws(() => updateHelpAtom(a, { parentId: a.id }, clock), /不能是自己/)
})

test('两级树：主题在前、叶子按 order，孤儿提升为主题', () => {
  const topic = { ...createHelpAtom({ ids, clock }, { parentId: null, order: 2, title: '新增', content: 'x' }), id: 'topic-x' }
  const b = createHelpAtom({ ids, clock }, { parentId: 'topic-x', order: 2, title: '条目B', content: 'x' })
  const a = createHelpAtom({ ids, clock }, { parentId: 'topic-x', order: 1, title: '条目A', content: 'x' })
  const orphan = createHelpAtom({ ids, clock }, { parentId: 'missing', order: 1, title: '孤儿', content: 'x' })
  const tree = buildAtomTree([topic, b, a, orphan])
  assert.equal(tree.length, 2) // 孤儿父级不存在 → 提升为主题
  assert.deepEqual(tree.map((n) => n.title), ['孤儿', '新增']) // 均按 order 排
  const root = tree.find((n) => n.title === '新增')!
  assert.deepEqual(root.children.map((c) => c.title), ['条目A', '条目B'])
})

test('默认种子：十四个架构方面主题 + 条目，全部全局、无项目维度', () => {
  const seeded = defaultHelpAtoms(clock)
  const tree = buildAtomTree(seeded)
  assert.equal(tree.length, 14)
  assert.deepEqual(tree.map((n) => n.title), ['总览与落点', '新增项目', '新增模块', '新增页面', '导航与标签模型', '新增页面模板', '新增组件', '新增地基资产', '新增服务适配器', '统一验收与排错', '新增接口与权限', '新增数据表与实体', '新增部署目标与运行形态', '性能分面：页面打开与数据加载'])
  const start = tree.find((n) => n.title === '总览与落点')!
  assert.deepEqual(start.children.map((c) => c.title), ['新增关系总览：加一个东西落在哪', '三条总纪律'])
  assert.deepEqual(start.children.map((c) => c.order), [1, 2])
  const byScope = (scope: string) => seeded.filter((a) => a.parentId === null && a.scope === scope)
  assert.deepEqual(HELP_SCOPE_IDS, ['architecture', 'development', 'operations'])
  assert.deepEqual(HELP_SCOPES.map((item) => item.title), ['地基架构手册', '项目开发手册', '操作指南与排障'])
  assert.deepEqual(byScope('architecture').map((a) => a.id), ['topic-overview', 'topic-asset', 'topic-adapter', 'topic-api', 'topic-data', 'topic-deploy', 'topic-perf'])
  assert.deepEqual(byScope('development').map((a) => a.id), ['topic-project', 'topic-module', 'topic-page', 'topic-nav', 'topic-template', 'topic-component'])
  assert.deepEqual(byScope('operations').map((a) => a.id), ['topic-check'])
  assert.equal(byScope('architecture').length + byScope('development').length + byScope('operations').length, 14, '每个主题必须且只能属于一个作用域')
  const topicScope = new Map(seeded.filter((a) => a.parentId === null).map((a) => [a.id, a.scope]))
  for (const a of seeded) {
    assert.ok(isHelpScope(a.scope), `原子作用域非法：${a.id}`)
    if (a.parentId) assert.equal(a.scope, topicScope.get(a.parentId), `叶子应继承主题作用域：${a.id}`)
    assert.ok(a.content.length > 10, '每条原子都要有实质正文')
  }
})

test('旧数据缺 scope 时补齐：主题按历史映射、叶子继承所属主题', () => {
  const legacy = defaultHelpAtoms(clock).map(({ scope: _scope, ...rest }) => rest as unknown as HelpAtom)
  const normalized = ensureHelpScopes(legacy)
  assert.equal(normalized.length, legacy.length)
  assert.equal(normalized.find((a) => a.id === 'topic-project')?.scope, 'development')
  assert.equal(normalized.find((a) => a.id === 'atom-project-steps')?.scope, 'development')
  assert.equal(normalized.find((a) => a.id === 'topic-check')?.scope, 'operations')
  assert.equal(normalized.find((a) => a.id === 'atom-check-commands')?.scope, 'operations')
  assert.equal(normalized.find((a) => a.id === 'topic-perf')?.scope, 'architecture')
  assert.equal(resolveHelpScope({ parentId: 'topic-check', scope: 'architecture' }, normalized), 'operations', '叶子作用域跟随父主题')
  assert.equal(resolveHelpScope({ scope: 'development' }, normalized), 'development', '主题允许显式指定作用域')
})

test('历史 URL 到新作用域路径的映射稳定，标签提前归到对应手册', () => {
  assert.equal(helpTopicPath('architecture', 'topic-perf'), '/help/architecture/topic-perf')
  assert.equal(helpTopicPath('development', 'topic-project'), '/help/development/topic-project')
  assert.equal(helpTopicPath('operations', 'topic-check'), '/help/operations/topic-check')
  assert.deepEqual(helpModule.resolveTab?.('/help/topic-project'), { id: '/help/development', title: '项目开发手册', path: '/help/development', mode: 'switch' })
  assert.deepEqual(helpModule.resolveTab?.('/help'), { id: '/help/architecture', title: '地基架构手册', path: '/help/architecture', mode: 'switch' })
  assert.equal(helpModule.resolveTab?.('/help/operations/topic-check'), null, '新路径由页面默认标签解析')
})

test('nextOrder 在同父级末尾追加', () => {
  const seeded = defaultHelpAtoms(clock)
  assert.equal(nextOrder(seeded, 'topic-overview'), 3)
  assert.equal(nextOrder(seeded, null), 15)
})

test('帮助文档目录骨架与数据库种子对齐：三本作用域手册 + 隐藏旧入口', () => {
  // 页面身份来自目录：page.ts + view.tsx 缺一不可，id 不写在声明里
  for (const dir of ['architecture', 'development', 'operations', 'legacy']) {
    assert.ok(existsSync(path.join(helpDir, `pages/${dir}/page.ts`)), `缺少页面声明：${dir}`)
    assert.ok(existsSync(path.join(helpDir, `pages/${dir}/view.tsx`)), `缺少页面视图：${dir}`)
  }
  assert.ok(!existsSync(path.join(helpDir, 'pages/new')), '旧页目录 new 应已移除，避免双轨')
  assert.ok(!('pages' in helpModule), 'module.ts 不得手写 pages，页面由目录装配')
  const seeded = defaultHelpAtoms(clock)
  assert.equal(helpModule.title, '帮助文档', '模块是分组，不因单页被拍平')
  assert.equal(helpModule.navDefaultOpen, true)

  const pages = [
    { scope: 'architecture', page: architecturePage, title: '地基架构手册', path: '/help/architecture' },
    { scope: 'development', page: developmentPage, title: '项目开发手册', path: '/help/development' },
    { scope: 'operations', page: operationsPage, title: '操作指南与排障', path: '/help/operations' },
  ] as const
  for (const item of pages) {
    assert.ok(!('id' in item.page), 'page.ts 不得复读 id，id = 目录名')
    assert.equal(item.page.title, item.title)
    assert.equal(item.page.path, item.path)
    assert.equal(item.page.match, 'prefix')
    const expected = seeded
      .filter((atom) => atom.parentId === null && atom.scope === item.scope)
      .sort((a, b) => a.order - b.order)
    const leaves = item.page.children ?? []
    assert.deepEqual(leaves.map((node) => node.path), expected.map((atom) => `/help/${item.scope}/${atom.id}`))
    assert.deepEqual(leaves.map((node) => node.id), expected.map((atom) => atom.id))
    assert.deepEqual(leaves.map((node) => node.title), expected.map((atom) => `${String(atom.order).padStart(2, '0')} ${atom.title}`))
    for (const leaf of leaves) assert.equal(leaf.children.length, 0, '叶子不再套分组（三级上限）')
  }

  assert.ok(!('id' in legacyPage), '兼容页同样不得复读 id')
  assert.equal(legacyPage.path, '/help')
  assert.equal(legacyPage.match, 'prefix')
  assert.equal(legacyPage.hidden, true, '兼容页不进侧栏')
  assert.equal((legacyPage.children ?? []).length, 0)
})

test('检查映射覆盖全部默认方面，门禁名与命令都有效', () => {
  const seeded = defaultHelpAtoms(clock)
  const topics = seeded.filter((atom) => atom.parentId === null)
  const knownGates = new Set(['contract', 'architecture', 'design', 'modules', 'generated', 'boundaries', 'multiend', 'release'])
  for (const topic of topics) {
    const check = HELP_TOPIC_CHECKS[topic.id]
    assert.ok(check, `方面缺少检查映射：${topic.id}`)
    assert.ok(check.gates.length > 0, `${topic.id} 至少要有一个门禁`)
    for (const gate of check.gates) {
      assert.ok(knownGates.has(gate), `${topic.id} 引用了未知门禁：${gate}`)
      assert.ok(HELP_GATE_LABELS[gate], `门禁缺少中文标签：${gate}`)
    }
    assert.ok(check.commands.length > 0, `${topic.id} 至少要有一条检查命令`)
    assert.ok(HELP_TOPIC_CHECKS[topic.id], `未知方面不应出现在映射中：${topic.id}`)
  }
  assert.equal(Object.keys(HELP_TOPIC_CHECKS).length, topics.length)
})
test('数据库只存增量：覆盖替换默认、自建并入、墓碑隐藏、冗余副本忽略', () => {
  const base = defaultHelpAtoms(clock)
  const seedLeaf = base.find((atom) => atom.id === 'atom-project-steps')!
  const override: HelpAtom = { ...seedLeaf, title: '改过的标题', updatedAt: clock.now() + 100 }
  const redundant: HelpAtom = { ...seedLeaf, updatedAt: clock.now() + 200 }
  const custom: HelpAtom = {
    ...seedLeaf,
    id: 'atom-custom',
    parentId: 'topic-overview',
    title: '管理员自建',
    content: '自建正文',
    updatedAt: clock.now(),
  }
  const tombstone: HelpAtom = { ...base.find((atom) => atom.id === 'atom-rules')!, deleted: true, updatedAt: clock.now() }

  assert.equal(mergeHelpAtoms(base, []).length, base.length, '空库直接用默认种子')
  const merged = mergeHelpAtoms(base, [override, redundant, custom, tombstone])
  assert.equal(merged.find((atom) => atom.id === 'atom-project-steps')?.title, '改过的标题')
  assert.equal(merged.find((atom) => atom.id === 'atom-rules'), undefined, '墓碑隐藏默认条目')
  assert.equal(merged.find((atom) => atom.id === 'atom-custom')?.title, '管理员自建')
  assert.equal(merged.length, base.length, '覆盖与冗余不增加条目数，墓碑少一条，自建多一条')
  assert.equal(helpAtomContentEqual(seedLeaf, redundant), true, '比较忽略 updatedAt')
  assert.equal(helpAtomContentEqual(seedLeaf, override), false)
  assert.deepEqual(mergeHelpAtoms(base, [redundant]), base, '与种子相同的整份副本直接忽略')
})

test('方面页只取本方面关联门禁的问题明细', () => {
  const run: HelpCheckRun = {
    id: 'latest',
    at: 1,
    ok: false,
    gates: { contract: 'fail', modules: 'pass' },
    issues: [
      { check: 'contract', file: 'projects/cockpit/a.ts', line: 12, message: '未登记地基名字' },
      { check: 'design', message: '裸 px' },
      { check: 'contract', message: '第二条契约问题', fix: '改路径' },
    ],
    source: 'verify.mjs',
  }
  const issues = helpCheckIssuesFor(run, HELP_TOPIC_CHECKS['topic-api'].gates)
  assert.deepEqual(issues.map((issue) => issue.message), ['未登记地基名字', '第二条契约问题'])
  assert.equal(helpCheckIssuesFor(null, ['contract']).length, 0)

  const repairs = helpGateRepairsFor(run, HELP_TOPIC_CHECKS['topic-api'].gates)
  assert.deepEqual(repairs.map((item) => item.gate), ['contract'])
  assert.ok(repairs[0].steps.length >= 2)
  assert.equal(helpGateRepairsFor(run, HELP_TOPIC_CHECKS['topic-module'].gates).length, 0)
  assert.equal(helpGateRepairsFor({ ...run, ok: true, gates: { contract: 'pass' }, issues: [] }, ['contract']).length, 0)
  assert.equal(helpGateRepairsFor(null, ['contract']).length, 0)
})
