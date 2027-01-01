/**
 * 状态栏的硬下限：22px。
 *
 * 22 不是估的，是从真实外壳量出来的——VS Code 的状态栏轨道就是 22，里面 12px 字号、18.6 行高居中后
 * 上下各余约 1.7px，文字与图标不裁、键盘焦点轮廓不出容器、不靠负 margin 补偿（见提交里的量测记录）。
 * 这里把「22 成立、21 不成立、24 及以上照旧」钉住，避免以后有人凭感觉再把下限抬回 24 或压到 20。
 */

import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

const { partitionLayoutOf, evaluateSlots } = await import('../src/index.ts');
const { presentationChoiceFor, presentationFor } = await import('../../../../../public/contracts/shell-slots/src/index.ts');

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

describe('状态栏下限：22 成立，21 不成立', () => {
  it('22 高、宽度够时就是就地状态栏，不是收成入口', () => {
    const choice = presentationChoiceFor('footer', 'row', { width: 1440, height: 22 });
    assert.equal(choice.resolution.presentation, 'status-bar');
    assert.equal(choice.resolution.mount, 'inline');
    assert.deepEqual(choice.violations, [], '22 是实测下限，不该有任何尺寸违约');
    assert.equal(choice.infeasible, false, '22 是实测下限，不该被判不可承载');
  });

  it('再少 1px 就不成立：22 是精确下限，不是随便取的值', () => {
    const tight = presentationChoiceFor('footer', 'row', { width: 1440, height: 21 });
    assert.notEqual(tight.resolution.presentation, 'status-bar', '21 高的条放不下状态栏，必须换样子');
  });

  it('24 及以上的容器不受影响：矮的能装，高的照旧', () => {
    for (const height of [24, 28, 56]) {
      assert.equal(presentationFor('footer', 'row', { width: 1440, height }).presentation, 'status-bar', `${height} 高应仍是状态栏`);
    }
  });

  it('全量资产：没有任何底部状态栏被判成装不下', () => {
    const unhostable: string[] = [];
    for (const family of readdirSync(FORMS_DIR, { withFileTypes: true }).filter((entry) => entry.isDirectory() && existsSync(path.join(FORMS_DIR, entry.name, 'form.json')))) {
      const dir = path.join(FORMS_DIR, family.name);
      const algorithms = readdirSync(path.join(dir, 'layouts')).filter((name) => name.endsWith('.json')).map((name) => JSON.parse(readFileSync(path.join(dir, 'layouts', name), 'utf8')) as { id: string });
      const layout = partitionLayoutOf(JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as unknown, algorithms);
      for (const algorithm of algorithms) {
        for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
          for (const evaluation of evaluateSlots(layout, breakpoint, algorithm.id)) {
            if (evaluation.slot === 'footer' && evaluation.outcome.kind !== 'chosen') unhostable.push(`${family.name}/${algorithm.id}/${breakpoint}`);
          }
        }
      }
    }
    assert.deepEqual(unhostable, [], `还有底部状态栏装不下：${unhostable.slice(0, 5).join('；')}`);
  });
});
