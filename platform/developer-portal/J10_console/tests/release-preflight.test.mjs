import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { preflight } from '../../../quality/J06_scripts/脚本/发布预检.mjs';

const sha256 = (t) => createHash('sha256').update(t).digest('hex');
const md5 = (t) => createHash('md5').update(t).digest('hex');

function makeFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'j10-pre-'));
  const projectDir = path.join(root, 'projects/console');
  const out = path.join(projectDir, 'out');
  fs.mkdirSync(path.join(out, 'chunks'), { recursive: true });
  fs.writeFileSync(path.join(projectDir, 'project.json'), JSON.stringify({ id: 'console', title: '验收台', derived: { slices: ['directory'] } }));
  const id = 'c-0123456789';
  const pack = { 'docs/a.md': { html: '<p>hello</p>' } };
  const chunkCode = `window.__KAIWU_CHUNKS__=window.__KAIWU_CHUNKS__||{};window.__KAIWU_CHUNKS__[${JSON.stringify(id)}]=${JSON.stringify(pack)};`;
  const data = { chunks: [id], content: { 'docs/a.md': { needs: 'doc', chunk: id } } };
  const html = `<!doctype html><html><head><style>.a{color:red}</style></head><body><script>window.__CONSOLE__=${JSON.stringify(data)};</script></body></html>`;
  fs.writeFileSync(path.join(out, 'index.html'), html);
  fs.writeFileSync(path.join(out, 'chunks', `${id}.js`), chunkCode);
  const assets = [
    { path: 'index.html', bytes: Buffer.byteLength(html), md5: md5(html), sha256: sha256(html) },
    { path: `chunks/${id}.js`, bytes: Buffer.byteLength(chunkCode), md5: md5(chunkCode), sha256: sha256(chunkCode) },
  ];
  const releaseDigest = sha256(assets.map((a) => `${a.path}:${a.sha256}`).join('\n'));
  const version = { schema: 'console-release/2', commit: 'abc1234', builtAt: '2026-12-21T00:00:00.000Z', artifact: 'index.html', md5: assets[0].md5, chunks: [id], chunkDigest: 'x', releaseDigest, assets };
  fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify(version, null, 2));
  return { root, out, id, version };
}

test('S36 发布预检：完整发布物通过；缺分片/旧分片/分片被改/版本清单不同步/外链 全部拒绝', () => {
  const fx = makeFixture();
  try {
    const ok = preflight({ repoRoot: fx.root, checkHead: false });
    assert.equal(ok.ok, true, ok.errors.join('; '));
    assert.equal(ok.info.chunks.length, 1);
    assert.match(ok.info.releaseDigest, /^[0-9a-f]{64}$/);

    // 缺分片
    fs.rmSync(path.join(fx.out, 'chunks', `${fx.id}.js`));
    let r = preflight({ repoRoot: fx.root, checkHead: false });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('缺分片')));

    // 恢复分片 + 多余旧分片
    const fx2 = makeFixture();
    fs.writeFileSync(path.join(fx2.out, 'chunks', 'c-deadbeef00.js'), 'window.__KAIWU_CHUNKS__={};');
    r = preflight({ repoRoot: fx2.root, checkHead: false });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('多余旧分片')));

    // 分片内容被改（版本清单不同步）
    const fx3 = makeFixture();
    fs.appendFileSync(path.join(fx3.out, 'chunks', `${fx3.id}.js`), '\n// tampered');
    r = preflight({ repoRoot: fx3.root, checkHead: false });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('releaseDigest') || e.includes('assets')));

    // index 被改
    const fx4 = makeFixture();
    fs.appendFileSync(path.join(fx4.out, 'index.html'), ' ');
    r = preflight({ repoRoot: fx4.root, checkHead: false });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('md5') || e.includes('releaseDigest')));

    // 外链
    const fx5 = makeFixture();
    const h = fs.readFileSync(path.join(fx5.out, 'index.html'), 'utf8').replace('<body>', '<body><script src="https://evil.example/x.js"></script>');
    fs.writeFileSync(path.join(fx5.out, 'index.html'), h);
    r = preflight({ repoRoot: fx5.root, checkHead: false });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('外部/越级引用')));

    // 版本清单缺失
    const fx6 = makeFixture();
    fs.rmSync(path.join(fx6.out, 'version.json'));
    r = preflight({ repoRoot: fx6.root, checkHead: false });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('缺 version.json')));

    // 整站上传请求体超预算（热铁盒 CLI 文本文件整包一次 JSON POST，平台约 5 MiB；每个文件都低于单文件 5 MiB 上限）
    const fx7 = makeFixture();
    fs.writeFileSync(path.join(fx7.out, 'oversized-extra-a.json'), JSON.stringify({ pad: 'a'.repeat(3 * 1024 * 1024) }));
    fs.writeFileSync(path.join(fx7.out, 'oversized-extra-b.json'), JSON.stringify({ pad: 'b'.repeat(3 * 1024 * 1024) }));
    r = preflight({ repoRoot: fx7.root, checkHead: false });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('上传请求体') && e.includes('发布预算')), r.errors.join('; '));
    assert.ok(r.info.upload && r.info.upload.bodyBytes > r.info.upload.maxBodyBytes, '应报告精确上传请求体体积');

    // 单文件超过平台 5 MiB 上限：CLI 会静默跳过，预检必须提前拒绝
    const fx8 = makeFixture();
    fs.writeFileSync(path.join(fx8.out, 'too-large.json'), JSON.stringify({ pad: 'z'.repeat(5 * 1024 * 1024 + 1024) }));
    r = preflight({ repoRoot: fx8.root, checkHead: false });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('单文件 5 MiB')), r.errors.join('; '));
  } finally {
    for (const dir of fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('j10-pre-'))) {
      try { fs.rmSync(path.join(os.tmpdir(), dir), { recursive: true, force: true }); } catch {}
    }
  }
});
