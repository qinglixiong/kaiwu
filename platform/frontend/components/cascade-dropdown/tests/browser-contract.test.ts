/** 宿主与运行时的静态契约回归：保护异步重绘恢复、画布遮罩与三态迁移接线。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { CASCADE_DROPDOWN_RUNTIME } from '../src/runtime.ts';
import { TRIGGER_STATE_MACHINE } from '../../../primitives/trigger-contract/index.ts';

const PLATFORM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const RENDER = fs.readFileSync(path.join(PLATFORM, 'app/render.ts'), 'utf8');
// 资产总览宿主接线已并入页面视图与客户端预览组件，不再有页面作用域脚本。
const OVERVIEW = fs.readFileSync(path.join(PLATFORM, 'app/showcase/overview.ts'), 'utf8');
const PREVIEWS = fs.readFileSync(path.join(PLATFORM, 'app/client/previews.ts'), 'utf8');
const LOOK = fs.readFileSync(path.join(PLATFORM, 'frontend/components/cascade-dropdown/appearance/look.css'), 'utf8');

test('宿主：级联选择只改 URL，舞台定位上下文与样式栈消费不变', () => {
  assert.match(OVERVIEW, /h\(ReactCascadeDropdown, \{/);
  assert.match(OVERVIEW, /kw:cascade-change/);
  assert.match(PREVIEWS, /kw:cascade-change/);
  assert.match(PREVIEWS, /navigateOverview/);
  assert.match(RENDER, /\.aw-ov-stage\{position:relative/);
  assert.doesNotMatch(RENDER, /CASCADE_DROPDOWN_RUNTIME/, '宿主不得再注入页面级全局运行时');
  assert.doesNotMatch(RENDER, /\.kw-cdrop__trigger\{|\.kw-cdrop__shield\{/, '宿主不得内联资产皮肤选择器');
});

test('皮肤：画布遮罩与 [hidden] 优先级归属资产包，宿主只消费样式栈', () => {
  assert.match(LOOK, /\.kw-cdrop__shield\{position:absolute;inset:0;z-index:19/);
  assert.match(LOOK, /\.kw-cdrop__bar\[hidden\],\.kw-cdrop__back\[hidden\]\{display:none\}/);
  assert.match(fs.readFileSync(path.join(PLATFORM, 'app/assets.ts'), 'utf8'), /'\/assets\/cascade-dropdown\.css': 'components\/cascade-dropdown\/appearance\/look\.css'/);
});

test('运行时：内联唯一状态机并接线迁移、焦点接管与钉住意图', () => {
  assert.ok(CASCADE_DROPDOWN_RUNTIME.includes(TRIGGER_STATE_MACHINE), '运行时必须内联平台统一触发契约');
  assert.match(CASCADE_DROPDOWN_RUNTIME, /function\s+decideTriggerClick\(\s*state\s*,\s*level\s*\)/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /\[data-kw-cdrop-host\]/, '运行时按通用宿主作用域定位，不绑死单一宿主');
  assert.doesNotMatch(CASCADE_DROPDOWN_RUNTIME, /\.closest\('\.aw-ov'\)\.querySelector/, '运行时不得只认总览宿主');
  assert.match(CASCADE_DROPDOWN_RUNTIME, /decideTriggerHover\(state, level\)/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /decidePointerLeave\(state\)/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /keyboardIntent/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /focusInside && activeTrigger\.focus/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /window\.__kwCdropIntent/);
  assert.match(CASCADE_DROPDOWN_RUNTIME, /window\.KwCascadeDropdown = /);
});
