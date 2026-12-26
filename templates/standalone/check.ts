/** 产品本地准入入口：只验证声明、运行目标、能力来源与安全边界，不规定产品目录布局。 */
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkProjectDir } from './assets/project-gate/src/admission.ts';

const root = dirname(fileURLToPath(import.meta.url));
const result = checkProjectDir(root);

console.log(`=== Kaiwu 产品准入 · ${result.dir} ===`);
for (const note of result.notes) console.log(`[info] ${note}`);
for (const error of result.errors) console.error(`[error] ${error}`);

if (result.ok) {
  console.log(`通过：产品声明有效，${result.assets.length} 个本地能力副本已验证；产品目录结构由产品自身决定。`);
  process.exitCode = 0;
} else {
  console.error(`失败：发现 ${result.errors.length} 个准入问题。`);
  process.exitCode = 1;
}
