import test from 'node:test';
import assert from 'node:assert/strict';
import { writeXlsx, readXlsx, XlsxError, parseZip, createFieldCipher, bytesToBase64Url, sha256 } from '../src/index.mjs';

test('F07 S30 最小 XLSX 读写：公式注入防护、损坏文件拒绝、行列上限', () => {
  const buf = writeXlsx({
    sheetName: '客户<清单>', columns: [{ name: 'name', label: '名称' }, { name: 'phone', label: '电话' }, { name: 'amount', label: '金额' }],
    rows: [{ name: '=SUM(1,2)', phone: '+86', amount: 12.5 }, { name: '正常', phone: '-', amount: 3 }],
  });
  assert.ok(parseZip(buf).has('xl/worksheets/sheet1.xml'));
  const out = readXlsx(buf);
  assert.equal(out.sheetName, '客户<清单>');
  assert.deepEqual(out.headers, ['名称', '电话', '金额']);
  assert.equal(out.rows[0]['名称'], "'=SUM(1,2)");
  assert.equal(out.rows[0]['金额'], 12.5);
  assert.equal(out.rows[1]['电话'], "'-");
  assert.throws(() => readXlsx(new Uint8Array([1, 2, 3])), (e) => e instanceof XlsxError && e.code === 'XLSX_BAD_ZIP');
  const bad = Buffer.from(buf); bad[bad.length - 30] ^= 0xff;
  assert.throws(() => readXlsx(bad), XlsxError);
  const tiny = writeXlsx({ columns: ['a'], rows: [{ a: 'x' }] });
  assert.throws(() => readXlsx(tiny, { maxRows: 1 }), (e) => e.code === 'XLSX_TOO_LARGE');
  assert.throws(() => writeXlsx({ columns: [], rows: [] }), /没有可导出的列/);
});

test('F07 S30 字段级 AES-256-GCM：AAD 绑定、密钥版本轮换', async () => {
  const k1 = bytesToBase64Url(sha256('key-one'));
  const k2 = bytesToBase64Url(sha256('key-two'));
  const v1 = createFieldCipher({ keys: { v1: k1, v2: k2 }, active: 'v1' });
  const token = await v1.encrypt('13800001234', { aad: 't1:customers:c1:phone' });
  assert.ok(token.startsWith('k:v1:'));
  assert.equal(token.includes('13800001234'), false);
  assert.equal(await v1.decrypt(token, { aad: 't1:customers:c1:phone' }), '13800001234');
  await assert.rejects(() => v1.decrypt(token, { aad: 't1:customers:c2:phone' }));
  const v2 = createFieldCipher({ keys: { v1: k1, v2: k2 }, active: 'v2' });
  const rotated = await v2.rotate(token, { aad: 't1:customers:c1:phone' });
  assert.ok(rotated.startsWith('k:v2:'));
  assert.notEqual(rotated, token);
  assert.equal(await v2.decrypt(rotated, { aad: 't1:customers:c1:phone' }), '13800001234');
  assert.equal(await v2.decrypt(token, { aad: 't1:customers:c1:phone' }), '13800001234');
});
