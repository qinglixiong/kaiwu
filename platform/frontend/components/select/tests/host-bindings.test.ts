import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { toReactSelectNode, createReactSelectBinding } from '../src/bindings/react.ts';
import type { ReactSelectApi } from '../src/bindings/react.ts';
import { toVueSelectNode, createVueSelectBinding } from '../src/bindings/vue.ts';
import type { VueSelectApi } from '../src/bindings/vue.ts';
import { SELECT_HOST_SCENARIOS } from '../conformance/vectors.ts';
import type { HostObservation } from '../conformance/vectors.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REQUIRE_BROWSER = process.env['KAIWU_REQUIRE_BROWSER'] === '1';

interface Rendered {
  tag?: unknown;
  props?: Record<string, unknown>;
  kids?: unknown[];
}

describe('S06 绑定适配器的纯翻译/注入边界（fake host API）', () => {
  it('React 翻译：DOM 事件名、class/for 映射与 key 透传', () => {
    const React: ReactSelectApi = {
      createElement: (tag, props, ...children) => ({ tag, props, kids: children }),
    };
    const tree = toReactSelectNode(React, {
      tag: 'button',
      props: { class: 'select__field', for: 'x', onClick: () => {}, onKeydown: () => {}, 'aria-label': '选择' },
      children: ['A'],
    }, 2) as Rendered;
    assert.equal(tree.tag, 'button');
    assert.equal(tree.props?.['className'], 'select__field');
    assert.equal(tree.props?.['htmlFor'], 'x');
    assert.equal(typeof tree.props?.['onClick'], 'function');
    assert.equal(typeof tree.props?.['onKeyDown'], 'function');
    assert.equal(tree.props?.['key'], 2);
    assert.equal(tree.props?.['aria-label'], '选择');
    assert.deepEqual(tree.kids, ['A']);
    assert.throws(() => createReactSelectBinding({ createElement: () => null }), /useRef/);
  });

  it('Vue 翻译：保留 Vue h 可识别的属性与事件', () => {
    const calls: Array<{ tag: unknown; props: Record<string, unknown>; kids: unknown }> = [];
    const Vue: VueSelectApi = {
      h: (tag, props, children) => {
        calls.push({ tag, props, kids: children });
        return { tag, props, kids: children } as never;
      },
    };
    const tree = toVueSelectNode(Vue, {
      tag: 'button',
      props: { class: 'select__field', for: 'x', onClick: () => {}, onKeydown: () => {}, 'aria-label': '选择' },
      children: ['A'],
    }) as Rendered;
    assert.equal(tree.tag, 'button');
    const first = calls[0];
    assert.ok(first, '应调用一次 Vue h');
    assert.equal(first.props['class'], 'select__field');
    assert.equal(typeof first.props['onClick'], 'function');
    assert.equal(typeof first.props['onKeydown'], 'function');
    assert.equal(first.props['aria-label'], '选择');
    assert.throws(() => createVueSelectBinding({ h: () => null }), /defineComponent/);
  });
});

async function launchBrowser(): Promise<import('playwright').Browser | null> {
  try {
    const playwright = await import('playwright');
    for (const options of [{}, { channel: 'chrome' }] as const) {
      try {
        return await playwright.chromium.launch(options as never);
      } catch {
        // 尝试下一档浏览器
      }
    }
  } catch {
    return null;
  }
  return null;
}

describe('S06 React/Vue 真实宿主 conformance（Playwright）', () => {
  it('同一组宿主向量在 React 与 Vue 真实 DOM 中通过，控制台零未捕获错误', async (t) => {
    const esbuild = await import('esbuild').catch(() => null);
    if (!esbuild) {
      if (REQUIRE_BROWSER) assert.fail('缺少 esbuild，无法构建真实宿主夹具');
      t.skip('未安装 esbuild，跳过真实宿主验收');
      return;
    }
    const browser = await launchBrowser();
    if (!browser) {
      if (REQUIRE_BROWSER) assert.fail('缺少可用 Chromium/Chrome，无法执行真实宿主验收');
      t.skip('本机没有可用 Chromium/Chrome，真实宿主验收需在有浏览器的环境按需跑 npm run evidence');
      return;
    }
    try {
      const bundled = await esbuild.build({
        entryPoints: [path.join(HERE, 'host-harness.ts')],
        bundle: true,
        format: 'iife',
        platform: 'browser',
        target: 'chrome120',
        write: false,
        logLevel: 'silent',
        define: { 'process.env.NODE_ENV': '"production"' },
      });
      const code = bundled.outputFiles[0]?.text;
      assert.ok(code && code.length > 0, 'esbuild 应产出宿主夹具脚本');

      const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on('pageerror', (error) => pageErrors.push(error.message));
      page.on('console', (message) => { if (message.type() === 'error') pageErrors.push(message.text()); });
      await page.setContent('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>select hosts</title></head><body><div id="react-root"></div><div id="vue-root"></div></body></html>');
      await page.addScriptTag({ content: code });

      const harness = (fn: string, ...args: unknown[]): Promise<unknown> => page.evaluate(
        ({ fn: name, args: params }) => {
          const api = (globalThis as unknown as { __KAIWU_SELECT_HARNESS__: Record<string, (...a: unknown[]) => unknown> }).__KAIWU_SELECT_HARNESS__;
          return api[name]?.(...params);
        },
        { fn, args },
      );

      async function readObservation(framework: 'react' | 'vue', initialOptions: readonly { value: string | number }[]): Promise<HostObservation> {
        const raw = await page.evaluate(({ fw }) => {
          const api = (globalThis as unknown as { __KAIWU_SELECT_HARNESS__: { getLog: (f: string) => unknown[]; clearLog: (f: string) => void } }).__KAIWU_SELECT_HARNESS__;
          const container = document.getElementById(`${fw}-root`);
          const root = container?.querySelector('.select') ?? null;
          const log = api.getLog(fw);
          api.clearLog(fw);
          if (!root) {
            return { mounted: false, open: false, valueRaw: null, activeIndex: -1, selectedLabel: null, log };
          }
          const button = root.querySelector('[role="combobox"]');
          const open = button?.getAttribute('aria-expanded') === 'true';
          const valueRaw = root.getAttribute('data-value');
          const activeIndex = Number(root.getAttribute('data-active-index') ?? '-1');
          const selected = root.querySelector('[role="option"][aria-selected="true"]');
          const selectedLabel = selected ? (selected.textContent ?? '').trim() : null;
          return { mounted: true, open, valueRaw, activeIndex, selectedLabel, log };
        }, { fw: framework });
        const value = raw.valueRaw === null ? undefined : (initialOptions.find((o) => String(o.value) === raw.valueRaw)?.value ?? raw.valueRaw);
        return {
          mounted: raw.mounted,
          open: raw.open,
          value,
          activeIndex: raw.activeIndex,
          selectedLabel: raw.selectedLabel,
          effects: raw.log as HostObservation['effects'],
        };
      }

      const containerSelector = (framework: 'react' | 'vue'): string => `#${framework}-root`;

      for (const framework of ['react', 'vue'] as const) {
        for (const scenario of SELECT_HOST_SCENARIOS) {
          await harness('mount', framework, scenario.props);
          await page.waitForSelector(`${containerSelector(framework)} .select`, { timeout: 5000 });
          await page.waitForTimeout(40);
          let currentOptions = [...scenario.props.options];
          // 清理挂载本身不应产生 effect
          await harness('clearLog', framework);
          for (const [stepIndex, entry] of scenario.steps.entries()) {
            const op = entry.op;
            if (op.type === 'click-trigger') {
              const trigger = page.locator(`${containerSelector(framework)} .select [role="combobox"]`).first();
              try {
                await trigger.click({ force: true, timeout: 5000 });
              } catch {
                await trigger.evaluate((el) => (el as HTMLElement).click());
              }
            } else if (op.type === 'click-option') {
              const option = page.locator(`${containerSelector(framework)} .select [role="option"]`).nth(op.index);
              await option.click({ timeout: 5000 });
            } else if (op.type === 'key') {
              const trigger = page.locator(`${containerSelector(framework)} .select [role="combobox"]`).first();
              await trigger.focus().catch(() => {});
              await page.keyboard.press(op.key === ' ' ? 'Space' : op.key);
            } else if (op.type === 'set-props') {
              const patch = { ...op.patch };
              if (patch.options) currentOptions = [...patch.options];
              await harness('setProps', framework, patch);
              await page.waitForTimeout(60);
            } else if (op.type === 'unmount') {
              await harness('unmount', framework);
              await page.waitForTimeout(20);
            } else if (op.type === 'remount') {
              await harness('mount', framework, scenario.props);
              await page.waitForSelector(`${containerSelector(framework)} .select`, { timeout: 5000 });
              await page.waitForTimeout(40);
              currentOptions = [...scenario.props.options];
              await harness('clearLog', framework);
            }
            await page.waitForTimeout(10);
            const actual = await readObservation(framework, currentOptions);
            assert.deepEqual(
              actual,
              entry.expected,
              `${framework}/${scenario.id}/step-${stepIndex + 1} (${op.type})`,
            );
          }
          await harness('unmount', framework);
          await harness('unmount', framework);
        }
      }

      // 宿主真实 DOM 的无障碍可观察语义：label 关联、可访问名称
      for (const framework of ['react', 'vue'] as const) {
        await harness('mount', framework, {
          id: `${framework}-tenant`,
          label: '租户',
          options: [{ value: 'a', label: '租户 A' }, { value: 'b', label: '租户 B' }],
        });
        await page.waitForTimeout(20);
        const a11y = await page.evaluate(({ fw }) => {
          const container = document.getElementById(`${fw}-root`);
          const label = container?.querySelector('label.select__label');
          const button = container?.querySelector('[role="combobox"]');
          return {
            labelFor: label?.getAttribute('for') ?? null,
            buttonId: button?.id ?? null,
            ariaLabel: button?.getAttribute('aria-label') ?? null,
          };
        }, { fw: framework });
        assert.equal(a11y.labelFor, `${framework}-tenant`);
        assert.equal(a11y.buttonId, `${framework}-tenant`);
        assert.equal(a11y.ariaLabel, '租户');
        await harness('unmount', framework);
      }

      assert.deepEqual(pageErrors, [], `浏览器出现错误：${pageErrors.join(' | ')}`);
      await context.close();
      await browser.close();
    } catch (error) {
      await browser.close().catch(() => {});
      throw error;
    }
  });
});