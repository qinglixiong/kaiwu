import test from 'node:test';
import assert from 'node:assert/strict';
import { validateResourceInput, objectsToCsv, csvToObjects, parseCsv, CsvError } from '../src/index.mjs';

test('D01 file 字段规则：字符串/对象引用、非法形状', () => {
  const fields = [{ name: 'doc', label: '附件', type: 'file' }];
  assert.deepEqual(validateResourceInput(fields, { doc: 'a/b.txt' }).values, { doc: 'a/b.txt' });
  assert.deepEqual(validateResourceInput(fields, { doc: { key: 'a/b.txt', name: '合同', size: 3 } }).values, { doc: { key: 'a/b.txt', name: '合同', size: 3 } });
  assert.match(validateResourceInput(fields, { doc: { name: '无key' } }).errors.doc, /缺少 key/);
  assert.match(validateResourceInput(fields, { doc: { key: 'a', size: -1 } }).errors.doc, /非负整数/);
  assert.match(validateResourceInput(fields, { doc: 123 }).errors.doc, /文件 key/);
  assert.deepEqual(validateResourceInput([{ name: 'meta', type: 'json' }], { meta: '{"a":1}' }).values, { meta: { a: 1 } });
});

test('CSV 编解码：引号/逗号/换行/BOM/公式注入防护/错误列数', () => {
  const rows = [
    { name: '甲,乙', note: '含"引号"\n和换行', formula: '=1+1' },
    { name: '丙', note: '+SUM(A1)', formula: '-2' },
  ];
  const csv = objectsToCsv(['name', 'note', 'formula'], rows, { bom: true });
  assert.ok(csv.startsWith('\uFEFFname,note,formula'));
  assert.match(csv, /'=1\+1/);
  const parsed = csvToObjects(csv);
  assert.deepEqual(parsed.rows, rows, '往返还原原始数据并剥离公式防护前缀');
  assert.deepEqual(parseCsv('a,b\r\n1,2\r\n'), [['a', 'b'], ['1', '2']]);
  assert.throws(() => parseCsv('"未闭合'), (e) => e instanceof CsvError && e.code === 'CSV_QUOTE_UNCLOSED');
  assert.throws(() => csvToObjects('a,b\n1\n'), (e) => e instanceof CsvError && e.code === 'CSV_COLUMN_MISMATCH');
  assert.throws(() => csvToObjects('a,a\n1,2\n'), /重复/);
  assert.deepEqual(csvToObjects('').rows, []);
});
