/* 派生项目发现工具：按 projects/<id>/project.json 的 derived 声明发现项目与产物目录。
   不在骨架脚本里写死任何项目名/目录名；部署/门禁默认取 primary 或排序第一个派生项目。 */
import fs from 'node:fs';
import path from 'node:path';

export function listDerivedProjects(repoRoot) {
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
    out.push({ id: manifest.id || ent.name, dir, manifest, outDir: path.join(dir, 'out'), primary: !!manifest.derived.primary });
  }
  return out;
}

export function primaryDerivedProject(repoRoot) {
  const all = listDerivedProjects(repoRoot);
  if (!all.length) return null;
  return all.find((p) => p.primary) || all[0];
}

export function primaryDerivedOut(repoRoot) {
  const p = primaryDerivedProject(repoRoot);
  return p ? p.outDir : null;
}
