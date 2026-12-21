#!/usr/bin/env node
/**
 * 本地数据备份 / 恢复（full-server 形态）：
 *   node foundation/tools/backup.mjs              备份到 .local/backups/<时间戳>/
 *   node foundation/tools/backup.mjs --list       列出可用备份
 *   node foundation/tools/backup.mjs --restore <目录名>  先备份当前再整包恢复
 *
 * 只处理本地 SQLite 文件；Turso 云端库的备份走 `turso db dump`（脚本会打印命令，不代跑）。
 * 设计取舍：备份必须是"能恢复"的备份——所以每个文件都算 sha256，恢复前先校验。
 */

import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
const localDir = path.join(root, 'foundation', 'deploys', 'full-server', '.local')
const backupRoot = path.join(localDir, 'backups')
const FILES = ['hub.sql.sqlite', 'data.sqlite', 'auth.sqlite']

function sha256(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}

function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function existing() {
  return FILES.map((name) => path.join(localDir, name)).filter((file) => existsSync(file) && statSync(file).isFile())
}

function backup() {
  const files = existing()
  if (!files.length) {
    console.log(`没有可备份的本地库文件（${FILES.join(' / ')} 都不存在）。`)
    console.log('如果线上用 Turso：turso db dump <数据库名> > backup.sql')
    return
  }
  const dir = path.join(backupRoot, stamp())
  mkdirSync(dir, { recursive: true })
  const manifest = { at: new Date().toISOString(), files: [] }
  for (const file of files) {
    const target = path.join(dir, path.basename(file))
    copyFileSync(file, target)
    manifest.files.push({ name: path.basename(file), bytes: statSync(target).size, sha256: sha256(target) })
  }
  writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`✓ 已备份 ${files.length} 个库文件到 ${path.relative(root, dir)}`)
  for (const item of manifest.files) console.log(`  - ${item.name}  ${item.bytes} bytes  sha256:${item.sha256.slice(0, 12)}…`)
}

function list() {
  if (!existsSync(backupRoot)) return console.log('还没有备份。')
  for (const name of readdirSync(backupRoot).sort()) {
    const manifest = path.join(backupRoot, name, 'manifest.json')
    if (!existsSync(manifest)) continue
    const data = JSON.parse(readFileSync(manifest, 'utf8'))
    console.log(`${name}  ${data.at}  ${data.files.length} 个文件`)
  }
}

function restore(name) {
  if (!name) {
    console.error('用法：node foundation/tools/backup.mjs --restore <备份目录名>')
    process.exit(1)
  }
  const dir = path.join(backupRoot, name)
  const manifestPath = path.join(dir, 'manifest.json')
  if (!existsSync(manifestPath)) {
    console.error(`备份不存在或缺少 manifest：${name}`)
    process.exit(1)
  }
  const data = JSON.parse(readFileSync(manifestPath, 'utf8'))
  // 先校验再覆盖：坏备份不能把好库盖掉
  for (const item of data.files) {
    const file = path.join(dir, item.name)
    if (!existsSync(file) || sha256(file) !== item.sha256) {
      console.error(`✗ 备份文件校验失败：${item.name}（不恢复，避免覆盖成坏数据）`)
      process.exit(1)
    }
  }
  console.log('恢复前先备份当前状态：')
  backup()
  for (const item of data.files) {
    copyFileSync(path.join(dir, item.name), path.join(localDir, item.name))
    console.log(`✓ 已恢复 ${item.name}`)
  }
  console.log('完成。重启 full-server 生效。')
}

const argv = process.argv.slice(2)
if (argv.includes('--list')) list()
else if (argv.includes('--restore')) restore(argv[argv.indexOf('--restore') + 1])
else backup()