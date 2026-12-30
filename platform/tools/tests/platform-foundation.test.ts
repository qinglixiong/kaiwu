/** 平台底座合规回归：把「是否按底座标准消费」变成可检出失败。
 * 防的事故：浮层私藏第二份状态机、语义类私改行几何、样板内联覆盖资产皮肤、顶层原则倒置。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'tests') continue;
      out.push(...walkTs(abs));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      out.push(abs);
    }
  }
  return out;
}



test('统一触发契约唯一实现：所有浮层消费者内联平台原语，不私藏第二份状态机', () => {
  const files = walkTs(path.join(ROOT, 'platform/frontend'));
  const owner = path.join(ROOT, 'platform/frontend/primitives/trigger-contract/src/state-machine.ts');
  const ownerPkg = path.join(ROOT, 'platform/frontend/primitives/trigger-contract');
  const consumers: string[] = [];
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /DROPDOWN_STATE_MACHINE|initialDropdownState/, '不得保留旧的组件私有状态机：' + path.relative(ROOT, file));
    if (file !== owner && !file.endsWith('.d.ts')) {
      assert.doesNotMatch(text, /function\s+decideTriggerClick\s*\(\s*state\b/, '三态迁移定义只能存在于平台原语唯一实现：' + path.relative(ROOT, file));
    }
    const inlineSource = text.includes('${TRIGGER_STATE_MACHINE}');
    const importsContractFunctions = /from\s+'[^']*primitives\/trigger-contract\/(?:index\.ts|contract\.d\.ts)'/.test(text);
    if (/\.decideTriggerClick\(|\bdecideTriggerClick\(/.test(text) && !inlineSource && !importsContractFunctions && !file.startsWith(ownerPkg)) {
      assert.fail('消费触发状态机却未接入平台原语：' + path.relative(ROOT, file));
    }
    if (inlineSource) {
      assert.match(text, /import\s*\{\s*TRIGGER_STATE_MACHINE\s*\}/, '内联平台状态机必须来自契约 import：' + path.relative(ROOT, file));
      consumers.push(path.relative(ROOT, file));
    }
  }
  assert.equal(consumers.length, 0, '平台已无页面级字符串运行时，触发状态机只经公开绑定消费：' + consumers.join(', '));
});


test('包间协作纪律：跨包只走公开契约或公开入口，不 import 另一个包的 src/ 私有实现', () => {
  const frontend = path.join(ROOT, 'platform/frontend');
  const pkgRoot = (file: string): string => {
    let dir = path.dirname(file);
    while (dir !== path.dirname(dir)) {
      if (fs.existsSync(path.join(dir, '.capability.json'))) return dir;
      dir = path.dirname(dir);
    }
    return path.dirname(file);
  };
  const offenders: string[] = [];
  for (const file of walkTs(frontend)) {
    if (!file.includes(`${path.sep}src${path.sep}`)) continue;
    const ownRoot = pkgRoot(file);
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(/from\s+'(\.[^']+)'/g)) {
      const resolved = path.resolve(path.dirname(file), match[1]!);
      if (pkgRoot(resolved) === ownRoot) continue;
      const rel = match[1]!;
      const publiclyAllowed = /(?:contract\.d\.ts|index\.ts|\/index\.ts)$/.test(rel);
      if (!publiclyAllowed) offenders.push(`${path.relative(ROOT, file)} -> ${rel}`);
    }
  }
  assert.deepEqual(offenders, [], '跨包导入只能指向公开契约或公开入口：\n' + offenders.join('\n'));
});

test('样板消费纪律：宿主只消费资产皮肤，不内联覆盖资产选择器', async () => {
  const render = read('platform/app/render.ts');
  for (const selector of ['.kw-cdrop__', '.kw-tabs__', '.kw-row{', '.kw-button']) {
    assert.equal(render.includes(selector), false, `宿主不得内联资产皮肤选择器 ${selector}`);
  }
  // 断言对外可观测的路由表与加载顺序，不匹配源码里的写法：写法（单表/双表/生成）可以变，路由不能变。
  const { ASSET_ROUTES, ASSET_STYLESHEETS } = await import('../../app/assets.ts');
  const expected: Record<string, string> = {
    '/assets/cascade-dropdown.css': 'components/cascade-dropdown/appearance/look.css',
    '/assets/tabs.css': 'components/tabs/appearance/look.css',
  };
  for (const [url, file] of Object.entries(expected)) {
    assert.equal(ASSET_ROUTES[url], file, `资产路由不对：${url}`);
    assert.ok(ASSET_STYLESHEETS.includes(url), `公共样式栈必须带 ${url}`);
    assert.ok(fs.existsSync(path.join(ROOT, 'platform/frontend', file)), `登记文件不存在：${file}`);
  }
});
