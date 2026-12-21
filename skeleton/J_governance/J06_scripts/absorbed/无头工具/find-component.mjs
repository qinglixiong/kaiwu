#!/usr/bin/env node
/**
 * find-component.mjs — 组件库“先挑后建”检索 CLI（B）。
 * 读取生成物 frontends/web/react/ui/registry.json（唯一索引），按用途/关键词挑组件；挑不到才新增。
 *
 * 用法：
 *   node tools/find-component.mjs recommend "给台账加一个状态标记" [--category data] [--limit 3]
 *   node tools/find-component.mjs search "表格 排序"
 *   node tools/find-component.mjs show table
 *   node tools/find-component.mjs list
 *
 * 退出码：0 成功；2 参数无效；3 无匹配。结果以 JSON 输出，供任意 AI 会话消费。
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const registry = JSON.parse(fs.readFileSync(path.join(__dirname, '../frontends/web/react/ui/registry.json'), 'utf8'))

const argv = process.argv.slice(2)
const cmd = argv[0]
const positional = []
const flags = {}
for (let i = 1; i < argv.length; i++) {
  if (argv[i].startsWith('--')) { flags[argv[i].slice(2)] = argv[i + 1]; i++ }
  else positional.push(argv[i])
}
const out = (obj, code = 0) => { console.log(JSON.stringify(obj, null, 2)); process.exit(code) }

const label = (c) => registry.categoryLabels?.[c.category] ?? c.category
const haystack = (c) => [c.name, c.zh, c.summary, ...c.useCases, ...c.searchTerms, ...(c.aliases ?? []), c.notFor ?? '', c.category, label(c)].join(' ').toLowerCase()

/** 最长公共子串长度（小字符串，O(n*m) 足够），用于中文无空格意图匹配。 */
function commonLen(a, b) {
  let best = 0
  const dp = Array(b.length + 1).fill(0)
  for (let i = 1; i <= a.length; i++) {
    let prev = 0
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]
      dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : 0
      if (dp[j] > best) best = dp[j]
      prev = tmp
    }
  }
  return best
}

function filterCategory(list) {
  return flags.category ? list.filter((c) => c.category === flags.category) : list
}

if (cmd === 'list') {
  out({ total: registry.total, categories: registry.categories, components: registry.components.map((c) => ({ name: c.name, zh: c.zh, category: c.category, categoryLabel: label(c), aliases: c.aliases ?? [], variants: c.variants.map((v) => v.name) })) })
}

if (cmd === 'show') {
  const name = positional[0]
  const c = registry.components.find((x) => x.name === name)
  if (!c) out({ error: `组件不存在：${name}`, hint: '先 list 或 recommend' }, 3)
  out(c)
}

if (cmd === 'search') {
  const terms = positional.join(' ').toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) out({ error: 'search 需要关键词' }, 2)
  const hits = filterCategory(registry.components).filter((c) => terms.every((t) => haystack(c).includes(t)))
  if (!hits.length) out({ matches: [], hint: '无匹配：改用更短用途词 recommend，或确需新增（走 R8 五步）' }, 3)
  out({ matches: hits.map((c) => ({ name: c.name, zh: c.zh, category: c.category, categoryLabel: label(c), aliases: c.aliases ?? [], summary: c.summary, caveat: c.caveat, notFor: c.notFor ?? '' })) })
}

if (cmd === 'recommend') {
  const query = positional.join(' ').toLowerCase()
  if (!query) out({ error: 'recommend 需要用途描述' }, 2)
  const limit = Math.min(Math.max(parseInt(flags.limit ?? '3', 10) || 3, 1), 10)
  const tokens = query.split(/[\s,，、]+/).filter(Boolean)
  const scored = filterCategory(registry.components).map((c) => {
    const hay = haystack(c)
    const matched = []
    let score = 0
    for (const t of tokens) if (hay.includes(t)) { score += 1; matched.push(t) }
    // 用途词/检索词命中加权（任务导向优先于名称）；中文无空格用公共子串兜底
    for (const w of [...c.useCases, ...c.searchTerms]) {
      const wl = w.toLowerCase()
      if (query.includes(wl) || wl.includes(query)) { score += 2; matched.push(w) }
      else if (commonLen(query, wl) >= 2) { score += 1; matched.push(w) }
    }
    return { c, score, matched: [...new Set(matched)] }
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, limit)
  if (!scored.length) out({ recommendations: [], hint: '无合适组件：沿用现有件或正常实现；确需新增走 R8 五步，不硬塞' }, 3)
  out({
    recommendations: scored.map(({ c, matched }) => ({
      name: c.name, zh: c.zh, category: c.category, categoryLabel: label(c), aliases: c.aliases ?? [],
      summary: c.summary, matched, caveat: c.caveat, notFor: c.notFor ?? '',
      variants: c.variants.map((v) => v.name), specPath: c.variants[0]?.specPath, binding: c.binding,
    })),
    note: '分数仅用于本次查询相对排序，非质量评分；理由来自索引，不编造兼容性。',
  })
}

out({ error: `未知命令：${cmd}`, usage: 'recommend | search | show | list' }, 2)