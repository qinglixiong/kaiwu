#!/usr/bin/env node
/**
 * build-project-schema.mjs — 生成项目的数据表与迁移登记（单一真相源的投影）。
 *
 * 目录约定（每个项目自己的数据层）：
 *   projects/<项目>/shared/data/tables/<业务域>/<表名>.table.ts   每张表一个文件，导出 table = defineTable(...)
 *   projects/<项目>/shared/data/migrations/<id>.ts                每次演进一个文件，导出 migration: SchemaMigration
 * 生成物：
 *   projects/<项目>/shared/data/tables.generated.ts               汇总 TABLES、MIGRATIONS、表定义指纹、迁移校验和
 *
 * 用法：node foundation/tools/build-project-schema.mjs [--check]
 *   --check 只读校验生成物是否新鲜（generated 门禁调用）；默认重写。
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '../..')
process.chdir(root)
const checkOnly = process.argv.slice(2).includes('--check')
const GENERATOR_VERSION = 'project-schema-v1'

function sha256(text) {
  return createHash('sha256').update(text).digest('hex')
}

function walk(dir, suffix) {
  if (!existsSync(dir)) return []
  const out = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full, suffix))
    else if (entry.isFile() && entry.name.endsWith(suffix)) out.push(full)
  }
  return out
}

function emit(file, text) {
  const target = path.join(root, file)
  mkdirSync(path.dirname(target), { recursive: true })
  if (checkOnly) {
    if (!existsSync(target) || readFileSync(target, 'utf8') !== text) {
      console.error(`生成投影过期：${file}（重跑 npm run gen）`)
      process.exit(1)
    }
    return
  }
  try { if (readFileSync(target, 'utf8') === text) return } catch { /* 新文件 */ }
  writeFileSync(target, text)
}

const projectsRoot = path.join(root, 'projects')
const projectIds = existsSync(projectsRoot)
  ? readdirSync(projectsRoot, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
  : []

let generatedCount = 0
for (const projectId of projectIds) {
  const dataDir = `projects/${projectId}/shared/data`
  const absData = path.join(root, dataDir)
  if (!existsSync(absData)) continue
  const tablesDir = path.join(absData, 'tables')
  const migrationsDir = path.join(absData, 'migrations')
  if (!existsSync(tablesDir)) {
    console.error(`✗ ${projectId} 有 shared/data 但缺少 tables/ 目录`)
    process.exit(1)
  }

  // 1) 扫描表声明：每个文件导出一个 table，内容指纹用于自动判断声明式建表是否需要重跑。
  const tableFiles = walk(tablesDir, '.table.ts').sort((a, b) => a.localeCompare(b))
  const tableRows = []
  const seenTables = new Set()
  const seenCollections = new Set()
  const fingerprintParts = [GENERATOR_VERSION]
  for (const file of tableFiles) {
    const rel = path.relative(root, file).split(path.sep).join('/')
    const mod = await import(pathToFileURL(file).href)
    const table = mod.table
    if (!table || !table.schema || !table.schema.table) {
      console.error(`✗ ${rel} 必须导出 table = defineTable(...)`)
      process.exit(1)
    }
    if (seenTables.has(table.schema.table)) {
      console.error(`✗ 表名重复：${table.schema.table}（${rel}）`)
      process.exit(1)
    }
    seenTables.add(table.schema.table)
    if (table.collection !== undefined) {
      if (seenCollections.has(table.collection)) {
        console.error(`✗ 集合名重复：${table.collection}（${rel}）`)
        process.exit(1)
      }
      seenCollections.add(table.collection)
    }
    fingerprintParts.push(`${rel}\0${readFileSync(file, 'utf8')}`)
    tableRows.push({ rel, varName: `t_${tableRows.length}` })
  }

  // 2) 扫描版本化迁移：文件名即 id，按 id 升序执行；校验和来自文件内容，历史迁移不可改。
  const migrationFiles = existsSync(migrationsDir)
    ? readdirSync(migrationsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith('.ts') && !e.name.endsWith('.generated.ts'))
      .map((e) => path.join(migrationsDir, e.name))
      .sort((a, b) => path.basename(a).localeCompare(path.basename(b)))
    : []
  const migrationRows = []
  let prevId = ''
  for (const file of migrationFiles) {
    const base = path.basename(file, '.ts')
    const rel = path.relative(root, file).split(path.sep).join('/')
    const mod = await import(pathToFileURL(file).href)
    const migration = mod.migration
    if (!migration || typeof migration.up !== 'function') {
      console.error(`✗ ${rel} 必须导出 migration = { id, up }`)
      process.exit(1)
    }
    if (migration.id !== base) {
      console.error(`✗ 迁移 id 必须与文件名一致：${rel} → ${migration.id}`)
      process.exit(1)
    }
    if (prevId && migration.id <= prevId) {
      console.error(`✗ 迁移 id 必须严格升序：${migration.id} 不得排在 ${prevId} 之后或重复`)
      process.exit(1)
    }
    prevId = migration.id
    const content = readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
    migrationRows.push({ rel, varName: `m_${migrationRows.length}`, checksum: sha256(content) })
  }

  const lines = []
  lines.push('/**')
  lines.push(` * 项目数据表与迁移登记（生成物）：由 foundation/tools/build-project-schema.mjs 生成，项目「${projectId}」。`)
  lines.push(' * 禁手改；新增/修改 shared/data/tables 下表声明或 migrations 下迁移后重跑 npm run gen。')
  lines.push(' */')
  lines.push('')
  lines.push("import type { SchemaMigration, TableDefinition } from '@kernel/domain/relational.ts'")
  for (const row of tableRows) {
    const fromGenerated = `./${row.rel.split(`projects/${projectId}/shared/data/`)[1]}`
    lines.push(`import { table as ${row.varName} } from '${fromGenerated}'`)
  }
  for (const row of migrationRows) {
    const fromGenerated = `./${row.rel.split(`projects/${projectId}/shared/data/`)[1]}`
    lines.push(`import { migration as ${row.varName} } from '${fromGenerated}'`)
  }
  lines.push('')
  lines.push('/** 表声明指纹：表文件内容变化自动触发声明式同步，不再依赖手写版本号。 */')
  lines.push(`export const SCHEMA_FINGERPRINT = '${sha256(fingerprintParts.join('\n'))}'`)
  lines.push('')
  lines.push('export const TABLES: TableDefinition[] = [')
  tableRows.forEach((row) => lines.push(`  ${row.varName},`))
  lines.push(']')
  lines.push('')
  lines.push('export const MIGRATIONS: SchemaMigration[] = [')
  migrationRows.forEach((row) => lines.push(`  { ...${row.varName}, checksum: '${row.checksum}' },`))
  lines.push(']')
  lines.push('')

  emit(`projects/${projectId}/shared/data/tables.generated.ts`, lines.join('\n'))
  generatedCount += 1
}

console.log(checkOnly
  ? `✓ 项目数据表登记均新鲜（${generatedCount} 个项目）`
  : `✓ 项目数据表登记已生成（${generatedCount} 个项目）`)
