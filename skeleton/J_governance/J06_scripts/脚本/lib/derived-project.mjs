/* 派生站点发现工具：单站点模型——全仓只允许一个项目在 project.json 声明 derived。
   各派生模块属于该项目自己的 modules/derived，不再做 primary 选择或多派生站点发现。 */
import fs from 'node:fs';
import path from 'node:path';

export function listDerivedSites(repoRoot) {
  const root = path.join(repoRoot, 'projects');
  if (!fs.existsSync(root)) return [];
  const out = [];
  for (const ent of fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!ent.isDirectory() || ent.name.startsWith('.') || ent.name === 'node_modules') continue;
    const dir = path.join(root, ent.name);
    const mf = path.join(dir, 'project.json');
    if (!fs.existsSync(mf)) continue;
    let manifest;
    try { manifest = JSON.parse(fs.readFileSync(mf, 'utf8')); } catch { continue; }
    if (!manifest || typeof manifest.derived !== 'object' || manifest.derived === null) continue;
    out.push({ id: manifest.id || ent.name, dir, manifest, outDir: path.join(dir, 'out') });
  }
  return out;
}

export function derivedSite(repoRoot) {
  const all = listDerivedSites(repoRoot);
  if (all.length > 1) throw new Error(`派生站点只允许一个：发现多个声明 derived 的项目 → ${all.map((p) => p.id).join('、')}`);
  return all[0] ?? null;
}

export function derivedOut(repoRoot) {
  const site = derivedSite(repoRoot);
  return site ? site.outDir : null;
}
