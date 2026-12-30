/** 宿主与运行时的静态契约回归：保护异步重绘恢复、画布遮罩与三态迁移接线。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { decideTriggerHover, decidePointerLeave, decideTriggerClick, decideDismiss } from '../../../primitives/trigger-contract/index.ts';
import { ASSET_ROUTES } from '../../../../app/assets.ts';

const PLATFORM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const RENDER = fs.readFileSync(path.join(PLATFORM, 'app/render.ts'), 'utf8');
// 资产总览宿主接线已并入页面视图与客户端预览组件，不再有页面作用域脚本。
const OVERVIEW = fs.readFileSync(path.join(PLATFORM, 'app/showcase/react/overview.ts'), 'utf8');
const PREVIEWS = fs.readFileSync(path.join(PLATFORM, 'app/clients/react/previews.ts'), 'utf8');
const LOOK = fs.readFileSync(path.join(PLATFORM, 'frontend/components/cascade-dropdown/appearance/look.css'), 'utf8');

test('宿主：总览一级胶囊只改 URL，舞台定位上下文与样式栈消费不变', () => {
  assert.doesNotMatch(OVERVIEW, /ReactCascadeDropdown/, '总览已切换为标准 ReactTabs 胶囊，不再消费级联下拉');
  assert.match(OVERVIEW, /level: 'secondary'/);
  assert.doesNotMatch(RENDER, /kw-tabs__/, '宿主不得覆盖 Tabs 资产内部选择器');
  assert.match(OVERVIEW, /kw:tabs-change/);
  assert.match(PREVIEWS, /navigateOverview/);
  assert.match(RENDER, /\.aw-ov-stage\{position:relative/);
  assert.doesNotMatch(RENDER, /KwCascadeDropdown|CASCADE_DROPDOWN_RUNTIME/, '宿主不得再注入页面级全局运行时');
  assert.doesNotMatch(RENDER, /\.kw-cdrop__trigger\{|\.kw-cdrop__shield\{/, '宿主不得内联资产皮肤选择器');
});

test('皮肤：画布遮罩与 [hidden] 优先级归属资产包，宿主只消费样式栈', () => {
  assert.match(LOOK, /\.kw-cdrop__shield\{position:absolute;inset:0;z-index:19/);
  assert.match(LOOK, /\.kw-cdrop__bar\[hidden\],\.kw-cdrop__back\[hidden\]\{display:none\}/);
  assert.equal(ASSET_ROUTES['/assets/cascade-dropdown.css'], 'components/cascade-dropdown/appearance/look.css');
});

test('绑定：三态迁移、焦点接管与钉住意图由 React 绑定消费平台触发契约', () => {
  const binding = fs.readFileSync(path.join(PLATFORM, 'frontend/components/cascade-dropdown/src/bindings/react.ts'), 'utf8');
  assert.match(binding, /decideTriggerHover\(|decideTriggerClick\(/, '三态迁移只消费平台原语');
  assert.match(binding, /onSelect\?\.\(/, '确认候选项经 onSelect 回调交给宿主');
  assert.equal(typeof decideTriggerClick, 'function');
  assert.equal(typeof decideTriggerHover, 'function');
  assert.equal(typeof decidePointerLeave, 'function');
  assert.equal(typeof decideDismiss, 'function');
  assert.doesNotMatch(RENDER, /window\.KwCascadeDropdown/, '宿主不得再注入页面级级联运行时');
});
