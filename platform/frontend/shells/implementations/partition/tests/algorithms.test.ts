/**
 * 布局算法层的机器判据：每套外壳都能挂多套算法，且磁盘、登记、默认值三处不打架。
 *
 * 这些断言不是在测某个函数，是在测「布局层是否补完」这件事本身：
 * 外壳声明里登记的算法必须真有文件、文件必须真被登记、默认算法必须在清单里、
 * 参数档只许收窄不许凭空加宽，且收窄后密度确实跟着变——否则「多套算法」只是目录里多一个文件。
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

const { resolveShellAlgorithm, validateShellLayoutAlgorithm } = await import('../../../../../public/contracts/shell-layout/src/index.ts');
const { partitionLayoutOf, createPartitionModel } = await import('../src/index.ts');

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

interface FormEntry {
  readonly id: string;
  readonly dir: string;
  readonly declaration: Record<string, unknown>;
  readonly algorithms: readonly Record<string, unknown>[];
}

function forms(): readonly FormEntry[] {
  return readdirSync(FORMS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(FORMS_DIR, entry.name))
    .filter((dir) => existsSync(path.join(dir, 'form.json')))
    .sort()
    .map((dir) => {
      const record = JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as { declaration: Record<string, unknown> };
      const algorithms = readdirSync(path.join(dir, 'layouts'))
        .filter((name) => name.endsWith('.json'))
        .sort()
        .map((name) => JSON.parse(readFileSync(path.join(dir, 'layouts', name), 'utf8')) as Record<string, unknown>);
      return { id: path.basename(dir), dir, declaration: record.declaration, algorithms };
    });
}

const SHELLS = forms();

describe('布局算法层：每套外壳都能挂多套算法', () => {
  it('每套外壳至少一套算法、且都通过契约校验', () => {
    assert.ok(SHELLS.length >= 6, `外壳族少了：${SHELLS.length}`);
    for (const shell of SHELLS) {
      assert.ok(shell.algorithms.length >= 1, `${shell.id} 一套算法都没有`);
      for (const algorithm of shell.algorithms) {
        const validation = validateShellLayoutAlgorithm(algorithm);
        assert.ok(validation.ok, `${shell.id}/${String(algorithm.id)} 不合契约：${validation.errors.join('；')}`);
      }
    }
  });

  it('没有空档：同一外壳里不许有两套算法栅格完全相同（areas + 轨道都同）', () => {
    for (const shell of SHELLS) {
      const seen = new Map<string, string>();
      for (const algorithm of shell.algorithms) {
        const grid = (algorithm.grid ?? {}) as { areas?: unknown; columns?: unknown; rows?: unknown };
        const signature = JSON.stringify([grid.areas ?? null, grid.columns ?? null, grid.rows ?? null]);
        const other = seen.get(signature);
        assert.equal(other, undefined, `${shell.id} 的 ${String(algorithm.id)} 与 ${other} 排法完全相同：空档要删，不是留着凑数`);
        seen.set(signature, String(algorithm.id));
      }
    }
  });

  it('磁盘上的算法与声明里登记的一致，两个方向都不许漏', () => {
    for (const shell of SHELLS) {
      const declared = [...(shell.declaration.layouts as readonly string[])];
      const onDisk = shell.algorithms.map((item) => String(item.id));
      assert.deepEqual([...declared].sort(), [...onDisk].sort(), `${shell.id} 登记与文件不一致`);
      assert.ok(declared.includes(String(shell.declaration.defaultLayout)), `${shell.id} 的默认算法不在登记清单里`);
    }
  });

  it('参数档只许收窄：紧凑档每条固定轨道都不宽于标准档', () => {
    for (const shell of SHELLS) {
      const standard = shell.algorithms.find((item) => item.id === 'standard') as
        | { grid?: { columns?: readonly { kind: string; px?: number }[]; rows?: readonly { kind: string; px?: number }[] } }
        | undefined;
      const compact = shell.algorithms.find((item) => item.id === 'compact' || item.id === 'flush-compact') as
        | { grid?: { columns?: readonly { kind: string; px?: number }[]; rows?: readonly { kind: string; px?: number }[] } }
        | undefined;
      // 整页画布这类只有一种排法的外壳没有紧凑档，跳过而不是硬要求它编一档。
      if (standard === undefined || compact === undefined) continue;
      for (const axis of ['columns', 'rows'] as const) {
        const base = standard.grid?.[axis] ?? [];
        const narrow = compact.grid?.[axis] ?? [];
        base.forEach((track, index) => {
          if (track.kind !== 'fixed') return;
          const other = narrow[index];
          assert.equal(other?.kind, 'fixed', `${shell.id} 的 ${axis}[${index}] 轨道类型被换掉了`);
          assert.ok((other?.px ?? 0) <= (track.px ?? 0), `${shell.id} 的 ${axis}[${index}] 变宽了：${track.px} → ${other?.px}`);
        });
      }
    }
  });

  it('收窄真的生效：有紧凑档的外壳里，至少一半的侧区密度真的从常规降到紧凑', () => {
    const narrowed: string[] = [];
    const withCompact: string[] = [];
    for (const shell of SHELLS) {
      const layout = partitionLayoutOf({ declaration: shell.declaration }, shell.algorithms);
      if (!(shell.declaration.layouts as readonly string[]).includes('compact')) continue;
      withCompact.push(shell.id);
      const densityAt = (algorithmId: string): string | undefined => {
        const model = createPartitionModel(layout, 'desktop', algorithmId);
        return [...model.cells, ...model.drawers].find((cell) => cell.slots.some((slot) => slot.id === 'primary-nav'))?.density;
      };
      if (densityAt('standard') === 'regular' && densityAt('compact') === 'compact') narrowed.push(shell.id);
    }
    assert.ok(withCompact.length >= 2, `带紧凑档的外壳太少：${withCompact.join('、')}`);
    assert.ok(narrowed.length * 2 >= withCompact.length, `只有 ${narrowed.length} 套（共 ${withCompact.length} 套带紧凑档）真的更紧：${narrowed.join('、')}`);
  });

  it('每套外壳每档都能装配，不抛错', () => {
    for (const shell of SHELLS) {
      const layout = partitionLayoutOf({ declaration: shell.declaration }, shell.algorithms);
      for (const algorithmId of shell.declaration.layouts as readonly string[]) {
        const resolved = resolveShellAlgorithm(algorithmId, layout.layouts);
        assert.ok(resolved.ok, `${shell.id}/${algorithmId} 展开失败：${resolved.errors.join('；')}`);
        const model = createPartitionModel(layout, 'desktop', algorithmId);
        assert.ok(model.cells.length > 0, `${shell.id}/${algorithmId} 没装配出任何区`);
      }
    }
  });
});
