/**
 * F05 对象存储与媒体层 · 跨适配器契约测试（memory / fs / S3 兼容适配器同一套断言）
 * 运行：node --test integration/F05_object_storage/tests/object-store-contract.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createMemoryObjectStore,
  createFsObjectStore,
  createS3ObjectStore,
  ObjectStoreError,
} from '../src/index.mjs';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const SECRET = 'presign-secret';

function headersFrom(obj) {
  const entries = Object.entries(obj);
  return {
    get(name) {
      const hit = entries.find(([k]) => k.toLowerCase() === name.toLowerCase());
      return hit ? hit[1] : null;
    },
    forEach(cb) { for (const [k, v] of entries) cb(v, k); },
    entries() { return entries[Symbol.iterator](); },
  };
}

function setupMemory() {
  const store = createMemoryObjectStore({ now: () => 1000, presignSecret: SECRET });
  return { store };
}

async function setupFs() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-f05-'));
  const store = createFsObjectStore({ root, now: () => 1000, presignSecret: SECRET });
  return { store, cleanup: async () => fs.rm(root, { recursive: true, force: true }) };
}

function setupS3() {
  const requests = [];
  const blobs = new Map();
  const fetchImpl = async (url, init) => {
    requests.push({ url, init });
    if (init.method === 'GET') {
      const entry = blobs.get(url);
      if (!entry) return { status: 404, headers: headersFrom({}), arrayBuffer: async () => new ArrayBuffer(0) };
      return {
        status: 200,
        headers: headersFrom(entry.headers),
        arrayBuffer: async () => entry.body.buffer.slice(entry.body.byteOffset, entry.body.byteOffset + entry.body.length),
      };
    }
    if (init.method === 'PUT') {
      const body = Buffer.from(init.body);
      const headers = {};
      for (const [k, v] of Object.entries(init.headers)) {
        if (k.toLowerCase().startsWith('x-amz-meta-')) headers[k] = v;
      }
      blobs.set(url, { body, headers });
      return { status: 200, headers: headersFrom({}), arrayBuffer: async () => new ArrayBuffer(0) };
    }
    if (init.method === 'DELETE') {
      const existed = blobs.delete(url);
      return { status: existed ? 204 : 404, headers: headersFrom({}), arrayBuffer: async () => new ArrayBuffer(0) };
    }
    return { status: 500, headers: headersFrom({}), arrayBuffer: async () => new ArrayBuffer(0) };
  };
  const store = createS3ObjectStore({
    endpoint: 'https://s3.example.com',
    bucket: 'assets',
    fetchImpl,
    now: () => 1000,
    presignSecret: SECRET,
  });
  return { store, requests };
}

function runContract(label, setup) {
  test(`${label}：put/get 闭环：字符串/字节、etag=sha256、metadata/contentType/lastModified`, async () => {
    const { store } = await setup();
    const m1 = await store.put('docs/a.txt', '你好', { contentType: 'text/plain', metadata: { owner: 'u1' } });
    assert.deepEqual(m1, {
      key: 'docs/a.txt',
      size: 6,
      etag: sha256(Buffer.from('你好')),
      contentType: 'text/plain',
      metadata: { owner: 'u1' },
      lastModified: 1000,
    });
    const got = await store.get('docs/a.txt');
    assert.equal(got.body.toString('utf8'), '你好');
    assert.deepEqual(got.metadata, { owner: 'u1' });
    assert.deepEqual(got.size, 6);
    const bytes = new Uint8Array([1, 2, 3]);
    const m2 = await store.put('bin/b.dat', bytes);
    assert.equal(m2.size, 3);
    assert.equal(m2.etag, sha256(Buffer.from([1, 2, 3])));
    assert.equal(m2.contentType, 'application/octet-stream');
    assert.deepEqual(await store.head('bin/b.dat'), { ...m2 });
  });

  test(`${label}：未命中返回 null；删除返回布尔；重复删除为 false`, async () => {
    const { store } = await setup();
    assert.equal(await store.get('missing'), null);
    assert.equal(await store.head('missing'), null);
    assert.equal(await store.delete('missing'), false);
    await store.put('k', 'x');
    assert.ok(await store.get('k'));
    assert.equal(await store.delete('k'), true);
    assert.equal(await store.get('k'), null);
    assert.equal(await store.delete('k'), false);
  });

  test(`${label}：读写隔离：改写源字节与读回副本均不影响存储`, async () => {
    const { store } = await setup();
    const src = Buffer.from('abc');
    await store.put('k', src);
    src[0] = 0x7a;
    const g1 = await store.get('k');
    assert.equal(g1.body.toString(), 'abc');
    g1.body[0] = 0x7a;
    g1.metadata.x = 1;
    const g2 = await store.get('k');
    assert.equal(g2.body.toString(), 'abc');
    assert.deepEqual(g2.metadata, {});
  });

  test(`${label}：预签名 URL：往返验签通过；方法不匹配被拒；篡改签名被拒`, async () => {
    const { store } = await setup();
    const url = store.presign({ method: 'PUT', key: 'dir/文件 1.txt', expiresInSec: 600 });
    const verified = store.verifyPresigned(url, { method: 'PUT' });
    assert.equal(verified.key, 'dir/文件 1.txt');
    assert.equal(verified.method, 'PUT');
    assert.throws(() => store.verifyPresigned(url, { method: 'GET' }), (e) => e.code === 'PRESIGN_SIGNATURE_INVALID');
    const tampered = url.replace(/X-Kaiwu-Signature=[0-9a-f]+/, `X-Kaiwu-Signature=${'0'.repeat(64)}`);
    assert.throws(() => store.verifyPresigned(tampered, { method: 'PUT' }), (e) => e.code === 'PRESIGN_SIGNATURE_INVALID');
  });

  test(`${label}：非法 key/body/contentType/metadata 抛 ObjectStoreError`, async () => {
    const { store } = await setup();
    for (const key of ['', '/a', 'a/', 'a//b', 'a/../b', 'a/./b', 'a\u0000b']) {
      await assert.rejects(async () => store.put(key, 'x'), (e) => e instanceof ObjectStoreError && e.code === 'OBJECT_KEY_INVALID', `key=${JSON.stringify(key)}`);
    }
    await assert.rejects(async () => store.put('ok', 123), (e) => e.code === 'BODY_INVALID');
    await assert.rejects(async () => store.put('ok', 'x', { contentType: '' }), (e) => e.code === 'CONTENT_TYPE_INVALID');
    await assert.rejects(async () => store.put('ok', 'x', { metadata: [] }), (e) => e.code === 'METADATA_INVALID');
  });

  test(`${label}：确定性：相同输入 → 相同 etag；两个实例互不影响`, async () => {
    const a = await setup();
    const b = await setup();
    assert.deepEqual(await a.store.put('k', 'same'), await b.store.put('k', 'same'));
    await b.store.delete('k');
    assert.ok(await a.store.get('k'));
  });
}

runContract('memory', setupMemory);
runContract('fs', setupFs);
runContract('s3', setupS3);

test('fs 适配器：对象落盘到 root 目录，body 与元数据侧车成对存在', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-f05-fs-'));
  try {
    const store = createFsObjectStore({ root, now: () => 1000, presignSecret: SECRET });
    await store.put('dir/a.txt', 'hi', { contentType: 'text/plain', metadata: { owner: 'u1' } });
    const bodyFile = path.join(root, 'dir', 'a.txt');
    const sidecar = `${bodyFile}.meta.json`;
    const body = await fs.readFile(bodyFile, 'utf8');
    assert.equal(body, 'hi');
    const meta = JSON.parse(await fs.readFile(sidecar, 'utf8'));
    assert.equal(meta.etag, sha256(Buffer.from('hi')));
    assert.deepEqual(meta.metadata, { owner: 'u1' });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('s3 适配器：PUT/GET 请求形状与元数据头（x-amz-meta-）往返一致', async () => {
  const { store, requests } = setupS3();
  await store.put('docs/a.txt', '你好', { contentType: 'text/plain', metadata: { owner: 'u1' } });
  const put = requests.find((r) => r.init.method === 'PUT');
  assert.match(put.url, /^https:\/\/s3\.example\.com\/assets\/docs\/a\.txt$/);
  assert.equal(put.init.headers['Content-Type'], 'text/plain');
  assert.equal(put.init.headers['x-amz-meta-owner'], 'u1');
  const got = await store.get('docs/a.txt');
  assert.equal(got.body.toString('utf8'), '你好');
  assert.deepEqual(got.metadata, { owner: 'u1' });
  assert.equal(await store.get('missing'), null);
});

test('s3 适配器：配置校验：端点/凭据/fetch 非法抛 ObjectStoreError', () => {
  assert.throws(() => createS3ObjectStore({ endpoint: 'http://insecure', bucket: 'b' }), (e) => e.code === 'ENDPOINT_INVALID');
  assert.throws(() => createS3ObjectStore({ endpoint: 'https://x', bucket: '' }), (e) => e.code === 'BUCKET_INVALID');
  assert.throws(() => createS3ObjectStore({ endpoint: 'https://x', bucket: 'b', fetchImpl: null }), (e) => e.code === 'FETCH_INVALID');
  assert.throws(() => createS3ObjectStore({ endpoint: 'https://x', bucket: 'b', accessKeyId: '' }), (e) => e.code === 'CREDENTIAL_INVALID');
});

test('maxBytes 上限：限内通过、超限拒绝 BODY_TOO_LARGE；非法配置抛 MAX_BYTES_INVALID', async () => {
  const mem = createMemoryObjectStore({ maxBytes: 4 });
  mem.put('k1', 'abc');
  assert.throws(() => mem.put('k2', 'abcdef'), (e) => e.code === 'BODY_TOO_LARGE' && /超过上限/.test(e.message));

  const fsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-f05-max-'));
  try {
    const fsStore = createFsObjectStore({ root: fsRoot, maxBytes: 4 });
    await fsStore.put('k1', 'abc');
    await assert.rejects(() => fsStore.put('k2', 'abcdef'), (e) => e.code === 'BODY_TOO_LARGE');
  } finally {
    await fs.rm(fsRoot, { recursive: true, force: true });
  }

  const s3 = createS3ObjectStore({
    endpoint: 'https://s3.example.com', bucket: 'assets', maxBytes: 4,
    fetchImpl: async () => ({ status: 200, headers: headersFrom({}), arrayBuffer: async () => new ArrayBuffer(0) }),
  });
  await s3.put('k1', 'abc');
  await assert.rejects(() => s3.put('k2', 'abcdef'), (e) => e.code === 'BODY_TOO_LARGE');

  const cfgRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'kaiwu-f05-cfg-'));
  try {
    for (const factory of [
      (cfg) => createMemoryObjectStore(cfg),
      (cfg) => createFsObjectStore({ root: cfgRoot, ...cfg }),
      (cfg) => createS3ObjectStore({ endpoint: 'https://x', bucket: 'b', ...cfg }),
    ]) {
      assert.throws(() => factory({ maxBytes: 0 }), (e) => e.code === 'MAX_BYTES_INVALID');
      assert.throws(() => factory({ maxBytes: -2 }), (e) => e.code === 'MAX_BYTES_INVALID');
      assert.throws(() => factory({ maxBytes: 1.5 }), (e) => e.code === 'MAX_BYTES_INVALID');
    }
  } finally {
    await fs.rm(cfgRoot, { recursive: true, force: true });
  }
});
