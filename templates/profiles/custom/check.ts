/** 项目级门禁：调用随包 project-gate 0.5.1 与控制面校验产品声明、语义路径、命令安全、能力副本、项目上下文与主题权威登记表。 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

interface GateResult {
  ok: boolean;
  manifestSchema: string;
  projectSides: string[];
  assets: unknown[];
  notes: string[];
  errors: string[];
}

const root = dirname(fileURLToPath(import.meta.url));
const declaration = (() => {
  try {
    const manifest = JSON.parse(readFileSync(new URL('./kaiwu.project.json', import.meta.url), 'utf8')) as { projectId?: string; name?: string };
    return { label: manifest.name ?? manifest.projectId ?? '(未命名项目)', source: 'kaiwu.project.json' };
  } catch {
    const legacy = JSON.parse(readFileSync(new URL('./project.config.json', import.meta.url), 'utf8')) as { id: string };
    return { label: legacy.id, source: 'legacy:project.config.json' };
  }
})();
// 模板源码不含能力副本；create-product 生成时注入 assets/project-gate，因此用运行时 URL 动态加载，避免模板源码被平台 tsc 误判为缺模块。
const gateUrl = new URL('./assets/project-gate/src/admission.ts', import.meta.url).href;
const gate = await import(gateUrl) as { checkProjectDir: (dir: string) => GateResult };
const result = gate.checkProjectDir(root);
console.log(`=== 项目级门禁 · ${declaration.label}（声明：${declaration.source}） ===`);
for (const note of result.notes) console.log('  · ' + note);
if (!result.ok) {
  console.error(`失败：${result.errors.length} 项`);
  for (const error of result.errors) console.error('  - ' + error);
  process.exit(1);
}
// 控制面门禁：根 authority-registry.json 与主题 owner 文档必须通过校验，否则产品自身门禁失败。
const controlPlane = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'assets/ai-dev-control-plane/tools/control-plane.ts', '--check', '--root', root], { cwd: root, encoding: 'utf8' });
const registryOutput = `${controlPlane.stdout ?? ''}${controlPlane.stderr ?? ''}`.trim();
if (controlPlane.status !== 0) {
  console.error('失败：控制面登记表校验未通过（authority-registry.json）');
  if (registryOutput) console.error(registryOutput);
  process.exit(1);
}
console.log(`通过：schema=${result.manifestSchema}，消费侧=${result.projectSides.join('+') || '未声明'}，能力副本=${result.assets.length}`);
console.log('通过：控制面登记表校验通过（authority-registry.json）');
process.exit(0);
