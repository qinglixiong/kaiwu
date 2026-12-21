/**
 * 驾驶舱帮助域：帮助文档 + 帮助原子树（代码种子 + 库内增量）与低频读缓存。
 * 端口注入决定真表或内存；写操作立即失效缓存，跨实例最多滞后 30 秒。
 */

import type { DataSource } from '@kernel/ports/data-source.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { HelpAtom, HelpDoc } from '../../domain/types.ts'
import {
  createHelpDoc,
  DEFAULT_HELP_CONTENT,
  DEFAULT_HELP_TITLE,
  pickHelpDoc,
  updateHelpDoc,
  type NewHelpDocInput,
} from '../../domain/helpdoc.ts'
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
  type HelpAtomNode,
  type NewHelpAtomInput,
} from '../../domain/helpatom.ts'
import { HELP_SCOPES, type HelpScopeInfo } from '../../domain/help-scopes.ts'
import type { HelpCheckRun } from '../../domain/help-checks.ts'
import type { DashboardService } from '../service.ts'

export interface HelpServiceDeps {
  helpdocs: DataSource<HelpDoc>
  helpAtoms?: DataSource<HelpAtom>
  helpChecks?: DataSource<HelpCheckRun>
  ids: IdGenerator
  clock: Clock
}

export type HelpService = Pick<DashboardService,
  | 'upsertHelpDoc' | 'getHelpDoc'
  | 'listHelpAtoms' | 'upsertHelpAtom' | 'moveHelpAtom' | 'removeHelpAtom' | 'getHelpTree'>

export function createHelpService(deps: HelpServiceDeps): HelpService {
  const { helpdocs, ids, clock } = deps
  const helpAtoms = deps.helpAtoms
  const helpChecks = deps.helpChecks

  // 服务端进程内缓存：帮助原子是全局低频内容；写操作立即失效，跨实例最多滞后 30 秒。
  const HELP_ATOMS_CACHE_TTL = 30_000
  let helpAtomsMemo: { at: number; rows: HelpAtom[] } | null = null
  let helpCheckMemo: { at: number; run: HelpCheckRun | null } | null = null
  let helpDocsMemo: { at: number; byScope: Map<string, HelpDoc> } | null = null
  const clearHelpAtomsMemo = () => { helpAtomsMemo = null }
  const clearHelpDocsMemo = () => { helpDocsMemo = null }


  async function listHelpAtoms(): Promise<HelpAtom[]> {
    const base = defaultHelpAtoms(clock)
    const src = helpAtoms
    if (!src) return base
    const at = clock.now()
    if (helpAtomsMemo && at >= helpAtomsMemo.at && at - helpAtomsMemo.at < HELP_ATOMS_CACHE_TTL) {
      return helpAtomsMemo.rows
    }
    // 代码种子是默认内容；库里只放增量（覆盖 / 自建 / 删除墓碑），读出时合并。
    const stored = (await src.list()).rows
    const merged = ensureHelpScopes(mergeHelpAtoms(base, stored))
    helpAtomsMemo = { at, rows: merged }
    return merged
  }

  return {
    // ---------- 帮助文档（公开可读内容） ----------
    async upsertHelpDoc(input) {
      const all = (await helpdocs.list()).rows
      const prev = input.id
        ? await helpdocs.get(input.id)
        : pickHelpDoc(all, input.scope || 'global')
      const next = prev
        ? updateHelpDoc(prev, input, clock)
        : createHelpDoc({ ids, clock }, input)
      await helpdocs.save(next)
      clearHelpDocsMemo()
      return next
    },
    async getHelpDoc(scope = 'global') {
      const at = clock.now()
      if (helpDocsMemo && at >= helpDocsMemo.at && at - helpDocsMemo.at < HELP_ATOMS_CACHE_TTL) {
        const hit = helpDocsMemo.byScope.get(scope)
        if (hit) return hit
      }
      const stored = pickHelpDoc((await helpdocs.list()).rows, scope)
      if (stored) {
        if (!helpDocsMemo) helpDocsMemo = { at, byScope: new Map() }
        helpDocsMemo.byScope.set(scope, stored)
        return stored
      }
      // 首次读取即把默认正文落库：之后帮助正文以数据为准，不再每次从代码兜底。
      const seeded = createHelpDoc({ ids, clock }, {
        scope: 'global', title: DEFAULT_HELP_TITLE, content: DEFAULT_HELP_CONTENT,
      })
      await helpdocs.save(seeded)
      if (!helpDocsMemo) helpDocsMemo = { at, byScope: new Map() }
      helpDocsMemo.byScope.set(scope, seeded)
      return seeded
    },

    // ---------- 帮助原子树（全局一份：人经界面读写，AI 经公开 API 读） ----------
    listHelpAtoms,
    async upsertHelpAtom(input) {
      const src = helpAtoms
      if (!src) throw new Error('帮助原子存储未装配')
      const base = defaultHelpAtoms(clock)
      const baseById = new Map(base.map((atom) => [atom.id, atom]))
      const stored = input.id ? await src.get(input.id) : null
      const prev = stored && !stored.deleted ? stored : (input.id ? baseById.get(input.id) ?? null : null)
      const storedRows = (await src.list()).rows
      const current = ensureHelpScopes(mergeHelpAtoms(base, storedRows))
      let next: HelpAtom
      if (prev) {
        const patch = { ...input }
        const targetParent = input.parentId === undefined ? prev.parentId : input.parentId
        if (targetParent) {
          patch.scope = resolveHelpScope({ parentId: targetParent, scope: input.scope }, current)
        }
        next = updateHelpAtom(prev, patch, clock)
      } else {
        const scope = resolveHelpScope({ parentId: input.parentId, scope: input.scope }, current)
        const order = input.order ?? nextOrder(current, input.parentId ?? null)
        next = createHelpAtom({ ids, clock }, { ...input, scope, order })
      }
      const baseAtom = baseById.get(next.id)
      if (baseAtom && helpAtomContentEqual(baseAtom, next)) {
        // 改回与默认完全一致：删掉覆盖行，默认内容继续来自代码种子。
        await src.remove(next.id)
      } else {
        await src.save(next)
      }
      clearHelpAtomsMemo()
      return next
    },
    async moveHelpAtom(id, patch) {
      const src = helpAtoms
      if (!src) throw new Error('帮助原子存储未装配')
      const base = defaultHelpAtoms(clock)
      const baseById = new Map(base.map((atom) => [atom.id, atom]))
      const stored = await src.get(id)
      const prev = stored && !stored.deleted ? stored : baseById.get(id) ?? null
      if (!prev) throw new Error(`帮助原子不存在：${id}`)
      const storedRows = (await src.list()).rows
      const current = ensureHelpScopes(mergeHelpAtoms(base, storedRows))
      const targetParent = patch.parentId === undefined ? prev.parentId : patch.parentId
      const scope = targetParent
        ? resolveHelpScope({ parentId: targetParent }, current)
        : (prev.scope ?? resolveHelpScope({}, current))
      const next = updateHelpAtom(prev, { ...patch, scope }, clock)
      const baseAtom = baseById.get(next.id)
      if (baseAtom && helpAtomContentEqual(baseAtom, next)) await src.remove(next.id)
      else await src.save(next)
      clearHelpAtomsMemo()
      return next
    },
    async removeHelpAtom(id) {
      const src = helpAtoms
      if (!src) throw new Error('帮助原子存储未装配')
      const baseAtom = defaultHelpAtoms(clock).find((atom) => atom.id === id)
      if (baseAtom) {
        // 删除默认条目：写墓碑隐藏，避免合并时又从代码种子冒出来。
        const stored = await src.get(id)
        await src.save({ ...(stored && !stored.deleted ? stored : baseAtom), deleted: true, updatedAt: clock.now() })
      } else {
        await src.remove(id)
      }
      clearHelpAtomsMemo()
    },
    async getHelpTree() {
      const atoms = ensureHelpScopes(await listHelpAtoms())
      let checkRun: HelpCheckRun | null = null
      if (helpChecks) {
        const at = clock.now()
        if (helpCheckMemo && at >= helpCheckMemo.at && at - helpCheckMemo.at < HELP_ATOMS_CACHE_TTL) {
          checkRun = helpCheckMemo.run
        } else {
          try {
            checkRun = await helpChecks.get('latest')
          } catch {
            checkRun = null
          }
          helpCheckMemo = { at, run: checkRun }
        }
      }
      return {
        scopes: HELP_SCOPES,
        atoms: [...atoms].sort((a, b) => a.order - b.order),
        tree: buildAtomTree(atoms),
        checkRun,
      }
    },

  }
}
