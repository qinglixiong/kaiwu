/**
 * 表格内核契约测试：列宽规格、列语义默认、单元格规格/确认层校验、关系投影、导航权限同源。
 * 纯函数测试（不碰 DOM）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COL_AUTOFIT_MAX_PX, COL_DRAG_MIN_PX, COL_WIDTH_PRESETS, autofitWidth, colFitRange, colWidthCss, estimateTextWidth, fitWidthFromTexts } from './col-width.mjs';
import { moveKey, moveKeyTo } from './table-model.mjs';
import { columnSemanticDefaults, resolveColumnSemantic } from './column-semantic.mjs';
import { parseGateValue, validateGateDraft } from './cell-spec.mjs';
import { aggregateByParent, composeProjection, contextFilter, projectHierarchy, reverseLookup } from './projection.mjs';
import { deriveNavPermissions, filterNavByAccess } from './nav.mjs';
import { applyRowDrafts, clearDrafts, draftCount, listDraftChanges, normalizeCommitResult, scenarioCapabilities, setCellDraft, } from './table-scenario.mjs';
test('列宽：预设档落令牌，elastic 不设宽，未声明返回 undefined', () => {
    assert.equal(colWidthCss({ preset: 'datetime' }), 'var(--hs-c-table-col-datetime)');
    assert.equal(colWidthCss({ preset: 'auto' }), undefined);
    assert.equal(colWidthCss({ preset: 'elastic' }), undefined);
    assert.equal(colWidthCss(undefined), undefined);
    assert.equal(colWidthCss({}), undefined);
    assert.equal(COL_WIDTH_PRESETS.elastic.token, null);
});
test('列宽：拖拽自定义 px 优先于预设档，非法值忽略；拖拽下限为正数', () => {
    assert.equal(colWidthCss({ preset: 'datetime', px: 321.4 }), '321px');
    assert.equal(colWidthCss({ px: 200 }), '200px');
    assert.equal(colWidthCss({ preset: 'datetime', px: 0 }), 'var(--hs-c-table-col-datetime)');
    assert.equal(colWidthCss({ preset: 'datetime', px: Number.NaN }), 'var(--hs-c-table-col-datetime)');
    assert.ok(COL_DRAG_MIN_PX >= 40);
    assert.equal(autofitWidth(10), COL_DRAG_MIN_PX);
    assert.equal(autofitWidth(120, 24), 145);
    assert.equal(autofitWidth(9999, 24), COL_AUTOFIT_MAX_PX);
});
test('列序：上下移与拖拽到目标位（越界/不存在保持原序）', () => {
    assert.deepEqual(moveKey(['a', 'b', 'c'], 'b', 'up'), ['b', 'a', 'c']);
    assert.deepEqual(moveKey(['a', 'b', 'c'], 'b', 'down'), ['a', 'c', 'b']);
    assert.deepEqual(moveKey(['a', 'b', 'c'], 'a', 'up'), ['a', 'b', 'c']);
    assert.deepEqual(moveKey(['a', 'b', 'c'], 'x', 'down'), ['a', 'b', 'c']);
    assert.deepEqual(moveKeyTo(['a', 'b', 'c', 'd'], 'a', 'c'), ['b', 'c', 'a', 'd']);
    assert.deepEqual(moveKeyTo(['a', 'b', 'c', 'd'], 'd', 'b'), ['a', 'd', 'b', 'c']);
    assert.deepEqual(moveKeyTo(['a', 'b', 'c'], 'a', 'a'), ['a', 'b', 'c']);
    assert.deepEqual(moveKeyTo(['a', 'b', 'c'], 'a', 'x'), ['a', 'b', 'c']);
});
test('列宽：量宽边界显式 min/max 覆盖预设档', () => {
    assert.deepEqual(colFitRange({ preset: 'name-sm' }), { min: 112, max: 200 });
    assert.deepEqual(colFitRange({ preset: 'name-sm', min: 80, max: 150 }), { min: 80, max: 150 });
    assert.deepEqual(colFitRange({ preset: 'name-sm', min: 300, max: 150 }), { min: 300, max: 300 });
});
test('列宽：文本估算中文按 1em、拉丁按 0.6em；量宽夹在 [min,max]', () => {
    assert.ok(estimateTextWidth('中文') > estimateTextWidth('ab'));
    assert.equal(fitWidthFromTexts({ preset: 'name-sm', fit: true }, ['a']), 112);
    assert.equal(fitWidthFromTexts({ preset: 'name-sm', fit: true }, ['这是一个非常非常非常非常非常非常非常非常非常非常长的项目名称']), 200);
    const mid = fitWidthFromTexts({ preset: 'name-sm', fit: true }, ['中等长度项目名称示例'], { chrome: 24 });
    assert.ok(mid > 112 && mid < 200);
});
test('列语义：format 推默认——数值右对齐等宽、时间弱化等宽、代码等宽不弱化', () => {
    assert.equal(resolveColumnSemantic({ format: 'number' }), 'number');
    assert.deepEqual(columnSemanticDefaults({ format: 'number' }), { align: 'right', muted: undefined, mono: true });
    assert.deepEqual(columnSemanticDefaults({ format: 'dateTime' }), { align: undefined, muted: true, mono: true });
    assert.deepEqual(columnSemanticDefaults({ format: 'code' }), { align: undefined, muted: undefined, mono: true });
    assert.deepEqual(columnSemanticDefaults({ format: 'text', hasTone: true }), { align: undefined, muted: undefined, mono: undefined });
});
test('列语义：显式声明永远覆盖默认', () => {
    assert.deepEqual(columnSemanticDefaults({ format: 'number', align: 'left', mono: false, muted: true }), { align: 'left', muted: true, mono: false });
    assert.equal(resolveColumnSemantic({ semantic: 'amount', format: 'text' }), 'amount');
});
test('单元格确认层：fromText 自定义解析；缺省原样返回字符串', () => {
    const row = { price: 10 };
    assert.equal(parseGateValue(undefined, '12', row), '12');
    const gate = { fromText: (text) => Number(text) };
    assert.equal(parseGateValue(gate, '12.5', row), 12.5);
});
test('单元格确认层：空值 / 选项校验 / 自定义 validate', () => {
    const base = { entry: 'confirm' };
    const row = { price: 10 };
    assert.equal(validateGateDraft(base, '   ', row), '不能为空');
    assert.equal(validateGateDraft({ ...base, gate: { allowEmpty: true } }, '', row), undefined);
    const dict = { entry: 'confirm', gate: { input: 'dict', options: [{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }] } };
    assert.equal(validateGateDraft(dict, 'c', row), '请选择有效选项');
    assert.equal(validateGateDraft(dict, 'a', row), undefined);
    const none = { entry: 'confirm', gate: { input: 'none' } };
    assert.equal(validateGateDraft(none, '', row), undefined);
    const custom = { entry: 'confirm', gate: { input: 'none', fromText: (t) => Number(t) }, validate: (value) => (Number(value) < 0 ? '不能为负' : undefined) };
    assert.equal(validateGateDraft(custom, '-1', row), '不能为负');
    assert.equal(validateGateDraft(custom, '5', row), undefined);
});
test('投影：inherit 父子整理带深度；环不丢行且不无限递归', () => {
    const rows = [
        { id: 'a', parentId: null },
        { id: 'b', parentId: 'a' },
        { id: 'c', parentId: 'b' },
        { id: 'x', parentId: 'y' },
        { id: 'y', parentId: 'x' },
    ];
    const out = projectHierarchy(rows);
    assert.equal(out.length, 2);
    assert.deepEqual(out[0].row.id, 'a');
    assert.deepEqual(out[0].children.map((c) => [c.row.id, c.depth]), [['b', 1], ['c', 2]]);
    assert.ok(out.some((node) => node.row.id === 'x' || node.row.id === 'y'));
});
test('投影：aggregate / reverse-lookup / context-filter / compose', () => {
    const children = [
        { id: '1', pid: 'p1', qty: 2, project: 'a' },
        { id: '2', pid: 'p1', qty: 3, project: 'a' },
        { id: '3', pid: 'p2', qty: 5, project: 'b' },
    ];
    const agg = aggregateByParent(children, (c) => c.pid, (c) => c.qty, (values) => values.reduce((a, b) => a + b, 0));
    assert.equal(agg.get('p1'), 5);
    assert.equal(agg.get('p2'), 5);
    assert.deepEqual(reverseLookup(children, (c) => c.pid, 'p1').map((c) => c.id), ['1', '2']);
    assert.deepEqual(contextFilter(children, { project: 'a' }, (c, key) => c[key]).map((c) => c.id), ['1', '2']);
    const pipeline = composeProjection((rows) => rows.filter((r) => r.qty > 2), (rows) => [...rows].sort((a, b) => b.qty - a.qty));
    assert.deepEqual(pipeline([{ id: 'a', qty: 1 }, { id: 'b', qty: 4 }, { id: 'c', qty: 3 }]).map((r) => r.id), ['b', 'c']);
});
test('导航与权限同源：按 visibleWhen 裁剪；空分组隐藏；权限树从导航反推', () => {
    const sections = [
        {
            id: 'biz', title: '业务', layer: '业务分区',
            nodes: [
                {
                    id: 'g1', title: '管理', children: [
                        { id: 'p1', title: '项目表', path: '/', children: [], attrs: { visibleWhen: 'projects.view' } },
                        { id: 'p2', title: '系统设置', path: '/settings', children: [], attrs: { visibleWhen: 'settings.manage' } },
                    ],
                },
                { id: 'open', title: '帮助', path: '/help', children: [] },
                {
                    id: 'g2', title: '仅管理员', children: [
                        { id: 'p3', title: '审计', path: '/audit', children: [], attrs: { visibleWhen: 'audit.view' } },
                    ],
                },
            ],
        },
    ];
    const filtered = filterNavByAccess(sections, ['projects:*']);
    assert.equal(filtered.length, 1);
    const group = filtered[0].nodes.find((node) => node.id === 'g1');
    assert.ok(group);
    assert.deepEqual(group.children.map((c) => c.id), ['p1']);
    assert.equal(filtered[0].nodes.some((node) => node.id === 'g2'), false);
    assert.equal(filtered[0].nodes.some((node) => node.id === 'open'), true);
    const wildcard = filterNavByAccess(sections, ['*']);
    assert.equal(wildcard[0].nodes.length, 3);
    const perms = deriveNavPermissions(sections);
    assert.deepEqual(perms.map((node) => node.code), ['projects.view', 'settings.manage', 'audit.view']);
});
test('表格场景能力：browse 只读、quick-edit 提交即落、entry 草稿保存', () => {
    assert.equal(scenarioCapabilities(undefined).id, 'browse');
    const browse = scenarioCapabilities('browse');
    assert.equal(browse.editable, false);
    assert.equal(browse.keyboardGrid, false);
    assert.equal(browse.rowClickOpensDetail, true);
    const quick = scenarioCapabilities('quick-edit');
    assert.equal(quick.editable, true);
    assert.equal(quick.clickToEdit, true);
    assert.equal(quick.commit, 'immediate');
    assert.equal(quick.rowClickOpensDetail, true);
    assert.equal(quick.draftBar, false);
    assert.equal(quick.typeToEdit, false);
    const entry = scenarioCapabilities('entry');
    assert.equal(entry.editable, true);
    assert.equal(entry.clickToEdit, false);
    assert.equal(entry.commit, 'draft');
    assert.equal(entry.rowClickOpensDetail, false);
    assert.equal(entry.typeToEdit, true);
    assert.equal(entry.draftBar, true);
});
test('entry 草稿：稀疏不可变写入、同格覆盖、写回原值撤回、清空与计数', () => {
    const base = {};
    const d1 = setCellDraft(base, 'r1', 'qty', 5);
    assert.deepEqual(base, {});
    assert.equal(draftCount(d1), 1);
    const d2 = setCellDraft(d1, 'r1', 'name', '管件');
    assert.equal(draftCount(d2), 2);
    const d3 = setCellDraft(d2, 'r1', 'qty', 8);
    assert.equal(d3.r1.qty, 8);
    const d4 = setCellDraft(d3, 'r1', 'name', undefined);
    assert.deepEqual(d4, { r1: { qty: 8 } });
    const d5 = setCellDraft(d4, 'r1', 'qty', undefined);
    assert.deepEqual(d5, {});
    assert.deepEqual(clearDrafts(), {});
});
test('entry 草稿：摊平成待提交清单并跳过已不存在的行；补值不改原对象', () => {
    const rows = [{ id: 'r1', qty: 1, note: 'a' }, { id: 'r2', qty: 2, note: 'b' }];
    const key = (r) => r.id;
    const drafts = setCellDraft(setCellDraft({}, 'r2', 'qty', 9), 'gone', 'qty', 1);
    const changes = listDraftChanges(drafts, rows, key);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].rowKey, 'r2');
    assert.equal(changes[0].columnKey, 'qty');
    assert.equal(changes[0].value, 9);
    assert.equal(changes[0].row, rows[1]);
    const merged = applyRowDrafts(rows, key, drafts);
    assert.equal(merged[1].qty, 9);
    assert.equal(rows[1].qty, 2);
    assert.equal(merged[0], rows[0]);
});
test('提交结果归一：void 视为成功、失败保留理由', () => {
    assert.deepEqual(normalizeCommitResult(undefined), { ok: true });
    assert.deepEqual(normalizeCommitResult({ ok: true }), { ok: true });
    assert.deepEqual(normalizeCommitResult({ ok: false, error: '库存不足' }), { ok: false, error: '库存不足' });
});
