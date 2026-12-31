import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAppServer } from '../hosts/node-http/server.ts';
import { APP_CLIENT_OUTPUT, buildAppClient, clientInputsSignature } from '../../tools/build-app-client.ts';
import { installPlatformPorts } from '../../../tooling/workspace/manager/adapters/platform.ts';

installPlatformPorts();

async function withServer<T>(options: { resourcesRoot?: string } = {}, run: (base: string) => Promise<T>): Promise<T> {
  const handle = createAppServer({ port: 0, ...(options.resourcesRoot === undefined ? {} : { resourcesRoot: options.resourcesRoot }) });
  await new Promise<void>((resolve) => handle.server.listen(0, '127.0.0.1', resolve));
  const address = handle.server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  try {
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => { handle.server.close(() => resolve()); handle.server.closeAllConnections(); });
  }
}

test('clientInputsSignature 随源码修改时间与文件缺失变化', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-input-sig-'));
  try {
    const a = path.join(dir, 'a.ts');
    const b = path.join(dir, 'b.ts');
    fs.writeFileSync(a, 'export const a = 1;\n');
    fs.writeFileSync(b, 'export const b = 2;\n');
    const s0 = clientInputsSignature([a, b]);
    assert.equal(clientInputsSignature([a, b]), s0, '未改动时签名稳定');
    fs.utimesSync(b, new Date(), new Date(Date.now() + 10_000));
    const s1 = clientInputsSignature([a, b]);
    assert.notEqual(s1, s0, '依赖文件 mtime 变化必须改变签名');
    fs.unlinkSync(b);
    assert.notEqual(clientInputsSignature([a, b]), s1, '依赖文件删除必须改变签名');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('buildAppClient 返回本次打包的真实源码输入绝对路径', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-client-inputs-'));
  try {
    const result = await buildAppClient({ outfile: path.join(dir, 'client.js') });
    assert.ok(result.bytes > 100_000);
    assert.ok(result.inputs.length > 50, '应记录 esbuild metafile 的依赖文件列表');
    assert.ok(result.inputs.every((input) => path.isAbsolute(input) && fs.existsSync(input)));
    assert.ok(result.inputs.some((input) => input.endsWith('platform/app/clients/shell-controller.ts')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('开发态 /client.js 不复用陈旧磁盘缓存，发布态仍直发预生成产物', async () => {
  const devOutfile = path.resolve(APP_CLIENT_OUTPUT);
  const hadOriginal = fs.existsSync(devOutfile);
  const original = hadOriginal ? fs.readFileSync(devOutfile) : undefined;
  const staleMarker = 'STALE_DEV_BUNDLE_PLACEHOLDER';
  try {
    fs.mkdirSync(path.dirname(devOutfile), { recursive: true });
    fs.writeFileSync(devOutfile, `console.log(${JSON.stringify(staleMarker)});\n`);
    await withServer({}, async (base) => {
      const res = await fetch(base + '/client.js');
      assert.equal(res.status, 200);
      const body = await res.text();
      assert.ok(!body.includes(staleMarker), '开发态不得把陈旧 client.js 发给浏览器');
      assert.ok(body.includes('popstate') && body.includes('data-rcfg-root'), '新构建的客户端包必须包含 popstate 与运行配置画布代码');

      const firstBuiltMtime = fs.statSync(devOutfile).mtimeMs;
      await new Promise((resolve) => setTimeout(resolve, 30));
      await fetch(base + '/client.js');
      assert.equal(fs.statSync(devOutfile).mtimeMs, firstBuiltMtime, '输入未变时第二次请求复用产物不重复构建');

      const watched = path.resolve('platform/app/clients/shell-controller.ts');
      const originalStat = fs.statSync(watched);
      try {
        const future = new Date(Date.now() + 20_000);
        fs.utimesSync(watched, originalStat.atime, future);
        await new Promise((resolve) => setTimeout(resolve, 30));
        await fetch(base + '/client.js');
        assert.ok(fs.statSync(devOutfile).mtimeMs > firstBuiltMtime, '任一打包输入 mtime 变化后下一次请求应自动重打');
      } finally {
        fs.utimesSync(watched, originalStat.atime, originalStat.mtime);
      }
    });

    const publishedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-published-res-'));
    try {
      const publishedFile = path.join(publishedRoot, 'app/client.js');
      fs.mkdirSync(path.dirname(publishedFile), { recursive: true });
      const publishedBody = `/* published bundle */\nwindow.__PUBLISHED__ = ${JSON.stringify(staleMarker)};\n`;
      fs.writeFileSync(publishedFile, publishedBody);
      const { createServer } = await import('node:http');
      const { sendClientBundle } = await import('../hosts/node-http/server.ts');
      const pubServer = createServer((req, res) => {
        void sendClientBundle(req, res, { resourcesRoot: publishedRoot }, {
          resources: 'app/client.js', fallback: 'generated/client.js', entry: 'platform/app/clients/react/index.ts',
        }).catch((error: unknown) => {
          res.writeHead(500);
          res.end(error instanceof Error ? error.message : String(error));
        });
      });
      await new Promise<void>((resolve) => pubServer.listen(0, '127.0.0.1', resolve));
      const pubAddress = pubServer.address();
      const pubPort = typeof pubAddress === 'object' && pubAddress !== null ? pubAddress.port : 0;
      try {
        const res = await fetch(`http://127.0.0.1:${pubPort}/client.js`);
        assert.equal(res.status, 200);
        assert.equal(await res.text(), publishedBody, '发布态必须原样下发预生成产物，不在运行期重打');
      } finally {
        await new Promise<void>((resolve) => pubServer.close(() => resolve()));
      }
    } finally {
      fs.rmSync(publishedRoot, { recursive: true, force: true });
    }
  } finally {
    if (original !== undefined) fs.writeFileSync(devOutfile, original);
    else fs.rmSync(devOutfile, { force: true });
  }
});

test('资产中心运行与配置画布与开发主线：首屏 SSR 标记与 /api/data 参数一致', async () => {
  await withServer({}, async (base) => {
    const modelsHtml = await (await fetch(base + '/assets/catalog/?view=models')).text();
    assert.ok(modelsHtml.includes('data-rcfg-root'), '运行与配置画布首屏应含画布根标记');
    const modelsData = await (await fetch(base + '/api/data?route=assets.catalog&view=models')).json() as { title: string; data: { kind: string } };
    assert.equal(modelsData.data.kind, 'models');
    assert.equal(modelsData.title, '资产中心 · 运行与配置');

    const journeyHtml = await (await fetch(base + '/assets/catalog/?view=journey')).text();
    assert.ok(journeyHtml.includes('data-aw-journey'), '开发主线首屏应含六步主线根标记');
    const journeyData = await (await fetch(base + '/api/data?route=assets.catalog&view=journey')).json() as { title: string; data: { kind: string } };
    assert.equal(journeyData.data.kind, 'journey');
    assert.equal(journeyData.title, '资产中心 · 开发主线');
  });
});
