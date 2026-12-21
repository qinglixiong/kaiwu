#!/usr/bin/env node
/**
 * 静态架构门禁入口：7 条日常检查 + 1 条交付检查（--release）。
 * 类型检查与测试不在这里——它们是 tsc / node --test 的职责，完整验收见 npm run check。
 * 用法：node verify.mjs [--release] [--only=architecture,design] [--report] [--json]
 */
import { createContext, formatFinding, hasSource } from './lib.mjs'
import * as architecture from './checks/architecture.mjs'
import * as design from './checks/design.mjs'
import * as contrast from './checks/contrast.mjs'
import * as modules from './checks/modules.mjs'
import * as generated from './checks/generated.mjs'
import * as boundaries from './checks/boundaries.mjs'
import * as multiend from './checks/multiend.mjs'
import * as release from './checks/release.mjs'
import * as contract from './checks/contract.mjs'

const checks = [contract, architecture, design, contrast, modules, generated, boundaries, multiend, release]

function parseArgs(argv) {
  const only = argv.find((arg) => arg.startsWith('--only='))?.split('=')[1]
  return {
    release: argv.includes('--release'),
    report: argv.includes('--report'),
    json: argv.includes('--json'),
    only: only ? new Set(only.split(',').map((value) => value.trim()).filter(Boolean)) : null,
  }
}

function selfCheck(ctx, check) {
  for (const scope of check.scopes ?? []) {
    if (!ctx.exists(scope) || !hasSource(ctx, scope)) {
      ctx.add(check.id, null, null, `扫描面不存在或为空：${scope}/（检查会空转）`)
    }
  }
}

async function main() {
  const argv = parseArgs(process.argv.slice(2))
  const ctx = createContext(process.cwd())
  const selected = checks.filter((check) => {
    if (!argv.release && check.id === 'release') return false
    if (argv.only && !argv.only.has(check.id)) return false
    return true
  })

  for (const check of selected) {
    selfCheck(ctx, check)
    try {
      await check.run(ctx)
    } catch (error) {
      ctx.add(check.id, null, null, `检查异常：${error?.message ?? error}`)
    }
  }

  const errors = ctx.errors
  const warnings = ctx.warnings
  if (argv.json) {
    console.log(JSON.stringify({ errors, warnings }, null, 2))
  } else {
    for (const check of selected) {
      const ownErrors = errors.filter((item) => item.check === check.id)
      const ownWarnings = warnings.filter((item) => item.check === check.id)
      if (ownErrors.length === 0) {
        console.log(`✓ ${check.id}: ${check.title}`)
      } else {
        console.error(`✗ ${check.id}: ${check.title}（${ownErrors.length} 处）`)
        for (const item of ownErrors.slice(0, 20)) console.error(`  - ${formatFinding(item)}`)
        if (ownErrors.length > 20) console.error(`  ... 另有 ${ownErrors.length - 20} 处`)
      }
      if (ownWarnings.length > 0) {
        console.log(`⚠ ${check.id}: ${ownWarnings.length} 条提示（不阻塞）`)
        for (const item of ownWarnings.slice(0, 8)) console.log(`  - ${formatFinding(item)}`)
        if (ownWarnings.length > 8) console.log(`  ... 另有 ${ownWarnings.length - 8} 条`)
      }
    }
  }

  if (warnings.length > 0 && !argv.json) {
    console.log(`\n提示 ${warnings.length} 条；默认不阻塞，真相片重写文档后转为阻塞。`)
  }
  if (errors.length > 0) {
    if (argv.report) {
      console.log(`\nℹ 报告模式：${errors.length} 处问题，不退出失败。`)
      return
    }
    console.error(`\n✗ verify 失败：${errors.length} 处问题（架构特性可能被破坏）`)
    process.exit(1)
  }
  console.log('\n✓ verify 通过：全部门禁绿灯')
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})