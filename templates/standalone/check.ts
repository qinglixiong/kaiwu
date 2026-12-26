/** 项目级门禁：调用随包 project-gate 0.3.0 校验产品声明、语义路径、命令安全、能力副本与项目上下文。 */
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkProjectDir } from './assets/project-gate/src/admission.ts';

const root = dirname(fileURLToPath(import.meta.url));
const result = checkProjectDir(root);
const declaration = await (async () => {
  const fs = await import('node:fs');
  try {
    const manifest = JSON.parse(fs.readFileSync(new URL('./kaiwu.project.json', import.meta.url), 'utf8')) as { projectId?: string; name?: string };
    return { label: manifest.name ?? manifest.projectId ?? '(未命名项目)', source: 'kaiwu.project.json' };
  } catch {
    const legacy = JSON.parse(fs.readFileSync(new URL('./project.config.json', import.meta.url), 'utf8')) as { id: string };
    return { label: legacy.id, source: 'legacy:project.config.json' };
  }
})();
console.log(`=== 项目级门禁 · ${declaration.label}（声明：${declaration.source}） ===`);
for (const note of result.notes) console.log('  · ' + note);
if (result.ok) {
  console.log(`通过：schema=${result.manifestSchema}，消费侧=${result.projectSides.join('+') || '未声明'}，能力副本=${result.assets.length}`);
  process.exit(0);
}
console.error(`失败：${result.errors.length} 项`);
for (const error of result.errors) console.error('  - ' + error);
process.exit(1);