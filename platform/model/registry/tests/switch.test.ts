import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTROLLED_DIR,
  CONTROLLED_FILE_MARKER,
  TargetSwitchError,
  assertSafeControlledPath,
  createAppShapeCombinationChecker,
  planTargetSwitch,
} from '../switch.ts';
import type { ModelRealizationEntry } from '../index.ts';

function entry(slot: string, id: string, status: 'available' | 'reserved' = 'available'): ModelRealizationEntry {
  return {
    id,
    slot,
    status,
    implements: ['frontend/RenderFramework/react'],
    entrypoint: `platform/app/${slot}/${id}/index.ts`,
    summary: `${slot}:${id}`,
  };
}

const CATALOG: readonly ModelRealizationEntry[] = [
  entry('framework', 'react'),
  entry('framework', 'vue'),
  entry('renderMode', 'ssr'),
  entry('renderMode', 'static'),
  entry('host', 'node-http'),
  entry('host', 'static-export'),
  entry('host', 'worker', 'reserved'),
  entry('client', 'react'),
  entry('client', 'vue'),
  entry('storage', 'file-store'),
];

const SHAPES = [
  { renderMode: 'ssr', host: 'node-http', client: 'react', renderer: 'react' },
  { renderMode: 'ssr', host: 'node-http', client: 'vue', renderer: 'vue' },
  { renderMode: 'static', host: 'static-export', client: 'react', renderer: 'react' },
];

const MODULES = { renderers: '/repo/platform/app/renderers/index.ts', renderModes: '/repo/platform/app/render-modes/index.ts', repoRoot: '/repo' };

test('planTargetSwitch renders deterministic marker-first controlled files inside CONTROLLED_DIR', () => {
  const plan = planTargetSwitch({
    targetConfig: { schema: 'kaiwu.target-config/1', framework: 'vue', renderMode: 'ssr', host: 'node-http', client: 'vue', storage: 'file-store' },
    catalog: CATALOG,
    checkCombination: createAppShapeCombinationChecker(SHAPES),
    moduleSpecifiers: MODULES,
  });
  assert.equal(plan.files.length, 8);
  assert.deepEqual(plan.files.map((f) => f.path), [
    `${CONTROLLED_DIR}/build.ts`,
    `${CONTROLLED_DIR}/client.ts`,
    `${CONTROLLED_DIR}/deploy.ts`,
    `${CONTROLLED_DIR}/entry.ts`,
    `${CONTROLLED_DIR}/server.ts`,
    `${CONTROLLED_DIR}/storage.ts`,
    `${CONTROLLED_DIR}/target.ts`,
    `${CONTROLLED_DIR}/view.ts`,
  ]);
  for (const f of plan.files) assert.ok(f.content.startsWith(`${CONTROLLED_FILE_MARKER}\n`), f.path);
  assert.equal(plan.deletePaths.length, 0);
});

test('planTargetSwitch rejects reserved and unknown selections with explicit codes', () => {
  assert.throws(
    () => planTargetSwitch({
      targetConfig: { schema: 'kaiwu.target-config/1', host: 'worker' },
      catalog: CATALOG,
      moduleSpecifiers: MODULES,
    }),
    (err: unknown) => err instanceof TargetSwitchError && err.code === 'REALIZATION_RESERVED',
  );
  assert.throws(
    () => planTargetSwitch({
      targetConfig: { schema: 'kaiwu.target-config/1', framework: 'svelte' },
      catalog: CATALOG,
      moduleSpecifiers: MODULES,
    }),
    (err: unknown) => err instanceof TargetSwitchError && err.code === 'REALIZATION_UNKNOWN',
  );
});

test('planTargetSwitch rejects unsupported app-shapes combination and never emits fallback', () => {
  assert.throws(
    () => planTargetSwitch({
      targetConfig: { schema: 'kaiwu.target-config/1', framework: 'vue', renderMode: 'static', host: 'static-export', client: 'react' },
      catalog: CATALOG,
      checkCombination: createAppShapeCombinationChecker(SHAPES),
      moduleSpecifiers: MODULES,
    }),
    (err: unknown) => err instanceof TargetSwitchError && err.code === 'TARGET_CONFIG_INVALID' && /APP_SHAPES/.test(err.message),
  );
});

test('assertSafeControlledPath and previous manifest traversal guards block paths outside controlled dir', () => {
  for (const bad of ['src/business/order.ts', '.kaiwu/generated/../../src/domain/x.ts', '/etc/passwd', '.kaiwu/generated\\evil.ts']) {
    assert.throws(() => assertSafeControlledPath(bad), (err: unknown) => err instanceof TargetSwitchError && err.code === 'CONTROLLED_PATH_FORBIDDEN');
  }
  assert.doesNotThrow(() => assertSafeControlledPath(`${CONTROLLED_DIR}/target.ts`));
  assert.throws(
    () => planTargetSwitch({
      targetConfig: { schema: 'kaiwu.target-config/1', framework: 'react' },
      catalog: CATALOG,
      previousManifest: {
        schema: 'kaiwu.model-controlled/1',
        targetConfig: { schema: 'kaiwu.target-config/1' },
        files: [{ path: 'src/business/order.ts', sha256: 'x' }],
      },
      moduleSpecifiers: MODULES,
    }),
    (err: unknown) => err instanceof TargetSwitchError && (err.code === 'MANIFEST_INVALID' || err.code === 'CONTROLLED_PATH_FORBIDDEN'),
  );
});

test('planTargetSwitch lists obsolete files from previous manifest for deletion', () => {
  const first = planTargetSwitch({
    targetConfig: { schema: 'kaiwu.target-config/1', framework: 'react', renderMode: 'ssr', host: 'node-http', client: 'react' },
    catalog: CATALOG,
    checkCombination: createAppShapeCombinationChecker(SHAPES),
    moduleSpecifiers: MODULES,
  });
  const prevManifest = {
    schema: 'kaiwu.model-controlled/1',
    targetConfig: first.targetConfig,
    files: [...first.files.map((f) => ({ path: f.path, sha256: 'a'.repeat(64) })), { path: `${CONTROLLED_DIR}/legacy-only.ts`, sha256: 'b'.repeat(64) }],
  };
  const next = planTargetSwitch({
    targetConfig: { schema: 'kaiwu.target-config/1', framework: 'vue', renderMode: 'ssr', host: 'node-http', client: 'vue' },
    catalog: CATALOG,
    previousManifest: prevManifest,
    checkCombination: createAppShapeCombinationChecker(SHAPES),
    moduleSpecifiers: MODULES,
  });
  assert.deepEqual(next.deletePaths, [`${CONTROLLED_DIR}/legacy-only.ts`]);
});
