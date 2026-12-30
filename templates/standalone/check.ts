/** 项目级门禁：调用 deps/tooling 下的 project-gate 与控制面，校验产品声明、语义路径、命令安全、能力副本、项目上下文与主题权威登记表。 */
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
// 门禁与控制面随平台依赖装在 `deps/tooling/<name>/<version>`（位置由锁文件给出），模板里不留平台副本。
function toolingPath(name: string): string {
  const lock = JSON.parse(readFileSync(new URL('./kaiwu.deps.lock.json', import.meta.url), 'utf8')) as {
    dependencies?: Array<{ kind: string; name: string; path: string }>;
  };
  const hit = (lock.dependencies ?? []).find((dep) => dep.kind === 'tooling' && dep.name === name);
  if (!hit) {
    console.error(`平台依赖未安装（缺 ${name}）：先运行 node kaiwu.ts deps install ${dirname(fileURLToPath(import.meta.url))}`);
    process.exit(1);
  }
  return hit.path;
}
const controlPlaneEntry = './' + toolingPath('ai-dev-control-plane') + '/tools/control-plane.ts';
const { checkProjectDir } = await import(new URL('./' + toolingPath('project-gate') + '/src/admission.ts', import.meta.url).href) as { checkProjectDir: (dir: string) => GateResult };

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
if (!result.ok) {
  console.error(`失败：${result.errors.length} 项`);
  for (const error of result.errors) console.error('  - ' + error);
  process.exit(1);
}
// 控制面门禁：根 authority-registry.json 与主题 owner 文档必须通过校验，否则产品自身门禁失败。
const controlPlane = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', controlPlaneEntry, '--check', '--root', root], { cwd: root, encoding: 'utf8' });
const registryOutput = `${controlPlane.stdout ?? ''}${controlPlane.stderr ?? ''}`.trim();
if (controlPlane.status !== 0) {
  console.error('失败：控制面登记表校验未通过（authority-registry.json）');
  if (registryOutput) console.error(registryOutput);
  process.exit(1);
}
console.log(`通过：schema=${result.manifestSchema}，消费侧=${result.projectSides.join('+') || '未声明'}，能力副本=${result.assets.length}`);
console.log('通过：控制面登记表校验通过（authority-registry.json）');
process.exit(0);
