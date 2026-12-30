import assert from 'node:assert/strict';
import test from 'node:test';
import { RESERVED_REASON, bundleEntry } from '../src/index.ts';

test('esbuild 预设是保留位：调用即抛错，不静默返回空产物', async () => {
  await assert.rejects(
    () => bundleEntry({ entry: 'src/main.ts', outfile: 'dist/main.js' }),
    (error: unknown) => error instanceof Error && error.message === RESERVED_REASON,
  );
});
