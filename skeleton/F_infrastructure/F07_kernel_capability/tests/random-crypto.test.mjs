// F07 随机/加解密/口令测试（官方向量 + 负向用例）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sha256Hex, hmacSha256Hex, pbkdf2Sha256Hex, timingSafeEqual, deriveSubkey,
  aesGcmEncrypt, aesGcmDecrypt, createAesGcmCipher,
  hashPassword, verifyPassword, createPasswordHasher, DEFAULT_PBKDF2_ITERATIONS,
  SecureRandom, FakeRandom, bytesToHex, fromHex, fromBase64Url, bytesToBase64Url,
} from '../src/index.mjs';

test('SHA-256：FIPS 180-4 官方向量', () => {
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(
    sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
    '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
  );
});

test('HMAC-SHA256：RFC 4231 官方向量', () => {
  assert.equal(
    hmacSha256Hex('Jefe', 'what do ya want for nothing?'),
    '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
  );
});

test('PBKDF2-HMAC-SHA256：官方向量（c=1/2/4096）', () => {
  assert.equal(pbkdf2Sha256Hex('password', 'salt', 1), '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b');
  assert.equal(pbkdf2Sha256Hex('password', 'salt', 2), 'ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43');
  assert.equal(pbkdf2Sha256Hex('password', 'salt', 4096), 'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a');
  assert.throws(() => pbkdf2Sha256Hex('x', 'y', 0), RangeError);
});

test('恒定时间比较：相等/不等/长度不同', () => {
  assert.equal(timingSafeEqual('abc', 'abc'), true);
  assert.equal(timingSafeEqual('abc', 'abd'), false);
  assert.equal(timingSafeEqual('abc', 'abcd'), false);
  assert.equal(timingSafeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2])), true);
  assert.equal(timingSafeEqual('密码', '密码'), true);
});

test('随机：SecureRandom 产出格式合法且不重复；FakeRandom 同种子确定', () => {
  const r = new SecureRandom();
  assert.equal(r.bytes(16).length, 16);
  assert.match(r.hex(16), /^[0-9a-f]{32}$/);
  assert.match(r.base64Url(24), /^[A-Za-z0-9_-]+$/);
  assert.match(r.uuid(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  const set = new Set(Array.from({ length: 200 }, () => r.hex(8)));
  assert.equal(set.size, 200);
  for (let i = 0; i < 200; i++) assert.ok(r.int(10) >= 0 && r.int(10) < 10);
  assert.equal(r.int(1), 0);
  assert.throws(() => r.bytes(70000), RangeError);
  assert.throws(() => r.int(0), RangeError);

  const f1 = new FakeRandom(42);
  const f2 = new FakeRandom(42);
  const f3 = new FakeRandom(43);
  assert.deepEqual(f1.bytes(16), f2.bytes(16));
  assert.notDeepEqual(new FakeRandom(42).bytes(16), f3.bytes(16));
  assert.match(new FakeRandom(1).base64Url(6), /^[A-Za-z0-9_-]+$/);
});

test('字节编码：hex / base64url 往返', () => {
  const bytes = Uint8Array.from([0, 1, 2, 250, 251, 252, 253, 254, 255, 65, 66]);
  assert.deepEqual(fromHex(bytesToHex(bytes)), bytes);
  assert.deepEqual(fromBase64Url(bytesToBase64Url(bytes)), bytes);
  assert.throws(() => fromHex('abc'), TypeError);
  assert.throws(() => fromBase64Url('!!'), TypeError);
});

test('AES-256-GCM：往返一致、AAD 绑定、篡改/错密钥必拒', async () => {
  const key = deriveSubkey('master-secret-for-test-only', 'data-encryption', 32);
  const cipher = createAesGcmCipher({ key });
  const token = await cipher.encrypt('敏感内容 hello 世界 🔐', { aad: 'tenant:1' });
  assert.match(token, /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  assert.equal(await cipher.decrypt(token, { aad: 'tenant:1' }), '敏感内容 hello 世界 🔐');

  await assert.rejects(() => cipher.decrypt(token, { aad: 'tenant:2' }), /解密失败/);
  const wrong = createAesGcmCipher({ key: new Uint8Array(32).fill(9) });
  await assert.rejects(() => wrong.decrypt(token, { aad: 'tenant:1' }), /解密失败/);
  const parts = token.split('.');
  const ct = fromBase64Url(parts[2]);
  ct[0] ^= 0xff;
  await assert.rejects(() => cipher.decrypt(`v1.${parts[1]}.${bytesToBase64Url(ct)}`, { aad: 'tenant:1' }), /解密失败/);
  await assert.rejects(() => cipher.decrypt('not-a-token'), /格式非法/);
});

test('AES-256-GCM：同明文两次加密 IV 不同；密钥长度非法拒绝', async () => {
  const key = new Uint8Array(32).fill(7);
  const a = await aesGcmEncrypt({ key, plaintext: 'same' });
  const b = await aesGcmEncrypt({ key, plaintext: 'same' });
  assert.notEqual(a.iv, b.iv);
  assert.equal(await aesGcmDecrypt({ key, ...a }), 'same');
  assert.notEqual(a.ciphertext, b.ciphertext);
  await assert.rejects(() => aesGcmEncrypt({ key: new Uint8Array(16), plaintext: 'x' }), /32 字节/);
});

test('口令哈希：加盐、可校验、错密拒绝、损坏记录不抛错', () => {
  const rec1 = hashPassword('correct horse', { iterations: 500, clock: { now: () => 12345 } });
  const rec2 = hashPassword('correct horse', { iterations: 500, clock: { now: () => 12345 } });
  assert.equal(rec1.algorithm, 'pbkdf2-sha256');
  assert.equal(rec1.iterations, 500);
  assert.equal(rec1.updatedAt, 12345);
  assert.notEqual(rec1.hash, rec2.hash, '随机盐必须使同口令哈希不同');
  assert.equal(rec1.salt.length, 32);
  assert.equal(rec1.hash.length, 64);
  assert.ok(!JSON.stringify(rec1).includes('correct horse'));
  assert.equal(verifyPassword('correct horse', rec1), true);
  assert.equal(verifyPassword('wrong horse', rec1), false);
  assert.equal(verifyPassword('x', { ...rec1, hash: 'zz' }), false);
  assert.equal(verifyPassword('x', null), false);
  assert.equal(verifyPassword('x', { ...rec1, algorithm: 'md5' }), false);
  assert.equal(verifyPassword('x', { ...rec1, iterations: 0 }), false);
  assert.throws(() => hashPassword(''), TypeError);
  assert.equal(DEFAULT_PBKDF2_ITERATIONS, 600_000);
});

test('口令哈希适配器：固定迭代、needsRehash 平滑升级', () => {
  const hasher = createPasswordHasher({ iterations: 300, clock: { now: () => 7 } });
  const rec = hasher.hash('pw123456');
  assert.equal(rec.iterations, 300);
  assert.equal(hasher.verify('pw123456', rec), true);
  assert.equal(hasher.needsRehash(rec), false);
  assert.equal(hasher.needsRehash(rec, 600_000), true);
  assert.equal(hasher.needsRehash({ ...rec, algorithm: 'old' }, 300), true);
});