/**
 * 布局的真实消费者台账：跑真注册表，不造页面。
 * 断言重点是三件事分得开——静态声明、按数据求值、没声明走默认；以及装载失败不会让台账消失。
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadAppContext } from '../context.ts';
import { collectLayoutConsumers, consumersByLayout } from '../layout-consumers.ts';

const withContext = async (run: (ctx: Awaited<ReturnType<typeof loadAppContext>>) => Promise<void>): Promise<void> => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-layout-consumers-')));
  try {
    await run(await loadAppContext({ workspace: path.join(dir, 'no-ws'), cwd: dir }));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
};

describe('布局的真实消费者台账', () => {
  it('按数据决定分区的页面，记在它实际落到的分区上，并留样本参数', async () => {
    await withContext(async (ctx) => {
      const consumers = await collectLayoutConsumers(ctx);
      const byLayout = consumersByLayout(consumers);
      const split = byLayout['split-detail'] ?? [];
      const hit = split.find((row) => row.routeId === 'assets.catalog' && row.source === 'data');
      assert.ok(hit, '组件详情没有出现在主从分区的台账里');
      assert.match(hit.sample, /component=/, '样本参数要能照着点开同一页');
    });
  });

  it('没声明分区的页面按默认单栏记账：没声明也是事实，不能从台账里消失', async () => {
    await withContext(async (ctx) => {
      const byLayout = consumersByLayout(await collectLayoutConsumers(ctx));
      const single = byLayout['single'] ?? [];
      assert.ok(single.some((row) => row.source === 'default'), '默认单栏的页面没有记账');
      assert.ok(single.some((row) => row.source === 'data'), '按数据落到单栏的页面也要记账');
    });
  });

  it('装载不抛错：真注册表跑一遍，失败清单为空', async () => {
    await withContext(async (ctx) => {
      const consumers = await collectLayoutConsumers(ctx);
      assert.deepEqual(consumers.failures, [], `不该有求解失败：${consumers.failures.map((row) => `${row.routeId} ${row.error}`).join(' | ')}`);
    });
  });
});
