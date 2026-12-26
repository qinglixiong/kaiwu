/** 项目级门禁：调用随包 project-gate 0.2.0 校验产品声明、语义路径、命令安全、能力副本与项目上下文。 */
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkProjectDir } from './assets/project-gate/src/admission.ts';

const root = dirname(fileURLToPath(import.meta.url));
const result = checkProjectDir(root);
console.log(`=== 项目级门禁 · ${JSON.parse(await import('node:fs').then((fs) => fs.readFileSync(new URL('./project.config.json', import.meta.url), 'utf8'))).id} ===`);
for (const note of result.notes) console.log('  · ' + note);
if (result.ok) {
  console.log(`通过：schema=${result.manifestSchema}，消费侧=${result.projectSides.join('+') || '未声明'}，能力副本=${result.assets.length}`);
  process.exit(0);
}
console.error(`失败：${result.errors.length} 项`);
for (const error of result.errors) console.error('  - ' + error);
process.exit(1);