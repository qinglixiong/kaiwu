import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, toCsv, toCsvFromColumns } from './csv.mjs';
test('CSV 导出：逗号/引号/换行转义', () => {
    assert.equal(toCsv(['a', 'b'], [['x,y', 'he said "hi"'], ['line\nbreak', 1]]), 'a,b\n"x,y","he said ""hi"""\n"line\nbreak",1');
});
test('CSV 导入：引号、逗号、换行', () => {
    assert.deepEqual(parseCsv('a,b\n"x,y","he said ""hi"""\n"line\nbreak",1'), [
        ['a', 'b'],
        ['x,y', 'he said "hi"'],
        ['line\nbreak', '1'],
    ]);
});
test('CSV 导入：空行忽略', () => {
    assert.deepEqual(parseCsv('a,b\n\n1,2\n'), [['a', 'b'], ['1', '2']]);
});
test('parseCsv: 去掉 Excel UTF-8 BOM', () => {
    assert.deepEqual(parseCsv('\uFEFFa,b\n1,2'), [['a', 'b'], ['1', '2']]);
});
test('CSV 导出安全：公式前缀（含前置空白绕过）字符串前置单引号', () => {
    const csv = toCsv(['公式', '值'], [
        ['=SUM(A1:A2)', '=1+1'],
        ['+1', '-2'],
        ['@cmd', '\t=1+1'],
        ['  =cmd|calc', '\r@x'],
    ]);
    assert.equal(csv, [
        '公式,值',
        "'=SUM(A1:A2),'=1+1",
        "'+1,'-2",
        "'@cmd,'\t=1+1",
        `'  =cmd|calc,"'\r@x"`,
    ].join('\n'));
});
test('CSV 导出安全：表头公式同样被中和；number 负数保持原样', () => {
    assert.equal(toCsv(['=HYPERLINK("x")', 'n'], [['ok', -12.5], [null, undefined]]), `"'=HYPERLINK(""x"")",n\nok,-12.5\n,`);
});
test('CSV 导出安全：普通文本与纯数字字符串不误伤（数字字符串负号按字符串中和）', () => {
    const csv = toCsv(['a', 'b'], [['hello', 0], ['-5', '2+2'], ['safe', 'null']]);
    assert.equal(csv, "a,b\nhello,0\n'-5,2+2\nsafe,null");
});
test('CSV 导出安全：公式内容同时含逗号/引号/换行时仍正确包裹转义', () => {
    assert.equal(toCsv(['x'], [['=a,"b"\nc']]), 'x\n"\'=a,""b""\nc"');
});
test('toCsvFromColumns：按列声明取值与表头一致', () => {
    const rows = [{ name: '=evil', qty: 3 }, { name: 'ok', qty: -1 }];
    const csv = toCsvFromColumns([
        { title: '品名', value: (row) => row.name },
        { title: '数量', value: (row) => row.qty },
    ], rows);
    assert.equal(csv, "品名,数量\n'=evil,3\nok,-1");
});
