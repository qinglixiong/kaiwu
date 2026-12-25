// I03 主题切换轻量 smoke（纯 Node，无浏览器/像素依赖）
// 守门范围（规范正本 A10/docs/令牌与主题规范.md、ADR-0051）：
//  1. 共享 resolver 解析全部 context：6 个 context、角色集合同构（102 角色）；
//  2. 生成物 themes/<id>-<mode>.css 6 个 chunk 存在，选择器仅为 [data-brand="<id>"] 与
//     [data-brand="<id>"][data-theme="dark"]，不存在第二套主题路径；
//  3. C05 宿主 SSR 根节点三个属性走单一路径，且不出现 data-appearance。
//     （原 3/4 条校验派生静态站产物与派生壳 shell.js，随 ADR-0066 退役删除）
// 说明：页面级像素截图视觉回归（重型视觉回归设施）尚未建设，见技术债台账 TD-0013；
//       当前替代信号＝DOM/类名、壳契约几何对账、明暗对比度、本分片 smoke。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveAll, listThemes } from '../../../delivery/I01_build/generators/tokens/resolver.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const A10 = path.join(platformRoot, 'design-system/A10_design_system');
const themeChunkDir = path.join(A10, 'tokens/generated/themes');
const hostRoot = path.join(platformRoot, 'host/C05_composition_root/src/app/server-http.mjs');

const MODE_EXPECTED = 102;

test('resolver：6 个 context 解析成功，角色集合同构', () => {
  const contexts = resolveAll();
  const themes = listThemes();
  assert.equal(contexts.length, themes.length * 2, 'context 数必须等于主题数×2（light/dark）');
  const roleSets = contexts.map((c) => [...c.roles.keys()].sort());
  const base = roleSets[0];
  for (const set of roleSets) assert.deepEqual(set, base, '各 context 角色集合必须同构');
  assert.equal(base.length, MODE_EXPECTED, `角色数应为 ${MODE_EXPECTED}`);
  for (const c of contexts) {
    assert.ok(themes.includes(c.theme), `主题 ${c.theme} 已登记`);
    assert.ok(['light', 'dark'].includes(c.mode), `模式 ${c.mode} 合法`);
  }
});

test('主题分片 chunk：6 个存在，选择器仅允许品牌作用域', () => {
  const themes = listThemes();
  for (const id of themes) {
    for (const mode of ['light', 'dark']) {
      const file = path.join(themeChunkDir, `${id}-${mode}.css`);
      assert.ok(fs.existsSync(file), `分片产物缺失：${path.basename(file)}`);
      const css = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const selectorRe = /([^{}]+)\{/g;
      let m;
      while ((m = selectorRe.exec(css))) {
        const selectors = m[1].split(',').map((s) => s.trim()).filter(Boolean);
        for (const sel of selectors) {
          const allowed = mode === 'dark'
            ? `[data-brand="${id}"][data-theme="dark"]`
            : `[data-brand="${id}"]`;
          assert.equal(sel, allowed, `分片 ${id}-${mode} 出现越界选择器：${sel}`);
        }
      }
    }
  }
});



test('C05 宿主 SSR：三属性单一路径，无 data-appearance', () => {
  const src = fs.readFileSync(hostRoot, 'utf8');
  assert.doesNotMatch(src, /data-appearance/);
  const rootTemplate = src.match(/<html[^>]*data-shell=[^>]*>/);
  assert.ok(rootTemplate, '宿主根模板未找到 data-shell');
  assert.match(rootTemplate[0], /data-brand=/);
  assert.match(rootTemplate[0], /data-theme=/);
});
