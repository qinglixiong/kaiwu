#!/usr/bin/env node
/**
 * 项目自有进程启动器（003 第二步：清单驱动）：
 * 开发态按结构发现（projects/ 合规目录）读取各项目 project.ts 的 processes 声明，拉起其导出的 startProcess()。
 * 项目不再靠约定文件名（dev-service.mjs）被发现——声明了才启动；一个项目可以声明多个进程。
 */
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { discoverProjects } from './project-discovery.mjs'

const root = path.resolve(import.meta.dirname, '../..')
process.chdir(root)
const children = []
const seen = new Set()
const { projects: discovered, skipped } = await discoverProjects(root)
for (const item of skipped) console.warn(`  · 跳过不合规项目目录 ${item.dirName}（${item.reason}）`)
for (const manifest of discovered) {
  const projectId = manifest.id
  for (const proc of manifest.processes ?? []) {
    const key = `${projectId}/${proc.name}`
    if (seen.has(key)) { console.error(`✗ 进程名重复：${key}`); process.exit(1) }
    seen.add(key)
    const runMod = await import(pathToFileURL(path.join(root, 'projects', projectId, proc.run)).href)
    if (typeof runMod.startProcess !== 'function') {
      console.error(`✗ 项目 ${projectId} 的进程 ${proc.name}（${proc.run}）未导出 startProcess()`)
      process.exit(1)
    }
    console.log(`  · 项目进程：${key}（${proc.run}）`)
    children.push(runMod.startProcess())
  }
}
if (!children.length) {
  // 无项目声明自有进程时不得退出——dev.mjs 的"子进程退出即全停"会连带杀掉 vite；空转保活直到 dev 退出。
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0))
  setInterval(() => {}, 1 << 30)
} else {
  for (const child of children) child.on('exit', (code) => process.exit(code ?? 0))
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => children.forEach((c) => c.kill(sig)))
}
