/**
 * 客户端测量态：宽度怎么进快照、档位怎么随它变。
 *
 * 这里不碰浏览器：`setViewportWidth` 是观察器回调的唯一出口，所以用纯 Node 就能把
 * 「首帧同步量到 / 未测量 / 缩小零延迟 / 放大迟滞 / 隐藏后重新测量 / 多实例互不影响」逐条钉死。
 */

import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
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

const { ShellClientController } = await import('../shell-controller.ts');
const { partitionLayoutOf, algorithmOfLayout } = await import('../../../frontend/shells/implementations/partition/src/declaration.ts');
const { breakpointResolverFor } = await import('../../../frontend/shells/implementations/partition/src/index.ts');

const FORMS = path.resolve(import.meta.dirname, '../../../frontend/shells/forms');

function resolver(): (width: number, current: 'desktop' | 'tablet' | 'mobile' | null) => 'desktop' | 'tablet' | 'mobile' {
  const dir = path.join(FORMS, 'region-4');
  const layout = partitionLayoutOf(
    JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as unknown,
    readdirSync(path.join(dir, 'layouts'))
      .filter((name) => name.endsWith('.json'))
      .map((name) => JSON.parse(readFileSync(path.join(dir, 'layouts', name), 'utf8')) as unknown),
  );
  return breakpointResolverFor(layout, algorithmOfLayout(layout, 'atlassian'));
}

const payload = {
  layout: 'atlassian',
  model: {},
  iconNames: {},
  boot: { route: '/', title: '测试' },
  route: '/',
} as never;

function controllerFor(initialWidth: number | null, withoutResolver = false) {
  const base = { payload, runtime: { pages: {}, overlays: {} }, initialDark: false, initialWidth };
  return new ShellClientController((withoutResolver ? base : { ...base, resolveBreakpoint: resolver() }) as never);
}

describe('首帧与未测量态', () => {
  it('首帧同步量到宽：直接就是正确档，不出现 desktop 中间态', () => {
    const snapshot = controllerFor(700).getSnapshot();
    assert.equal(snapshot.viewport.width, 700);
    assert.equal(snapshot.viewport.breakpoint, 'mobile', 'atlassian 要 960，700 就是单列，不需要等观察器');
  });

  it('量不到就是 null，绝不伪造 desktop', () => {
    for (const width of [null, 0, -1, Number.NaN]) {
      const snapshot = controllerFor(width as never).getSnapshot();
      assert.equal(snapshot.viewport.width, null, `${String(width)} 应当算未测量`);
      assert.equal(snapshot.viewport.breakpoint, null);
    }
  });

  it('没配换算器的外壳（console/topnav）不给档位', () => {
    const snapshot = controllerFor(1200, true).getSnapshot();
    assert.equal(snapshot.viewport.width, 1200);
    assert.equal(snapshot.viewport.breakpoint, null, '没有断点概念的外壳不该凭空得到 desktop');
  });
});

describe('宽度驱动档位', () => {
  it('缩小零延迟', () => {
    const controller = controllerFor(1200);
    assert.equal(controller.getSnapshot().viewport.breakpoint, 'desktop');
    controller.setViewportWidth(950);
    assert.equal(controller.getSnapshot().viewport.breakpoint, 'mobile');
  });

  it('放大要越过最小宽 + 迟滞带', () => {
    const controller = controllerFor(950);
    controller.setViewportWidth(975);
    assert.equal(controller.getSnapshot().viewport.breakpoint, 'mobile', '975 还在 960+20 以内');
    controller.setViewportWidth(980);
    assert.equal(controller.getSnapshot().viewport.breakpoint, 'desktop');
  });

  it('宽没变就不通知订阅者', () => {
    const controller = controllerFor(1200);
    let calls = 0;
    const off = controller.subscribe(() => { calls += 1; });
    controller.setViewportWidth(1200);
    controller.setViewportWidth(1200.5);
    controller.setViewportWidth(1200);
    off();
    assert.equal(calls, 2, '1200→1200 不通知；1200.5 变了；回到 1200 又变一次');
  });

  it('隐藏（宽 0）退回未测量，重新出现按新宽度重判、不继承迟滞', () => {
    const controller = controllerFor(950);
    assert.equal(controller.getSnapshot().viewport.breakpoint, 'mobile');
    controller.setViewportWidth(0);
    assert.equal(controller.getSnapshot().viewport.width, null);
    assert.equal(controller.getSnapshot().viewport.breakpoint, null);
    // 迟滞带内（975）重新出现：因为中间经过了未测量，这里直接硬判定
    controller.setViewportWidth(975);
    assert.equal(controller.getSnapshot().viewport.breakpoint, 'desktop', '重新测量不该被隐藏前的迟滞拖住');
  });

  it('两个实例互不影响', () => {
    const wide = controllerFor(1200);
    const narrow = controllerFor(700);
    assert.equal(wide.getSnapshot().viewport.breakpoint, 'desktop');
    assert.equal(narrow.getSnapshot().viewport.breakpoint, 'mobile');
    wide.setViewportWidth(700);
    assert.equal(narrow.getSnapshot().viewport.breakpoint, 'mobile');
    assert.equal(wide.getSnapshot().viewport.breakpoint, 'mobile');
  });
});
