#!/usr/bin/env node
// I04 平台依赖锁生成/校验 CLI：
//   node platform/delivery/I04_artifact/src/lockfile.mjs --write   按 catalog.json 生成 platform.lock.json
//   node platform/delivery/I04_artifact/src/lockfile.mjs --check   校验锁与当前软件目录/项目声明一致
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generatePlatformLock, validatePlatformLock, readPlatformLock, stableStringify } from './index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const lockPath = path.join(root, 'platform.lock.json');
const catalogPath = path.join(root, 'platform/governance/J02_docs/software-catalog/catalog.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

function declaredSystems() {
  const names = new Set();
  for (const dir of fs.readdirSync(path.join(root, 'projects'), { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const file = path.join(root, 'projects', dir.name, 'project.json');
    if (!fs.existsSync(file)) continue;
    try { for (const s of JSON.parse(fs.readFileSync(file, 'utf8')).systems ?? []) names.add(s); } catch { /* 非 JSON 项目跳过 */ }
  }
  return [...names].sort();
}

if (process.argv.includes('--write')) {
  const commit = process.argv.find((a) => a.startsWith('--commit='))?.slice('--commit='.length);
  const lock = generatePlatformLock({ rootDir: root, catalog, commit });
  fs.writeFileSync(lockPath, stableStringify(lock));
  console.log(`已生成 platform.lock.json：${lock.systems.length} 个系统（含 contentDigest 完整性），schema=${lock.schema}，sourceDigest=${lock.platform.sourceDigest.slice(0, 12)}…`);
} else if (process.argv.includes('--check')) {
  const declared = declaredSystems();
  try {
    const lock = readPlatformLock(root, catalog, declared);
    console.log(`平台依赖锁校验通过：${lock.systems.length} 个系统，项目声明 ${declared.length} 个均在锁内，sourceDigest=${lock.platform.sourceDigest.slice(0, 12)}…`);
  } catch (e) {
    console.error(`✗ 平台依赖锁校验失败：${e.message}`);
    process.exit(1);
  }
} else {
  const lock = fs.existsSync(lockPath) ? JSON.parse(fs.readFileSync(lockPath, 'utf8')) : null;
  const errors = validatePlatformLock({ lock, catalog, rootDir: root, declaredSystems: declaredSystems() });
  if (errors.length) { console.error('✗ ' + errors.join('\n✗ ')); process.exit(1); }
  console.log('用法：--write 生成 platform.lock.json；--check 校验锁与声明一致');
}
