#!/usr/bin/env node
/**
 * 只读扫描仓库内能力包共址的 `realizations.json`，产出确定性排序的 ModelRealizationEntry 目录（含所属包来源）。
 * 默认只打印到 stdout；写文件必须显式传 `--out <path>`。`--check <path>` 校验磁盘文件与当前代码声明无漂移。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRealizationCatalog } from '../public/contracts/model-system/src/index.ts';
import type { ModelRealizationEntry } from '../public/contracts/model-system/src/index.ts';

export const REALIZATION_CATALOG_SCHEMA = 'kaiwu.realization-catalog/1' as const;

export interface CatalogItem {
  readonly ownerPackage: string;
  readonly sourceDir: string;
  readonly realization: ModelRealizationEntry;
}

export interface RealizationCatalogFile {
  readonly schema: typeof REALIZATION_CATALOG_SCHEMA;
  readonly items: readonly CatalogItem[];
}

function walkDirsWithFile(root: string, fileName: string): string[] {
  const out: string[] = [];
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop();
    if (!dir) break;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      if (e.name === 'node_modules' || e.name === '.git' || e.name === 'deps' || e.name === 'dist') continue;
      const full = path.join(dir, e.name);
      if (fs.existsSync(path.join(full, fileName))) out.push(full);
      stack.push(full);
    }
  }
  return out.sort();
}

/** Scan repo capability folders for co-located realizations.json (skips test fixtures by default). */
export function collectRealizationCatalog(repoRoot: string, options: { includeFixtures?: boolean } = {}): RealizationCatalogFile {
  const roots = ['platform', 'templates'].map((r) => path.join(repoRoot, r)).filter((p) => fs.existsSync(p));
  const dirs = roots.flatMap((r) => walkDirsWithFile(r, 'realizations.json')).sort();
  const items: CatalogItem[] = [];
  const errors: string[] = [];

  for (const dir of dirs) {
    const relDir = path.relative(repoRoot, dir).split(path.sep).join('/');
    if (!options.includeFixtures && (relDir.includes('/fixtures/') || relDir.includes('/tests/') || relDir.includes('/test-fixtures/'))) {
      continue;
    }
    const manifestPath = path.join(dir, 'realizations.json');
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch (err) {
      errors.push(`${relDir}/realizations.json: JSON parse error ${String(err)}`);
      continue;
    }
    const built = buildRealizationCatalog([parsedJson]);
    if (!built.ok) {
      for (const m of built.errors) errors.push(`${relDir}/realizations.json: ${m}`);
      continue;
    }
    const pkgId = (parsedJson as { package: string }).package;
    for (const realization of built.entries) {
      items.push({ ownerPackage: pkgId, sourceDir: relDir, realization });
    }
  }

  if (errors.length > 0) {
    throw new Error(`Invalid realizations.json declarations:\n- ${errors.join('\n- ')}`);
  }

  // Cross-package duplicate (slot, id) guard: two different packages cannot claim the same slot realization id silently.
  const seen = new Map<string, string>();
  const sortedItems = items.sort((a, b) =>
    a.realization.slot !== b.realization.slot
      ? a.realization.slot.localeCompare(b.realization.slot)
      : a.realization.id !== b.realization.id
        ? a.realization.id.localeCompare(b.realization.id)
        : a.ownerPackage.localeCompare(b.ownerPackage),
  );
  for (const item of sortedItems) {
    const key = `${item.realization.slot}::${item.realization.id}`;
    const prev = seen.get(key);
    if (prev) {
      throw new Error(`Duplicate realization id "${key}" declared by both "${prev}" and "${item.ownerPackage}"`);
    }
    seen.set(key, item.ownerPackage);
  }

  return { schema: REALIZATION_CATALOG_SCHEMA, items: sortedItems };
}

function main(): void {
  const args = process.argv.slice(2);
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const outIdx = args.indexOf('--out');
  const checkIdx = args.indexOf('--check');
  const catalog = collectRealizationCatalog(repoRoot);
  const content = JSON.stringify(catalog, null, 2) + '\n';

  if (checkIdx >= 0) {
    const target = args[checkIdx + 1];
    if (!target) throw new Error('--check requires a file path');
    const existing = fs.readFileSync(target, 'utf8');
    if (existing !== content) {
      console.error(`Realization catalog drift detected at ${target}. Regenerate explicitly with --out.`);
      process.exit(1);
    }
    console.log(`Realization catalog in sync (${catalog.items.length} entries).`);
    return;
  }
  if (outIdx >= 0) {
    const target = args[outIdx + 1];
    if (!target) throw new Error('--out requires a file path');
    fs.mkdirSync(path.dirname(path.resolve(target)), { recursive: true });
    fs.writeFileSync(path.resolve(target), content, 'utf8');
    console.log(`Wrote ${catalog.items.length} realizations to ${target}`);
    return;
  }
  process.stdout.write(content);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
