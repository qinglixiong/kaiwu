import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertValidModelGraph, implementationsOf, modelRef } from '../../shared/index.ts';
import { composeModelFragments } from '../../shared/index.ts';
import {
  loadCompositionSpecificationFragment, loadCompositionRealizationFragment, PROJECT_ARCHETYPE_SPECS,
} from '../index.ts';
import type { ProfileRealization } from '../index.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

test('组合域 PIM/PSM：6 个规范原型独立定义，8 个真实 Profile 按 profileId 显式映射并以 implements 挂接', () => {
  const graph = composeModelFragments(loadCompositionSpecificationFragment(), loadCompositionRealizationFragment(repoRoot));
  assertValidModelGraph(graph, { strictReferences: true });

  const specs = graph.nodes.filter((n) => n.meta.layer === 'specification');
  const reals = graph.nodes.filter((n) => n.meta.layer === 'realization');
  assert.equal(PROJECT_ARCHETYPE_SPECS.length, 6);
  assert.equal(specs.length, 6);
  assert.equal(reals.filter((n) => n.meta.ref.kind === 'Profile').length, 8);

  const profileImpls = reals.filter((n) => n.meta.ref.kind === 'Profile');
  const byName = new Map(profileImpls.map((n) => [n.meta.ref.name, n.model as ProfileRealization]));
  assert.equal(byName.get('cli')?.archetypeId, 'cli-tool');
  assert.equal(byName.get('library')?.archetypeId, 'component-library');
  assert.equal(byName.get('static-site')?.archetypeId, 'static-web-site');
  assert.equal(byName.get('browser-web-app')?.archetypeId, 'client-web-app');
  assert.equal(byName.get('full-stack-web-app')?.archetypeId, 'fullstack-web-app');
  // 同 projectKind='application' 的 4 个 profile 分别映射到不同原型，证明不再用粗粒度 projectKind 混淆形态。
  assert.notEqual(byName.get('static-site')?.archetypeId, byName.get('browser-web-app')?.archetypeId);

  for (const arc of PROJECT_ARCHETYPE_SPECS) {
    const linked = implementationsOf(graph, modelRef('composition', 'ProjectArchetype', arc.archetypeId));
    assert.equal(linked.every((n) => n.meta.layer === 'realization'), true);
  }
  assert.ok(implementationsOf(graph, modelRef('composition', 'ProjectArchetype', 'fullstack-web-app')).length >= 3);
});
