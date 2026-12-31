import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SHELL_SLOT_IDS } from '../../../public/contracts/shell-slots/src/index.ts';
import { Button } from '../../../frontend/components/button/index.ts';
import { Select } from '../../../frontend/components/select/src/component.ts';
import { vnodeToViewIr, VIEW_IR_SCHEMA } from '../view-ir.ts';
import * as React from 'react';
import * as Vue from 'vue';
import {
  COMPONENT_SPECS, DESIGN_TOKEN_SPECS, PAGE_TEMPLATE_SPECS, loadFrontendRealizationFragment,
  loadFrontendSpecificationFragment, validateViewIr,
  type ComponentBindingRealization, type PageTemplateRealization, type RendererRealization,
} from '../index.ts';
import {
  validateValueAgainstSchema, validateJsonSchemaShape, implementationsOf, modelRef, assertValidModelGraph,
} from '../../shared/index.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

function findSpecModel<T>(nodes: readonly { meta: { ref: { kind: string; name: string } }; model: unknown }[], kind: string, name: string): T {
  const hit = nodes.find((n) => n.meta.ref.kind === kind && n.meta.ref.name === name);
  assert.ok(hit, `缺少规范模型 ${kind}/${name}`);
  return hit.model as T;
}

test('前端规范层独立完整：11 组件契约、12 DTCG 令牌、12 槽位、4 页面模板全部自带人话教学与合法 JSON Schema', () => {
  const frag = loadFrontendSpecificationFragment();
  assert.equal(frag.nodes.length, 47);
  assert.ok(frag.nodes.every((n) => n.meta.layer === 'specification' && n.meta.status === 'available' && n.meta.businessMeaning.length >= 6 && n.meta.useWhen.length >= 4));
  assert.equal(COMPONENT_SPECS.length, 11);
  assert.equal(DESIGN_TOKEN_SPECS.length, 12);
  assert.deepEqual(frag.nodes.filter((n) => n.meta.ref.kind === 'ShellSlot').map((n) => n.meta.ref.name).sort(), [...SHELL_SLOT_IDS].sort());

  for (const spec of COMPONENT_SPECS) {
    assert.deepEqual(validateJsonSchemaShape(spec.propsSchema), [], `组件 ${spec.componentId} propsSchema 自身必须良构`);
    for (const ev of spec.events) assert.deepEqual(validateJsonSchemaShape(ev.payloadSchema), []);
    assert.ok(spec.aria.patternName.startsWith('APG'), `组件 ${spec.componentId} 必须对齐 WAI-ARIA APG 模式`);
  }

  // 所有组件 requires 的令牌与槽位规范在域内闭合，严格图校验零错误。
  const graph = assertValidModelGraph({ nodes: frag.nodes, edges: frag.edges });
  assert.equal(graph.nodes.length, frag.nodes.length);
});

test('规范先行于旧实现：checkbox 规范要求支持 indeterminate，而旧实现 manifest 的 knownGaps 如实挂在实现层', () => {
  const checkbox = COMPONENT_SPECS.find((c) => c.componentId === 'checkbox')!;
  assert.ok(checkbox.propsSchema.properties && 'indeterminate' in checkbox.propsSchema.properties, '规范必须声明半选态能力');
  assert.deepEqual(validateValueAgainstSchema({ checked: true, indeterminate: true }, checkbox.propsSchema), []);
  assert.ok(validateValueAgainstSchema({ checked: 'yes' }, checkbox.propsSchema).length > 0);

  const realFrag = loadFrontendRealizationFragment(repoRoot);
  const cbReact = findSpecModel<ComponentBindingRealization>(realFrag.nodes, 'ComponentBinding', 'checkbox-react');
  assert.ok(cbReact.knownGaps.some((g) => g.includes('indeterminate')), '旧实现的 knownGaps 应作为实现层差距暴露，而非反过来删掉规范字段');
});

test('组合槽位引用闭合 + 实现层 22 个组件绑定全部 available 且 implements 指向组件规范', () => {
  const spec = loadFrontendSpecificationFragment();
  const real = loadFrontendRealizationFragment(repoRoot);
  const graph = assertValidModelGraph({ nodes: [...spec.nodes, ...real.nodes], edges: [...spec.edges, ...real.edges] });

  const bindings = real.nodes.filter((n) => n.meta.ref.kind === 'ComponentBinding');
  assert.equal(bindings.length, 22);
  assert.ok(bindings.every((b) => b.meta.layer === 'realization' && b.meta.status === 'available'), 'D7b 后 11×2 组件绑定均可用');
  assert.equal(implementationsOf(graph, modelRef('frontend', 'Component', 'button')).length, 2);
  assert.equal(implementationsOf(graph, modelRef('frontend', 'Component', 'vue-nonexistent')).length, 0);

  // 模板规范即使当前只有 list 有实现，detail/form/dashboard 规范依然完整立住。
  assert.equal(PAGE_TEMPLATE_SPECS.length, 4);
  assert.equal(implementationsOf(graph, modelRef('frontend', 'PageTemplate', 'list-page')).length, 1);
  assert.equal(implementationsOf(graph, modelRef('frontend', 'PageTemplate', 'detail-page')).length, 0);
  assert.equal(findSpecModel<PageTemplateRealization>(real.nodes, 'PageTemplatePackage', 'list').status, 'available');

  // 整页 Vue 渲染器已是 available（实现层事实：vue/server-renderer 真实渲染 + 客户端接管），
  // RenderFramework(vue) 规范与实现层同为可用，两层不打架。
  assert.equal(findSpecModel<RendererRealization>(real.nodes, 'Renderer', 'vue').status, 'available');
  assert.equal(spec.nodes.some((n) => n.meta.ref.kind === 'RenderFramework' && n.meta.ref.name === 'vue' && n.meta.status === 'available'), true);
});

test('TCK 契约测试：所有 available 绑定动态导入真实模块后确实导出可调用的框架绑定工厂（非正则扫源码）', async () => {
  const real = loadFrontendRealizationFragment(repoRoot);
  const bindings = real.nodes.filter((n) => n.meta.ref.kind === 'ComponentBinding');
  for (const node of bindings) {
    const b = node.model as ComponentBindingRealization;
    const mod: Record<string, unknown> = await import(pathToFileURL(path.join(repoRoot, b.entryModule)).href);
    const prefix = b.framework === 'react' ? 'createReact' : 'createVue';
    const factoryKeys = Object.keys(mod).filter((k) => k.startsWith(prefix) && typeof mod[k] === 'function');
    assert.ok(factoryKeys.length >= 1, `${b.entryModule} 运行时模块未导出 ${prefix}* 工厂函数`);
    if (b.framework === 'react') {
      const factory = mod[factoryKeys[0]!] as (api: typeof React) => unknown;
      assert.ok(factory(React), `${b.entryModule} 使用真实 React API 调用工厂应返回组件定义`);
    } else {
      const factory = mod[factoryKeys[0]!] as (api: typeof Vue) => unknown;
      assert.ok(factory(Vue), `${b.entryModule} 使用真实 Vue API 调用工厂应返回组件或组合式函数`);
    }
  }
});

test('View IR：无头 Button/Select 真实产出的 VNode 归一化为标准 View IR 后通过结构校验', () => {
  const buttonIr = vnodeToViewIr(Button({ variant: 'solid', tone: 'brand' }, '保存'));
  assert.deepEqual(validateViewIr(buttonIr), []);
  assert.deepEqual(validateValueAgainstSchema(buttonIr, VIEW_IR_SCHEMA), []);

  const selectIr = vnodeToViewIr(Select({ options: [{ value: 'a', label: '甲' }, { value: 'b', label: '乙' }] }));
  assert.deepEqual(validateViewIr(selectIr), []);
  assert.deepEqual(validateValueAgainstSchema(selectIr, VIEW_IR_SCHEMA), []);

  assert.ok(validateViewIr({ kind: 'element', tag: '' }).length > 0);

test('页面模板只做参考配方：不声明槽位要求、不连槽位边、不参与装配校验', () => {
  for (const spec of PAGE_TEMPLATE_SPECS) {
    assert.equal(spec.role, 'reference-recipe', `${spec.templateId} 必须标为参考配方`);
    assert.equal('requiredSlotIds' in spec, false, `${spec.templateId} 不得再声明外壳槽位要求`);
  }
  const frag = loadFrontendSpecificationFragment();
  const templateSlotEdges = frag.edges.filter((edge) => edge.from.kind === 'PageTemplate' && edge.relation === 'requires');
  assert.deepEqual(templateSlotEdges, [], '模板不得再连 requires 槽位边：区域与插入点唯一出处是 page-layout 分区声明');
});
});
