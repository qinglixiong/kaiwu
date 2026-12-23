/**
 * 验收台只读视图核查：部署特性矩阵 v2 与项目特性画像两个视图已进入已构建站点产物。
 * 产物由 I01 derived-project 生成器产出；本测试只读 out/，不重新生成。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../../');
const outDir = path.join(repoRoot, 'projects/console/out');

function readBuilt() {
  const index = fs.readFileSync(path.join(outDir, 'index.html'), 'utf8');
  const chunks = fs.readdirSync(path.join(outDir, 'chunks'))
    .filter((f) => f.endsWith('.js'))
    .map((f) => fs.readFileSync(path.join(outDir, 'chunks', f), 'utf8'))
    .join('\n');
  return index + '\n' + chunks;
}

test('已构建站点含部署特性矩阵与项目特性画像视图', () => {
  const built = readBuilt();
  assert.ok(built.includes('部署特性矩阵'), '缺部署特性矩阵视图');
  assert.ok(built.includes('项目特性画像'), '缺项目特性画像视图');
  assert.ok(built.includes('full-separated'), '矩阵投影缺拓扑 full-separated');
  assert.ok(built.includes('first-public-project'), '画像投影缺首公网形态');
});
