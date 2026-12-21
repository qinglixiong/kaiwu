/**
 * 目录即导航的门禁回归：发现器必须只接受完整、身份自洽的模块/页面目录。
 * 六种典型坏结构（手写 pages / id 不符 / 无页面 / 缺声明 / 缺组件 / 页面复读 id）都要生成期失败。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { discoverModules } from './module-discovery.mjs'

const MODULE = 'projects/app/modules/business/help/module.ts'
const PAGE = 'projects/app/modules/business/help/pages/new/page.ts'
const VIEW = 'projects/app/modules/business/help/pages/new/view.tsx'

const BASE: Record<string, string> = {
  'projects/app/project.ts': "export const project = { id: 'app', title: '应用', defaultRoute: '/help' }\n",
  [MODULE]: "export const module = { id: 'help', title: '帮助文档', order: 20 }\n",
  [PAGE]: "export const page = { title: '新增', path: '/help' }\n",
  [VIEW]: 'export default function View() { return null }\n',
}

/** 在独立临时目录建一套结构；patch 为 null 表示该路径不落盘。 */
function fixture(t: { after: (fn: () => void) => void }, patch: Record<string, string | null> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-mod-discovery-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  for (const [rel, text] of Object.entries({ ...BASE, ...patch })) {
    if (text === null) continue
    const file = path.join(dir, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  return dir
}

test('完整目录被装配成 manifest：页面 id 来自目录名，不来自声明', async (t) => {
  const placements = await discoverModules(fixture(t))
  assert.equal(placements.length, 1)
  const placement = placements[0]!
  assert.equal(placement.project.id, 'app')
  assert.equal(placement.section, 'business')
  assert.equal(placement.module.id, 'help')
  assert.deepEqual(placement.module.pages.map((page) => page.id), ['new'])
  assert.deepEqual(placement.files.pages.map((file) => file.id), ['new'])
  assert.deepEqual(placement.files.pages[0]?.view, VIEW)
})

const badCases: { name: string; patch: Record<string, string | null>; error: RegExp }[] = [
  {
    name: 'module.ts 手写 pages',
    patch: { [MODULE]: "export const module = { id: 'help', title: '帮助', order: 20, pages: [] }\n" },
    error: /不得手写 pages/,
  },
  {
    name: 'module.ts 的 id 与目录名不符',
    patch: { [MODULE]: "export const module = { id: 'wrong', title: '帮助', order: 20 }\n" },
    error: /必须等于目录名/,
  },
  {
    name: '模块没有页面目录',
    patch: { [PAGE]: null, [VIEW]: null },
    error: /没有页面目录/,
  },
  {
    name: '页面目录缺 page.ts',
    patch: { [PAGE]: null },
    error: /缺 page\.ts/,
  },
  {
    name: '页面目录缺 view.tsx',
    patch: { [VIEW]: null },
    error: /缺 view\.tsx/,
  },
  {
    name: 'page.ts 复读 id',
    patch: { [PAGE]: "export const page = { id: 'new', title: '新增', path: '/help' }\n" },
    error: /不得写 id/,
  },
]

for (const item of badCases) {
  test(`拒绝坏结构：${item.name}`, async (t) => {
    const dir = fixture(t, item.patch)
    await assert.rejects(() => discoverModules(dir), item.error)
  })
}
