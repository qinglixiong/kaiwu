/**
 * Profile 外置的零行为变化门禁：同一 kind + 同一固定输入，生成结果必须与
 * `fixtures/profile-baseline.json` 逐文件字节一致。
 *
 * 归一化只允许两处，因为它们每次生成必然不同、与生成逻辑无关：
 *   - `kaiwu.project.json` 的 `metadata["kaiwu.product"].templateProvenance.generatedAt`（写入时刻）
 *   - `project-context.json` 的 `updatedAt`（与 generatedAt 同一次生成的写入时刻）
 *   - 生成时随机分配的 projectId（出现在 Manifest 与 project-context 等文本产物里）
 * 除此以外任何字节变化都会让测试失败。
 *
 * 基线取自 Profile 外置改造之前的真实生成结果，不是改造之后补录的。
 * 正常改模板会让本测试失败——这是预期行为：改模板必须在同一 PR 更新基线并说明原因。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateUuidV7 } from '../../public/contracts/project-model/src/index.ts';
import { createProduct } from '../create-product.ts';

interface BaselineEntry {
  readonly templateId: string;
  readonly templateVersion: string;
  readonly files: Record<string, string>;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const baseline = JSON.parse(
  await readFile(path.join(here, 'fixtures', 'profile-baseline.json'), 'utf8'),
) as Record<string, BaselineEntry>;

const GENERATED_AT = /("generatedAt": ")[^"]*(")/;
const UPDATED_AT = /("updatedAt": ")[^"]*(")/;
const MANIFEST = 'kaiwu.project.json';
const CONTEXT = 'project-context.json';
const TEXT_EXTENSIONS = new Set(['.md', '.tpl', '.json', '.ts', '.mjs', '.html', '.css', '.yml', '.yaml', '.txt']);
/**
 * 运行时分发产物不是模板产物：`deps/` 与 `kaiwu.deps.lock.json` 由 runtime-bundle 按平台版本现场生成，
 * 正确性由 `runtime-bundle.test.ts` 与 `platform-deps.test.ts` 守。若纳入本基线，任何平台资产变化
 * 都会让模板基线变红，把「模板没变」和「平台变了」混成一个信号。
 */
const RUNTIME_LAYER = /^(deps(\/|$)|kaiwu\.deps\.lock\.json$)/;

async function listFiles(directory: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (RUNTIME_LAYER.test(relative)) continue;
    if (entry.isDirectory()) files.push(...await listFiles(path.join(directory, entry.name), relative));
    else if (entry.isFile()) files.push(relative);
    else throw new Error(`生成物包含非普通文件：${relative}`);
  }
  return files.sort();
}

/**
 * `package.json` 的 `imports` 是平台派生值：入口镜像由运行时包自身 exports 现场生成
 * （`platform/tools/platform-deps.ts`），平台每加一个导出就会改写所有产品的 imports。
 * 那是平台演进，不是模板改动，正确性由 `platform-deps.test.ts` / `runtime-bundle.test.ts` 守；
 * 本基线只守模板自己写的字节，因此比较前把 `imports` 去掉。
 */
function normalizePackageJson(text: string): string {
  const pkg = JSON.parse(text) as Record<string, unknown>;
  delete pkg.imports;
  return `${JSON.stringify(pkg, null, 2)}\n`;
}

function normalize(raw: Buffer, relative: string, projectId: string): Buffer {
  if (!TEXT_EXTENSIONS.has(path.extname(relative))) return raw;
  let text = raw.toString('utf8').split(projectId).join('<projectId>');
  if (relative === MANIFEST) text = text.replace(GENERATED_AT, '$1<generatedAt>$2');
  if (relative === CONTEXT) text = text.replace(UPDATED_AT, '$1<updatedAt>$2');
  if (relative === 'package.json') text = normalizePackageJson(text);
  return Buffer.from(text, 'utf8');
}

for (const [kind, entry] of Object.entries(baseline)) {
  test(`生成行为与基线逐字节一致：${kind}`, async () => {
    const parent = await mkdtemp(path.join(tmpdir(), `kaiwu-baseline-${kind}-`));
    try {
      const out = path.join(parent, 'product');
      const projectId = generateUuidV7();
      const result = await createProduct({
        id: `baseline-${kind}`,
        title: `Baseline ${kind}`,
        out,
        kind,
        projectId,
      });
      assert.equal(result.templateId, entry.templateId);
      assert.equal(result.templateVersion, entry.templateVersion);

      const actualFiles = await listFiles(out);
      assert.deepEqual(actualFiles, Object.keys(entry.files).sort(), `${kind}：文件路径集合必须完全一致`);

      const mismatched: string[] = [];
      for (const relative of actualFiles) {
        const bytes = normalize(await readFile(path.join(out, relative)), relative, projectId);
        const digest = createHash('sha256').update(bytes).digest('hex');
        if (digest !== entry.files[relative]) mismatched.push(relative);
      }
      assert.deepEqual(mismatched, [], `${kind}：这些文件的 SHA-256 与基线不一致`);

      // 归一化不得掩盖真实差异：Manifest 里 projectId 必须已被真正渲染，generatedAt 只有一处。
      const manifestText = await readFile(path.join(out, MANIFEST), 'utf8');
      assert.equal(manifestText.includes(projectId), true, '生成物必须使用本次分配的 projectId');
      assert.match(manifestText, /"generatedAt": "\d{4}-\d{2}-\d{2}T/);
      assert.equal((manifestText.match(/"generatedAt":/g) ?? []).length, 1, 'Manifest 只应有一处 generatedAt');
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });
}
