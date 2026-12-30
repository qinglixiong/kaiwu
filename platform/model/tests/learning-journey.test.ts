import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlatformModelGraph } from '../graph.ts';
import { projectLearningJourney } from '../learning-journey.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('D7a 教学主线：6 步按小白认知顺序排列（外观→骨架→交互框架→数据后端→运行云→打包发布）', () => {
  const journey = projectLearningJourney(buildPlatformModelGraph(repoRoot));
  assert.deepEqual(journey.stages.map((s) => s.id), [
    'appearance', 'skeleton', 'interaction-and-framework', 'data-and-backend', 'runtime-and-cloud', 'package-and-release',
  ]);
  for (let i = 0; i < journey.stages.length; i += 1) {
    const s = journey.stages[i]!;
    assert.equal(s.step, i + 1);
    assert.equal(s.nextStageId, journey.stages[i + 1]?.id ?? null);
    assert.ok(s.items.length > 0, `${s.id} 没有模型条目`);
    assert.equal(s.availableCount + s.reservedCount, s.items.length);
  }
});

test('D7a 教学主线条目与可用状态 100% 来自模型图节点（不维护第二份手写事实）', () => {
  const graph = buildPlatformModelGraph(repoRoot);
  const byKey = new Map(graph.nodes.map((n) => [`${n.meta.ref.group}/${n.meta.ref.kind}/${n.meta.ref.name}`, n]));
  const journey = projectLearningJourney(graph);
  const seen = new Set<string>();
  for (const stage of journey.stages) {
    for (const item of stage.items) {
      const key = `${item.ref.group}/${item.ref.kind}/${item.ref.name}`;
      assert.ok(!seen.has(key), `跨步骤重复条目 ${key}`);
      seen.add(key);
      const real = byKey.get(key);
      assert.ok(real);
      assert.equal(item.status, real.meta.status);
      assert.equal(item.summary, real.meta.summary);
    }
  }
  const interaction = journey.stages.find((s) => s.id === 'interaction-and-framework')!;
  const vueRenderer = interaction.items.find((i) => i.kind === 'Renderer' && i.name === 'vue');
  assert.equal(vueRenderer?.status, 'reserved');
  assert.match(interaction.teaching, /预留/);
});
