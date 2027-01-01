/**
 * 能力契约：形态声明「能兑现什么」，应用声明「必须保住什么」，授权声明「允许丢什么、退到哪」。
 *
 * 这里锁五件事：默认不校验（零漂移）、平台能力真的当资格过滤、应用自定义能力登记不等于覆盖、
 * 授权只能放行指定目标且必须记下放弃的能力、静态校验挡住不合法的声明。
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

const { partitionLayoutOf, evaluateSlots, presentedOf } = await import('../src/index.ts');
const { validateSlotCapabilities, SHELL_SLOT_PRESENTATIONS } = await import('../../../../../public/contracts/shell-slots/src/index.ts');
type ProjectProfile = import('../../../../../public/contracts/shell-slots/src/index.ts').ShellProjectProfile;

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

function families(): string[] {
  return readdirSync(FORMS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(FORMS_DIR, entry.name, 'form.json')))
    .map((entry) => entry.name);
}

function layoutOf(family: string) {
  const dir = path.join(FORMS_DIR, family);
  const algorithms = readdirSync(path.join(dir, 'layouts'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(path.join(dir, 'layouts', name), 'utf8')) as Record<string, unknown>);
  return { layout: partitionLayoutOf(JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as unknown, algorithms), algorithms };
}

function ids(family: string): string[] {
  return readdirSync(path.join(FORMS_DIR, family, 'layouts'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => (JSON.parse(readFileSync(path.join(FORMS_DIR, family, 'layouts', name), 'utf8')) as { id: string }).id);
}

describe('能力契约：形态能兑现的、应用要保住的、授权允许丢的', () => {
  it('应用不声明能力要求时，29 档 × 三断点的结论与不传要求逐项相同', () => {
    for (const family of families()) {
      const { layout } = layoutOf(family);
      for (const algorithm of ids(family)) {
        for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
          assert.deepEqual(
            evaluateSlots(layout, breakpoint, algorithm, {}),
            evaluateSlots(layout, breakpoint, algorithm),
            `${family}/${algorithm}/${breakpoint} 传空要求后结论变了`,
          );
        }
      }
    }
  });

  it('要求多级导航时，232 侧栏仍给完整树，48 图标轨被排除且不是静默降级', () => {
    const { layout: five } = layoutOf('region-5');
    const nav = evaluateSlots(five, 'desktop', 'standard', {
      'primary-nav': { requires: ['interaction.navigation.multi-level'] },
    }).find((item) => item.slot === 'primary-nav');
    assert.equal(nav?.outcome.kind === 'infeasible' ? undefined : nav?.outcome.presentation, 'nav-tree', '232 侧栏能兑现多级，应选完整树');

    // 48 宽图标轨装得下，但兑现不了多级——能力先于空间，所以不许因为「放得下」就选它。
    // 合法出路只有「收进承载位、打开仍是完整树」，这才是能力没丢的空间降级。
    const { layout: three } = layoutOf('region-3');
    const rail = evaluateSlots(three, 'desktop', 'vs-code', { 'primary-nav': { requires: ['interaction.navigation.multi-level'] } })
      .find((item) => item.slot === 'primary-nav');
    assert.notEqual(rail?.outcome.kind === 'infeasible' ? undefined : rail?.outcome.presentation, 'nav-rail', '装得下但丢能力的形态不能被选中');
    // 48 宽的图标轨放不下 168 深的树：现在如实报「用了真实声明的 nav-tree、但差宽」，
    // 不再像以前那样把它伪造成「收成入口 + popover」——那个承载方式契约里没有、渲染层也没实现。
    assert.equal(rail?.outcome.kind === 'infeasible' ? undefined : rail?.outcome.presentation, 'nav-tree');
    assert.equal(rail?.outcome.kind, 'forced');
    assert.deepEqual(rail?.outcome.kind === 'forced' ? rail.outcome.violations.map((item) => [item.field, item.required, item.available]) : [], [['minWidth', 168, 48]]);
    assert.equal(presentedOf(rail!)?.mount, 'inline', '挂载方式只从形态声明读，不许求值另写');

    // 一个形态都兑现不了、也没有授权时，必须当场报错，不许静默装配。
    assert.throws(
      () => evaluateSlots(three, 'desktop', 'vs-code', { 'primary-nav': { requires: ['app.example.none.offered'] } }),
      /app\.example\.none\.offered/,
      '没有任何形态兑现、也没有授权，必须报错',
    );
  });

  it('授权降级只能退到指定形态，并记下放弃了哪项能力', () => {
    const { layout } = layoutOf('region-3');
    const nav = evaluateSlots(layout, 'desktop', 'vs-code', {
      'primary-nav': {
        requires: ['interaction.navigation.multi-level'],
        allow: [{ capability: 'interaction.navigation.multi-level', to: 'nav-rail' }],
      },
    }).find((item) => item.slot === 'primary-nav');
    assert.equal(nav?.outcome.kind === 'infeasible' ? undefined : nav?.outcome.presentation, 'nav-rail');
    assert.deepEqual(nav?.granted?.map((grant) => [grant.capability, grant.to]), [
      ['interaction.navigation.multi-level', 'nav-rail'],
    ], '降级结论必须写清放弃了什么、依据哪条授权');
  });

  it('应用自定义能力：登记过不等于形态提供了，缺了照样排除', () => {
    const { layout } = layoutOf('region-5');
    const unregistered: ProjectProfile = { layout: 'region-5', pages: [], slotCapabilities: { 'primary-nav': { requires: ['app.example.workflow.drag-approval'] } } };
    assert.equal(validateSlotCapabilities(unregistered).ok, false, '没登记过的 app.* 不能直接用');
    const registered: ProjectProfile = { ...unregistered, capabilities: ['app.example.workflow.drag-approval'] };
    assert.equal(validateSlotCapabilities(registered).ok, true, '登记之后标识合法');
    assert.throws(
      () => evaluateSlots(layout, 'desktop', 'standard', { 'primary-nav': { requires: ['app.example.workflow.drag-approval'] } }),
      /app\.example\.workflow\.drag-approval/,
      '没有任何形态声明提供它，就必须报「兑现不了」，不能被登记糊过去',
    );
  });

  it('静态校验挡住不合法的声明：授权目标不存在、一条能力两个出口、应用重定义平台能力', () => {
    const bad: ProjectProfile = {
      layout: 'region-5',
      pages: [],
      capabilities: ['interaction.theme.toggle'],
      slotCapabilities: {
        'primary-nav': {
          allow: [
            { capability: 'interaction.navigation.multi-level', to: 'not-a-form' },
            { capability: 'interaction.navigation.multi-level', to: 'nav-rail' },
          ],
        },
      },
    };
    const errors = validateSlotCapabilities(bad).errors.join('\n');
    assert.match(errors, /not-a-form 不是这个槽位的形态/);
    assert.match(errors, /一条能力只许有一个授权出口/);
    assert.match(errors, /必须以 app\. 开头/);
  });

  it('形态声明的能力必须是平台词汇或已登记的 app.*：没有凭空造的能力', () => {
    const platform = new Set(['interaction.navigation.enter', 'interaction.navigation.multi-level', 'interaction.navigation.multi-select', 'interaction.navigation.drag-reorder', 'interaction.tabs.multi-open', 'interaction.tabs.reorder', 'interaction.overlay.pin', 'interaction.keyboard.shortcuts', 'interaction.motion.reduced', 'interaction.theme.toggle', 'interaction.settings.enter']);
    for (const [slot, definitions] of Object.entries(SHELL_SLOT_PRESENTATIONS)) {
      for (const definition of definitions) {
        for (const capability of definition.provides ?? []) {
          assert.ok(platform.has(capability) || capability.startsWith('app.'), `${slot}/${definition.id} 声明了不存在的 ${capability}`);
        }
      }
    }
  });
});
