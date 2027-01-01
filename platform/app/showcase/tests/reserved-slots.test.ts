import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { validateShellLayout } from '../../../public/contracts/shell-slots/src/index.ts';
import { createVuePreviewFactories, RESERVED_REASON as VUE_REASON } from '../vue/index.ts';

const root = path.resolve(import.meta.dirname, '..');
const platformRoot = path.resolve(root, '../..');

test('资产样例按框架并列：model 中立、react 视图、vue 保留位都在', () => {
  for (const dir of ['model', 'react', 'vue']) {
    assert.ok(fs.existsSync(path.join(root, dir)), `showcase 缺 ${dir} 位`);
  }
  const modelFiles = fs.readdirSync(path.join(root, 'model')).filter((name) => name.endsWith('.ts'));
  for (const name of modelFiles) {
    const source = fs.readFileSync(path.join(root, 'model', name), 'utf8');
    assert.equal(/from ['"][^'"]*react/.test(source), false, `model/${name} 不得依赖渲染框架`);
  }
});

test('Vue 预览渲染适配器是保留位：调用即抛错', () => {
  assert.throws(() => createVuePreviewFactories(), new RegExp(VUE_REASON.slice(0, 16)));
});

test('平台外壳声明的槽位锚点必须在平台绑定与活的示例中落地，契约校验拒绝缺失', () => {
  for (const layout of ['console', 'topnav']) {
    const capsPath = path.join(platformRoot, `frontend/shells/implementations/${layout}/appearance/capabilities.json`);
    const caps = JSON.parse(fs.readFileSync(capsPath, 'utf8')) as Record<string, unknown>;
    const validation = validateShellLayout(caps);
    assert.deepEqual(validation.errors, [], `${layout} 能力声明应通过平台契约校验`);

    const sources = [
      `frontend/shells/implementations/${layout}/src/bindings/react.ts`,
      `frontend/shells/implementations/${layout}/src/bindings/vue.ts`,
      `app/showcase/react/${layout}.ts`,
      // 页头与主内容由共享样例页落锚点，两种外壳都以它作为活样例。
      'app/showcase/react/demo-page.ts',
    ].map((rel) => fs.readFileSync(path.join(platformRoot, rel), 'utf8'));
    const marks = sources.flatMap((source) => [...source.matchAll(/['"]data-kw-slot['"]\s*:\s*['"]([^'"]+)['"]/g)]
      .map((match) => match[1]!.split(/\s+/)));

    const slots = caps.slots as Record<string, { state?: string; binding?: { default?: { anchor?: string } } }>;
    for (const [slotId, slot] of Object.entries(slots)) {
      if (slot.state !== 'provided') continue;
      const anchor = slot.binding?.default?.anchor;
      assert.ok(anchor, `${layout}/${slotId} 缺少 binding.default.anchor`);
      assert.ok(marks.some((tokens) => tokens.includes(anchor!)), `${layout}/${slotId} 的锚点 ${anchor} 未在平台 DOM 落地`);
    }

    const broken = structuredClone(caps) as typeof caps;
    const brokenSlots = broken.slots as Record<string, { binding?: { default?: { anchor?: string } } }>;
    const firstProvided = Object.keys(brokenSlots).find((id) => brokenSlots[id]?.binding?.default !== undefined)!;
    delete brokenSlots[firstProvided]!.binding!.default!.anchor;
    assert.equal(validateShellLayout(broken).ok, false, `${layout} 删除锚点后契约必须拒绝`);
  }
});
