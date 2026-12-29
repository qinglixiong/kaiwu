/**
 * 项目级门禁随包资产清单同步器（轻量、零第三方依赖）。
 *
 * 真源 = `platform/governance/standards/资产版本清单.json`。门禁能力包会随产品出厂，产品里没有平台仓库，
 * 因此门禁必须自带一份清单副本；副本只允许由本工具从真源同步，避免第二份人工维护的事实源。
 *
 * 用法：`node platform/tools/sync-gate-manifest.ts`（同步）；`--check`（只校验是否一致）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../..');
export const SOURCE_REL = 'platform/governance/standards/资产版本清单.json';
export const GATE_MANIFEST_REL = 'platform/public/test-suites/project-gate/data/asset-manifest.json';

export function syncGateManifest({ repoRoot = REPO_ROOT }: { repoRoot?: string } = {}): { file: string; changed: boolean } {
  const source = path.join(repoRoot, SOURCE_REL);
  const target = path.join(repoRoot, GATE_MANIFEST_REL);
  const bytes = fs.readFileSync(source, 'utf8');
  const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  if (existing === bytes) return { file: GATE_MANIFEST_REL, changed: false };
  fs.writeFileSync(target, bytes);
  return { file: GATE_MANIFEST_REL, changed: true };
}

export function checkGateManifest({ repoRoot = REPO_ROOT }: { repoRoot?: string } = {}): { ok: boolean; detail: string } {
  const source = path.join(repoRoot, SOURCE_REL);
  const target = path.join(repoRoot, GATE_MANIFEST_REL);
  if (!fs.existsSync(target)) return { ok: false, detail: `门禁随包清单缺失：${GATE_MANIFEST_REL}` };
  if (fs.readFileSync(source, 'utf8') !== fs.readFileSync(target, 'utf8')) {
    return { ok: false, detail: `门禁随包清单与真源不一致：请运行 node platform/tools/sync-gate-manifest.ts 重新同步 ${GATE_MANIFEST_REL}` };
  }
  return { ok: true, detail: `门禁随包清单与真源一致：${GATE_MANIFEST_REL}` };
}

function main(argv: string[] = process.argv.slice(2)): number {
  if (argv.includes('--check')) {
    const result = checkGateManifest();
    if (!result.ok) { console.error(`[sync-gate-manifest] ${result.detail}`); return 1; }
    console.log(`[sync-gate-manifest] ${result.detail}`);
    return 0;
  }
  const { file, changed } = syncGateManifest();
  console.log(`[sync-gate-manifest] ${changed ? '已同步' : '无需变更'} ${file}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
