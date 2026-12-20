// 检查选型套.mjs — R-CN-16 基线不可变 / R-CN-17 变体符合契约与登记
// 事实源：J02_docs/选型套登记.json；技能 J04_skills/技能/variant-set-design/SKILL.md（v3 因驱动）。
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url)); // skeleton/
const reg = JSON.parse(readFileSync(join(ROOT, 'J_governance/J02_docs/选型套登记.json'), 'utf8'));
const errs = [];

function fingerprint(dir) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return null;
  const files = [];
  (function walk(d) {
    for (const e of readdirSync(d).sort()) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p);
      else files.push(p);
    }
  })(abs);
  const h = createHash('sha256');
  for (const p of files) h.update(relative(abs, p)).update('\0').update(readFileSync(p)).update('\0');
  return h.digest('hex');
}

for (const [point, spec] of Object.entries(reg.points || {})) {
  const fp = fingerprint(spec.baseline);
  if (fp === null) { errs.push(`${point}: 基线目录不存在 ${spec.baseline}`); continue; }
  if (fp !== spec.baseline_fingerprint) errs.push(`${point}: 基线字节已变（R-CN-16）。改基线须治理评审并同批更新登记指纹`);
  for (const v of spec.variants || []) {
    const dir = join(spec.baseline, '..', v.name);
    const meta = join(ROOT, dir, '套.yaml');
    if (!existsSync(join(ROOT, dir))) { errs.push(`${point}/${v.name}: 变体目录不存在（R-CN-17）`); continue; }
    if (!existsSync(meta)) { errs.push(`${point}/${v.name}: 缺 套.yaml（R-CN-17）`); continue; }
    const txt = readFileSync(meta, 'utf8');
    for (const key of ['name:', 'point:', 'contract:', 'exit_condition:']) {
      if (!txt.includes(key)) errs.push(`${point}/${v.name}: 套.yaml 缺 ${key}`);
    }
    if (!txt.includes(`name: ${v.name}`)) errs.push(`${point}/${v.name}: 套.yaml name 与目录名不一致`);
    if (!v.exit_condition) errs.push(`${point}/${v.name}: 登记缺退出条件（过渡态临时债）`);
  }
}
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log(`选型套门禁绿：${Object.keys(reg.points || {}).length} 个变体点，基线指纹一致`);