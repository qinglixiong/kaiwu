import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planCsvImport } from './table-import.mjs';
import { parseCsv } from './csv.mjs';
const columns = [
    {
        key: 'name',
        title: '品名',
        aliases: ['name', '商品名'],
        required: true,
    },
    {
        key: 'qty',
        title: '库存',
        required: true,
        parse: (raw) => {
            const value = Number(raw);
            if (!Number.isInteger(value) || value < 0)
                return { ok: false, error: '需为非负整数' };
            return value;
        },
        validate: (value) => (value > 9999 ? '不能超过 9999' : null),
    },
    {
        key: 'note',
        title: '备注',
    },
];
test('导入计划：表头按标题/别名/key 匹配（大小写与空格不敏感），未映射列给出提示', () => {
    const matrix = parseCsv(' 商品名 ,QTY,备注,额外列\n螺丝,12,加急,x\n');
    const plan = planCsvImport(matrix, columns);
    assert.deepEqual(plan.mappedColumns, [
        { key: 'name', title: '品名', index: 0 },
        { key: 'qty', title: '库存', index: 1 },
        { key: 'note', title: '备注', index: 2 },
    ]);
    assert.deepEqual(plan.unknownHeaders, ['额外列']);
    assert.equal(plan.globalErrors.length, 0);
    assert.equal(plan.canImport, true);
    assert.equal(plan.validCount, 1);
    assert.deepEqual(plan.validRows[0].values, { name: '螺丝', qty: 12, note: '加急' });
});
test('导入计划：必填列缺失时全局报错并阻止导入', () => {
    const matrix = parseCsv('品名\n螺丝\n');
    const plan = planCsvImport(matrix, columns);
    assert.deepEqual(plan.missingRequired, ['库存']);
    assert.deepEqual(plan.globalErrors, ['缺少必填列：库存']);
    assert.equal(plan.canImport, false);
});
test('导入计划：空文件/仅表头/无数据行给出明确全局错误', () => {
    assert.deepEqual(planCsvImport([], columns).globalErrors, ['CSV 文件为空']);
    assert.deepEqual(planCsvImport(parseCsv('品名,库存\n'), columns).globalErrors, ['CSV 没有数据行']);
    assert.deepEqual(planCsvImport([['', '', ''], ['1', '2', '']], columns).globalErrors, ['CSV 缺少表头']);
});
test('导入计划：空必填、解析失败、抛异常、校验失败都定位到 CSV 行号与列', () => {
    const badCols = [
        ...columns,
        {
            key: 'code',
            title: '编码',
            parse: (raw, row) => {
                if (raw === 'boom')
                    throw new Error(`第 ${row} 行坏数据`);
                return raw;
            },
            validate: (value) => (value === 'dup' ? '编码重复' : null),
        },
    ];
    const matrix = parseCsv([
        '品名,库存,编码',
        ',,A1',
        '螺丝,abc,A1',
        '螺母,5,boom',
        '垫片,5,dup',
        '完整,8,A2',
    ].join('\n'));
    const plan = planCsvImport(matrix, badCols);
    assert.equal(plan.totalRows, 5);
    assert.equal(plan.validCount, 1);
    assert.equal(plan.errorCount, 4);
    assert.equal(plan.canImport, true);
    assert.deepEqual(plan.errorRows.map((row) => row.rowNumber), [2, 3, 4, 5]);
    assert.deepEqual(plan.errorRows[0].errors, ['品名：不能为空', '库存：不能为空']);
    assert.deepEqual(plan.errorRows[1].errors, ['库存：需为非负整数']);
    assert.deepEqual(plan.errorRows[2].errors, ['编码：第 4 行坏数据']);
    assert.deepEqual(plan.errorRows[3].errors, ['编码：编码重复']);
    assert.deepEqual(plan.validRows[0].values, { name: '完整', qty: 8, code: 'A2' });
    assert.equal(plan.issues.filter((issue) => issue.row > 0).length, 5);
    assert.deepEqual(plan.issues.at(-1), { row: 5, column: 'code', columnLabel: '编码', message: '编码重复' });
});
test('导入计划：解析失败列不再调用该列 validate；其它列继续校验', () => {
    let validateCalls = 0;
    const cols = [
        { key: 'qty', title: '库存', parse: () => ({ ok: false, error: '坏数字' }), validate: () => { validateCalls += 1; return null; } },
        { key: 'name', title: '品名', validate: (value) => (value === 'bad' ? '名称非法' : null) },
    ];
    const plan = planCsvImport(parseCsv('库存,品名\n1,bad\n'), cols);
    assert.equal(validateCalls, 0);
    assert.deepEqual(plan.errorRows[0].errors, ['库存：坏数字', '品名：名称非法']);
});
test('导入计划：allowPartial=false 时只要有错误行就禁止导入', () => {
    const matrix = parseCsv('品名,库存\n好,1\n坏,x\n');
    const partial = planCsvImport(matrix, columns, { allowPartial: true });
    assert.equal(partial.canImport, true);
    const strict = planCsvImport(matrix, columns, { allowPartial: false });
    assert.equal(strict.canImport, false);
    assert.equal(strict.validCount, 1);
    assert.equal(strict.errorCount, 1);
});
test('导入计划：全部错误行时不可导入', () => {
    const plan = planCsvImport(parseCsv('品名,库存\n坏,x\n,x\n'), columns);
    assert.equal(plan.validCount, 0);
    assert.equal(plan.canImport, false);
});
test('导入计划：空白行忽略但保留 CSV 原始行号；超过上限阻止导入', () => {
    const matrix = [['品名', '库存'], ['', ''], ['好', '1'], ['   '], ['坏', 'x']];
    const plan = planCsvImport(matrix, columns);
    assert.deepEqual(plan.rows.map((row) => row.rowNumber), [3, 5]);
    assert.deepEqual(plan.errorRows.map((row) => row.rowNumber), [5]);
    const capped = planCsvImport(parseCsv('品名,库存\nA,1\nB,2\nC,3\n'), columns, { maxRows: 2 });
    assert.deepEqual(capped.globalErrors, ['数据行数 3 超过上限 2 行']);
    assert.equal(capped.canImport, false);
});
test('导入计划：首次匹配不覆盖重复表头，重复同名列取第一列', () => {
    const plan = planCsvImport(parseCsv('品名,品名,库存\n第一,第二,3\n'), columns);
    assert.equal(plan.mappedColumns[0].index, 0);
    assert.equal(plan.validRows[0].values.name, '第一');
    assert.equal(plan.validRows[0].rawValues.name, '第一');
});
