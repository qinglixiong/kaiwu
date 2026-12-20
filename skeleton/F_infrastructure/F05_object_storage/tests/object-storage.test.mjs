/**
 * F05 对象存储与媒体层单测：正常/边界/失败/确定性。
 * 运行：node --test F_infrastructure/F05_object_storage/tests/object-storage.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import {
  ObjectStoreError,
  createMemoryObjectStore,
  createPresignedUrl,
  signPresigned,
  verifyPresignedUrl,
} from '../src/index.mjs';

const sha256 = (s) => createHash('sha256').update(s).digest('hex');
const SECRET = 'presign-secret';

test('put/get/head/delete 闭环：字符串与字节、etag=sha256、metadata/contentType/lastModified', () => {
  let clock = 1000;
  const store = createMemoryObjectStore({ now: () => clock });
  const m1 = store.put('docs/a.txt', '你好', { contentType: 'text/plain', metadata: { owner: 'u1' } });
  assert.deepEqual(m1, { key: 'docs/a.txt', size: 6, etag: sha256('你好'), contentType: 'text/plain', metadata: { owner: 'u1' }, lastModified: 1000 });
  clock = 2000;
  const bytes = new Uint8Array([1, 2, 3]);
  const m2 = store.put('bin/b.dat', bytes);
  assert.equal(m2.size, 3);
  assert.equal(m2.etag, sha256(Buffer.from([1, 2, 3])));
  assert.equal(m2.contentType, 'application/octet-stream');

  const got = store.get('docs/a.txt');
  assert.equal(got.body.toString('utf8'), '你好');
  assert.deepEqual(got.metadata, { owner: 'u1' });
  assert.equal(got.size, 6);
  assert.deepEqual(store.head('bin/b.dat'), m2);
  assert.equal(store.get('missing'), null);
  assert.equal(store.head('missing'), null);
  assert.equal(store.delete('docs/a.txt'), true);
  assert.equal(store.delete('docs/a.txt'), false);
  assert.equal(store.get('docs/a.txt'), null);
  assert.equal(store.bucket, 'default');
});

test('读写隔离：写入后修改源字节不影响存储；读取出的 body/metadata 修改不影响存储', () => {
  const store = createMemoryObjectStore();
  const src = Buffer.from('abc');
  store.put('k', src);
  src[0] = 0x7a;
  const g1 = store.get('k');
  assert.equal(g1.body.toString(), 'abc');
  g1.body[0] = 0x7a;
  g1.metadata.x = 1;
  const g2 = store.get('k');
  assert.equal(g2.body.toString(), 'abc');
  assert.deepEqual(g2.metadata, {});
});

test('覆盖写：etag 与 lastModified 更新；条件写入 ifAbsent / ifMatch 防并发覆盖', () => {
  let clock = 10;
  const store = createMemoryObjectStore({ now: () => clock });
  const first = store.put('a', 'v1', { ifAbsent: true });
  assert.throws(() => store.put('a', 'v2', { ifAbsent: true }), (e) => e instanceof ObjectStoreError && e.code === 'PRECONDITION_FAILED');
  clock = 20;
  const second = store.put('a', 'v2', { ifMatch: first.etag });
  assert.notEqual(second.etag, first.etag);
  assert.equal(second.lastModified, 20);
  assert.throws(() => store.put('a', 'v3', { ifMatch: first.etag }), (e) => e.code === 'PRECONDITION_FAILED');
  assert.throws(() => store.put('nope', 'v', { ifMatch: first.etag }), (e) => e.code === 'PRECONDITION_FAILED');
  assert.throws(() => store.put('a', 'v3', { ifAbsent: true, ifMatch: second.etag }), (e) => e.code === 'PRECONDITION_INVALID');
  assert.equal(store.get('a').body.toString(), 'v2');
});

test('list：前缀过滤、字典序、continuationToken 分页完整无重复，末页 token 为 null', () => {
  const store = createMemoryObjectStore();
  for (const k of ['b/2', 'a/3', 'a/1', 'b/1', 'c', 'a/2']) store.put(k, k);
  const all = store.list();
  assert.deepEqual(all.objects.map((o) => o.key), ['a/1', 'a/2', 'a/3', 'b/1', 'b/2', 'c']);
  assert.equal(all.nextContinuationToken, null);

  assert.deepEqual(store.list({ prefix: 'a/' }).objects.map((o) => o.key), ['a/1', 'a/2', 'a/3']);
  assert.deepEqual(store.list({ prefix: 'zzz' }).objects, []);

  const page1 = store.list({ limit: 2 });
  assert.deepEqual(page1.objects.map((o) => o.key), ['a/1', 'a/2']);
  assert.ok(page1.nextContinuationToken);
  const page2 = store.list({ limit: 2, continuationToken: page1.nextContinuationToken });
  assert.deepEqual(page2.objects.map((o) => o.key), ['a/3', 'b/1']);
  const page3 = store.list({ limit: 2, continuationToken: page2.nextContinuationToken });
  assert.deepEqual(page3.objects.map((o) => o.key), ['b/2', 'c']);
  assert.equal(page3.nextContinuationToken, null);
  // 恰好整除时不返回多余 token
  const exact = store.list({ limit: 3 });
  const exact2 = store.list({ limit: 3, continuationToken: exact.nextContinuationToken });
  assert.equal(exact2.objects.length, 3);
  assert.equal(exact2.nextContinuationToken, null);

  assert.throws(() => store.list({ limit: 0 }), (e) => e.code === 'LIMIT_INVALID');
  assert.throws(() => store.list({ limit: 1001 }), (e) => e.code === 'LIMIT_INVALID');
  assert.throws(() => store.list({ continuationToken: '!!!not-valid-token' }), (e) => e.code === 'LIST_TOKEN_INVALID');
  assert.throws(() => store.list({ prefix: 1 }), (e) => e.code === 'PREFIX_INVALID');
});

test('校验：非法 key/body/contentType/metadata/now/bucket 抛 ObjectStoreError', () => {
  const store = createMemoryObjectStore();
  for (const key of ['', '/a', 'a/', 'a//b', 'a/../b', 'a/./b', 'a\u0000b', 'x'.repeat(1025)]) {
    assert.throws(() => store.put(key, 'x'), (e) => e instanceof ObjectStoreError && e.code === 'OBJECT_KEY_INVALID', `key=${JSON.stringify(key)}`);
  }
  assert.throws(() => store.put('ok', 123), (e) => e.code === 'BODY_INVALID');
  assert.throws(() => store.put('ok', 'x', { contentType: '' }), (e) => e.code === 'CONTENT_TYPE_INVALID');
  assert.throws(() => store.put('ok', 'x', { metadata: [] }), (e) => e.code === 'METADATA_INVALID');
  assert.throws(() => createMemoryObjectStore({ now: 1 }), (e) => e.code === 'NOW_INVALID');
  assert.throws(() => createMemoryObjectStore({ bucket: '' }), (e) => e.code === 'BUCKET_INVALID');
  assert.throws(() => createMemoryObjectStore({ presignSecret: '' }), (e) => e.code === 'PRESIGN_SECRET_INVALID');
  assert.equal(store.get('a/b/c'), null);
});

test('分片上传：乱序上传、完成前不可见、complete 按 partNumber 升序拼接且 etag=整体 sha256', () => {
  let clock = 1;
  const store = createMemoryObjectStore({ now: () => clock, idFactory: () => 'up-1' });
  const { uploadId, key } = store.createMultipartUpload('media/big.bin', { contentType: 'application/octet-stream', metadata: { src: 'cam' } });
  assert.deepEqual({ uploadId, key }, { uploadId: 'up-1', key: 'media/big.bin' });
  assert.equal(store.get('media/big.bin'), null);
  const p2 = store.uploadPart({ uploadId, partNumber: 2, body: 'WORLD' });
  const p1 = store.uploadPart({ uploadId, partNumber: 1, body: 'HELLO-' });
  assert.equal(p1.etag, sha256('HELLO-'));
  assert.equal(p2.etag, sha256('WORLD'));
  assert.equal(store.get('media/big.bin'), null);
  assert.deepEqual(store.list().objects, []);
  clock = 99;
  const meta = store.completeMultipartUpload({ uploadId, parts: [p2, p1] });
  assert.equal(meta.etag, sha256('HELLO-WORLD'));
  assert.equal(meta.size, 11);
  assert.equal(meta.lastModified, 99);
  assert.equal(meta.contentType, 'application/octet-stream');
  assert.deepEqual(meta.metadata, { src: 'cam' });
  assert.equal(store.get('media/big.bin').body.toString(), 'HELLO-WORLD');
  // 完成后 uploadId 失效
  assert.throws(() => store.uploadPart({ uploadId, partNumber: 3, body: 'x' }), (e) => e.code === 'UPLOAD_NOT_FOUND');
});

test('分片上传：listParts 分页与 partNumberMarker；覆盖已有对象；abort 丢弃分片', () => {
  const store = createMemoryObjectStore({ idFactory: (() => { let n = 0; return () => `up-${++n}`; })() });
  store.put('k', 'old');
  const { uploadId } = store.createMultipartUpload('k');
  for (let i = 1; i <= 4; i += 1) store.uploadPart({ uploadId, partNumber: i, body: `p${i}` });
  const l1 = store.listParts(uploadId, { maxParts: 2 });
  assert.deepEqual(l1.parts.map((p) => p.partNumber), [1, 2]);
  assert.equal(l1.nextPartNumberMarker, 2);
  const l2 = store.listParts(uploadId, { maxParts: 2, partNumberMarker: 2 });
  assert.deepEqual(l2.parts.map((p) => p.partNumber), [3, 4]);
  assert.equal(l2.nextPartNumberMarker, null);
  assert.throws(() => store.listParts('nope'), (e) => e.code === 'UPLOAD_NOT_FOUND');
  assert.throws(() => store.listParts(uploadId, { maxParts: 0 }), (e) => e.code === 'LIMIT_INVALID');
  const done = store.completeMultipartUpload({ uploadId, parts: [1, 2, 3, 4].map((n) => ({ partNumber: n, etag: store.listParts(uploadId, { maxParts: 10 }).parts[n - 1].etag })) });
  assert.equal(done.size, 8);
  assert.equal(store.get('k').body.toString(), 'p1p2p3p4');

  const { uploadId: id2 } = store.createMultipartUpload('k2');
  store.uploadPart({ uploadId: id2, partNumber: 1, body: 'x' });
  assert.equal(store.abortMultipartUpload(id2), true);
  assert.equal(store.abortMultipartUpload(id2), false);
  assert.equal(store.get('k2'), null);
});

test('分片上传失败路径：缺片/不连续/etag 不匹配/多余已传片/非法 partNumber/重复 uploadId', () => {
  let n = 0;
  const store = createMemoryObjectStore({ idFactory: () => `up-${++n}` });
  const { uploadId } = store.createMultipartUpload('obj');
  const p1 = store.uploadPart({ uploadId, partNumber: 1, body: 'a' });
  const p2 = store.uploadPart({ uploadId, partNumber: 2, body: 'b' });
  assert.throws(() => store.completeMultipartUpload({ uploadId, parts: [] }), (e) => e.code === 'PARTS_INVALID');
  assert.throws(() => store.completeMultipartUpload({ uploadId, parts: [p1] }), (e) => e.code === 'PARTS_INVALID'); // 有未列入的片 2
  assert.throws(() => store.completeMultipartUpload({ uploadId, parts: [p1, p1] }), (e) => e.code === 'PARTS_INVALID'); // 重复 partNumber
  assert.throws(() => store.completeMultipartUpload({ uploadId, parts: [{ partNumber: 1, etag: 'bad' }, p2] }), (e) => e.code === 'PART_ETAG_MISMATCH');
  assert.throws(() => store.completeMultipartUpload({ uploadId, parts: [{ partNumber: 1, etag: p1.etag }, { partNumber: 3, etag: 'x' }] }), (e) => e.code === 'PARTS_INVALID');
  assert.throws(() => store.completeMultipartUpload({ uploadId, parts: [{ partNumber: 1, etag: p1.etag }] }), (e) => e.code === 'PARTS_INVALID');
  assert.equal(store.get('obj'), null, '失败的 complete 不应产生对象');

  // 缺片：只传了 1 和 3，勾选 1,2,3 → 第 2 片缺失
  const u2 = store.createMultipartUpload('obj2').uploadId;
  const q1 = store.uploadPart({ uploadId: u2, partNumber: 1, body: 'a' });
  const q3 = store.uploadPart({ uploadId: u2, partNumber: 3, body: 'c' });
  assert.throws(() => store.completeMultipartUpload({ uploadId: u2, parts: [q1, { partNumber: 2, etag: 'x' }, q3] }), (e) => e.code === 'PART_MISSING');

  assert.throws(() => store.uploadPart({ uploadId, partNumber: 0, body: 'x' }), (e) => e.code === 'PART_NUMBER_INVALID');
  assert.throws(() => store.uploadPart({ uploadId, partNumber: 10001, body: 'x' }), (e) => e.code === 'PART_NUMBER_INVALID');
  assert.throws(() => store.uploadPart({ uploadId, partNumber: 1, body: 5 }), (e) => e.code === 'BODY_INVALID');
  const dup = createMemoryObjectStore({ idFactory: () => 'same' });
  dup.createMultipartUpload('a');
  assert.throws(() => dup.createMultipartUpload('b'), (e) => e.code === 'UPLOAD_ID_INVALID');
});

test('预签名 URL：与独立 HMAC 复算一致；GET/PUT 验签通过；中文与空格 key 正确编码', () => {
  const now = () => 1700000000 * 1000;
  const url = createPresignedUrl({ secret: SECRET, method: 'PUT', key: 'dir/文件 1.txt', bucket: 'assets', expiresInSec: 600, now });
  const u = new URL(url);
  assert.equal(u.origin, 'https://objects.local');
  assert.equal(u.searchParams.get('X-Kaiwu-Method'), 'PUT');
  assert.equal(u.searchParams.get('X-Kaiwu-Expires'), String(1700000600));
  // 用 node:crypto 按公式独立复算 HMAC-SHA256
  const expected = createHmac('sha256', SECRET).update('PUT\ndir/文件 1.txt\n1700000600', 'utf8').digest('hex');
  assert.equal(signPresigned({ secret: SECRET, method: 'PUT', key: 'dir/文件 1.txt', expiresAt: 1700000600 }), expected);

  const verified = verifyPresignedUrl(url, { secret: SECRET, method: 'PUT', now: () => (1700000000 + 599) * 1000 });
  assert.deepEqual(verified, { ok: true, bucket: 'assets', key: 'dir/文件 1.txt', method: 'PUT', expiresAt: 1700000600 });
  assert.throws(() => verifyPresignedUrl(url, { secret: SECRET, method: 'GET', now }), (e) => e.code === 'PRESIGN_SIGNATURE_INVALID');
});

test('预签名 URL：过期、篡改 key/方法/签名/过期时间/secret 均拒绝', () => {
  const now = () => 1700000000 * 1000;
  const url = createPresignedUrl({ secret: SECRET, method: 'GET', key: 'a/b.txt', expiresInSec: 60, now });
  const at = (offset) => () => (1700000000 + offset) * 1000;
  assert.equal(verifyPresignedUrl(url, { secret: SECRET, now: at(60) }).ok, true, '到期时刻整点仍有效');
  assert.throws(() => verifyPresignedUrl(url, { secret: SECRET, now: at(61) }), (e) => e.code === 'PRESIGN_URL_EXPIRED');
  assert.throws(() => verifyPresignedUrl(url, { secret: 'wrong', now: at(1) }), (e) => e.code === 'PRESIGN_SIGNATURE_INVALID');

  const tamperedKey = url.replace('a/b.txt', 'a/c.txt');
  assert.throws(() => verifyPresignedUrl(tamperedKey, { secret: SECRET, now: at(1) }), (e) => e.code === 'PRESIGN_SIGNATURE_INVALID');
  const tamperedMethod = url.replace('X-Kaiwu-Method=GET', 'X-Kaiwu-Method=PUT');
  assert.throws(() => verifyPresignedUrl(tamperedMethod, { secret: SECRET, now: at(1) }), (e) => e.code === 'PRESIGN_SIGNATURE_INVALID');
  const tamperedExpiry = url.replace('X-Kaiwu-Expires=1700000060', 'X-Kaiwu-Expires=1800000060');
  assert.throws(() => verifyPresignedUrl(tamperedExpiry, { secret: SECRET, now: at(1) }), (e) => e.code === 'PRESIGN_SIGNATURE_INVALID');
  const tamperedSig = url.replace(/X-Kaiwu-Signature=[0-9a-f]+/, `X-Kaiwu-Signature=${'0'.repeat(64)}`);
  assert.throws(() => verifyPresignedUrl(tamperedSig, { secret: SECRET, now: at(1) }), (e) => e.code === 'PRESIGN_SIGNATURE_INVALID');

  assert.throws(() => verifyPresignedUrl('not a url', { secret: SECRET, now }), (e) => e.code === 'PRESIGN_URL_INVALID');
  assert.throws(() => verifyPresignedUrl('https://objects.local/b/k', { secret: SECRET, now }), (e) => e.code === 'PRESIGN_URL_INVALID');
  assert.throws(() => verifyPresignedUrl('https://objects.local/b/k?X-Kaiwu-Method=GET&X-Kaiwu-Expires=abc&X-Kaiwu-Signature=00', { secret: SECRET, now }), (e) => e.code === 'PRESIGN_URL_INVALID');
  assert.throws(() => verifyPresignedUrl('https://objects.local/onlyone?X-Kaiwu-Method=GET&X-Kaiwu-Expires=1&X-Kaiwu-Signature=00', { secret: SECRET, now }), (e) => e.code === 'PRESIGN_URL_INVALID');
  assert.throws(() => verifyPresignedUrl(url, { secret: '', now }), (e) => e.code === 'PRESIGN_SECRET_INVALID');
});

test('预签名参数校验与存储绑定方法：未配 secret 的存储拒绝预签名', () => {
  const now = () => 1700000000 * 1000;
  assert.throws(() => createPresignedUrl({ secret: SECRET, method: 'DELETE', key: 'a', now }), (e) => e.code === 'PRESIGN_METHOD_INVALID');
  assert.throws(() => createPresignedUrl({ secret: SECRET, key: 'a', expiresInSec: 0, now }), (e) => e.code === 'PRESIGN_EXPIRY_INVALID');
  assert.throws(() => createPresignedUrl({ secret: SECRET, key: 'a', expiresInSec: 7 * 24 * 3600 + 1, now }), (e) => e.code === 'PRESIGN_EXPIRY_INVALID');
  assert.throws(() => createPresignedUrl({ secret: SECRET, key: 'a', bucket: '', now }), (e) => e.code === 'BUCKET_INVALID');
  assert.throws(() => signPresigned({ secret: SECRET, method: 'GET', key: 'a', expiresAt: 0 }), (e) => e.code === 'PRESIGN_EXPIRY_INVALID');

  const noSecret = createMemoryObjectStore({ now });
  assert.throws(() => noSecret.presign({ key: 'a' }), (e) => e.code === 'PRESIGN_SECRET_INVALID');
  assert.throws(() => noSecret.verifyPresigned('https://x/y?X-Kaiwu-Method=GET&X-Kaiwu-Expires=1&X-Kaiwu-Signature=00'), (e) => e.code === 'PRESIGN_SECRET_INVALID');

  const store = createMemoryObjectStore({ now, bucket: 'bkt', presignSecret: SECRET });
  store.put('a/b.txt', 'data');
  const url = store.presign({ method: 'GET', key: 'a/b.txt', expiresInSec: 30 });
  assert.match(url, /^https:\/\/objects\.local\/bkt\/a\/b\.txt\?/);
  const v = store.verifyPresigned(url, { method: 'GET' });
  assert.equal(v.key, 'a/b.txt');
  assert.equal(v.bucket, 'bkt');
  assert.throws(() => store.verifyPresigned(url, { method: 'PUT' }), (e) => e.code === 'PRESIGN_SIGNATURE_INVALID');
  assert.throws(() => store.presign({ key: '' }), (e) => e.code === 'OBJECT_KEY_INVALID');
});

test('确定性：相同时钟与输入 → 相同 etag、相同默认 URL；两个存储实例互不影响', () => {
  const a = createMemoryObjectStore({ now: () => 5 });
  const b = createMemoryObjectStore({ now: () => 5 });
  assert.deepEqual(a.put('k', 'same'), b.put('k', 'same'));
  assert.equal(createMemoryObjectStore().put('k2', 'x').etag, a.put('k2', 'x').etag);
  b.delete('k');
  assert.ok(a.get('k'));
  const u1 = createPresignedUrl({ secret: SECRET, key: 'k', now: () => 1000 });
  const u2 = createPresignedUrl({ secret: SECRET, key: 'k', now: () => 1000 });
  assert.equal(u1, u2);
});