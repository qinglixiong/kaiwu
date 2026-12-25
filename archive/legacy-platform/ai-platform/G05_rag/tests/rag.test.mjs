/**
 * G05 检索增强层单测：正常/边界/失败/确定性。
 * 运行：node --test ai-platform/G05_rag/tests/rag.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RagError,
  chunkText,
  cosineSimilarity,
  createHashingEmbedder,
  createRagPipeline,
  createVectorStore,
  embedTokens,
} from '../src/index.mjs';

test('chunkText：短文本单块；空/空白文本返回空数组；CRLF 归一；参数校验', () => {
  assert.deepEqual(chunkText('短文本'), [{ index: 0, text: '短文本' }]);
  assert.deepEqual(chunkText('   \n\n  '), []);
  assert.deepEqual(chunkText(''), []);
  assert.deepEqual(chunkText('a\r\nb'), [{ index: 0, text: 'a\nb' }]);
  assert.throws(() => chunkText(1), (e) => e instanceof RagError && e.code === 'INVALID_ARGUMENT');
  assert.throws(() => chunkText('x', { maxChars: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => chunkText('x', { overlap: -1 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => chunkText('x', { maxChars: 10, overlap: 10 }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('chunkText：优先在段落/句号边界切分，每块 ≤ maxChars，块序号连续', () => {
  const text = '第一段内容。\n\n第二段内容很长很长，需要在句号处断开。第三句也在这里。';
  for (const maxChars of [12, 16, 20, 30]) {
    const chunks = chunkText(text, { maxChars, overlap: 0 });
    assert.ok(chunks.length >= 2);
    chunks.forEach((c, i) => {
      assert.equal(c.index, i);
      assert.ok(c.text.length <= maxChars, `块 ${i} 超长：${c.text.length} > ${maxChars}`);
      assert.ok(c.text.trim().length > 0);
    });
    const joined = chunks.map((c) => c.text).join('');
    for (const ch of '第一段第二段第三句') assert.ok(joined.includes(ch));
  }
  // 句号边界优先：maxChars=12 时第一块应在“。”处结束而不是硬切到字中间
  const first = chunkText(text, { maxChars: 12, overlap: 0 })[0].text;
  assert.ok(first.endsWith('。'), `期望在句号处断开，实际：${first}`);
});

test('chunkText：overlap 让下一块以“上一块尾部片段”开头，且总长仍 ≤ maxChars；无空格英文长串硬切', () => {
  const text = '甲'.repeat(30);
  const chunks = chunkText(text, { maxChars: 10, overlap: 3 });
  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].text, '甲'.repeat(10));
  for (const c of chunks) assert.ok(c.text.length <= 10);
  // 重叠区（字符相同无法区分位置），改用可辨识字符验证
  const seq = 'abcdefghijklmnopqrstuvwxyz';
  const c2 = chunkText(seq, { maxChars: 10, overlap: 4 });
  // 第 2 块装满预算（10 字符）无法再前缀上一块尾部；第 3 块只有 6 字符，可带上前一块尾 4 字符 'qrst'
  assert.deepEqual(c2.map((c) => c.text), ['abcdefghij', 'klmnopqrst', 'qrstuvwxyz']);
  for (const c of c2) assert.ok(c.text.length <= 10);
  // 确定性
  assert.deepEqual(chunkText(seq, { maxChars: 10, overlap: 4 }), c2);
});

test('embedTokens 与 createHashingEmbedder：确定性、维度、L2 近似归一、相同文本相同向量、不同文本不同向量', () => {
  assert.deepEqual(embedTokens('BV2.5 铜线 铜线'), ['bv2', '5', '铜', '铜线', '线', '铜', '铜线', '线']);
  const emb = createHashingEmbedder({ dimensions: 64 });
  const v1 = emb.embed('铜线价格 168 元');
  const v2 = emb.embed('铜线价格 168 元');
  assert.deepEqual(v1, v2);
  assert.equal(v1.length, 64);
  const norm = Math.sqrt(v1.reduce((s, x) => s + x * x, 0));
  assert.ok(Math.abs(norm - 1) < 1e-6);
  const v3 = emb.embed('瓷砖报价');
  assert.notDeepEqual(v1, v3);
  assert.deepEqual(emb.embedBatch(['a', 'b']), [emb.embed('a'), emb.embed('b')]);
  assert.deepEqual(emb.embed(''), new Array(64).fill(0));
  assert.throws(() => emb.embed(1), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => emb.embedBatch('x'), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createHashingEmbedder({ dimensions: 2 }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('cosineSimilarity：同向 1、正交 0、反向 -1、零向量 0；维度不一致/非法数值报错', () => {
  assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([1, 0], [-1, 0]), -1);
  assert.equal(cosineSimilarity([0, 0], [1, 2]), 0);
  assert.throws(() => cosineSimilarity([1, 0], [1, 0, 0]), (e) => e.code === 'EMBEDDING_DIM_MISMATCH');
  assert.throws(() => cosineSimilarity([1, NaN], [1, 1]), (e) => e.code === 'EMBEDDING_INVALID');
  assert.throws(() => cosineSimilarity('x', [1]), (e) => e.code === 'EMBEDDING_INVALID');
});

test('向量库：add/get/delete/size；检索按相似度降序、topK 生效；返回副本隔离', () => {
  const store = createVectorStore({ embedder: createHashingEmbedder({ dimensions: 128 }), now: () => 1000 });
  const r = store.add('a', { text: 'BV2.5 平方铜线今日报价 168 元一卷', metadata: { docId: 'd1' } });
  assert.deepEqual(r, { id: 'a', dimensions: 128, updatedAt: 1000 });
  store.add('b', { text: '800x800 抛釉瓷砖报价 45 元一片', metadata: { docId: 'd2' } });
  store.add('c', { text: '304 不锈钢螺丝 M4x30 报价 0.12 元一颗', metadata: { docId: 'd3' } });
  assert.equal(store.size(), 3);
  assert.equal(store.dimensions(), 128);

  const top = store.search('铜线一卷多少钱', { topK: 2 });
  assert.equal(top.length, 2);
  assert.equal(top[0].id, 'a');
  assert.ok(top[0].score >= top[1].score);
  assert.equal(top[0].metadata.docId, 'd1');
  const one = store.search('瓷砖', { topK: 1 });
  assert.equal(one[0].id, 'b');

  const got = store.get('a');
  got.metadata.docId = 'hack';
  assert.equal(store.get('a').metadata.docId, 'd1');
  assert.equal(store.get('missing'), null);
  assert.equal(store.delete('a'), true);
  assert.equal(store.delete('a'), false);
  assert.equal(store.size(), 2);
  // 重新 upsert 同 id 覆盖
  store.add('b', { text: '瓷砖 900x900 大板' });
  assert.equal(store.size(), 2);
  assert.match(store.get('b').text, /900x900/);
});

test('向量库：minScore、元数据对象/函数过滤、同分按 id 升序；支持直接传向量查询', () => {
  const dims = 16;
  const fixed = {
    dimensions: dims,
    embed(text) {
      const v = new Array(dims).fill(0);
      v[text === 'x' ? 0 : 1] = 1;
      return v;
    },
  };
  const store = createVectorStore({ embedder: fixed });
  store.add('z', { text: 'x', metadata: { kind: 'a', n: 1 } });
  store.add('a', { text: 'x', metadata: { kind: 'a', n: 2 } });
  store.add('m', { text: 'y', metadata: { kind: 'b', n: 1 } });
  const all = store.search('x', { topK: 10, minScore: 0.5 });
  assert.deepEqual(all.map((r) => r.id), ['a', 'z']); // 同分按 id 升序
  assert.deepEqual(store.search('x', { topK: 10, filter: { kind: 'a', n: 2 } }).map((r) => r.id), ['a']);
  assert.deepEqual(store.search('x', { topK: 10, filter: (md) => md.n === 1 }).map((r) => r.id), ['z', 'm']); // z 相似度 1 > m 相似度 0
  assert.deepEqual(store.search([0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], { topK: 10 })[0].id, 'm');
  assert.throws(() => store.search('x', { topK: 10, filter: 'bad' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => store.search('x', { topK: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => store.search('x', { topK: 1, minScore: 'x' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => store.search('  '), (e) => e.code === 'INVALID_ARGUMENT');
});

test('向量库：嵌入维度变化/非法向量/参数校验报错', () => {
  let out = [1, 0];
  const store = createVectorStore({ embedder: { embed: () => out } });
  store.add('a', { text: 'x' });
  assert.equal(store.dimensions(), 2);
  out = [1, 0, 0];
  assert.throws(() => store.add('b', { text: 'x' }), (e) => e.code === 'EMBEDDING_DIM_MISMATCH');
  assert.throws(() => store.search([1, 0, 0]), (e) => e.code === 'EMBEDDING_DIM_MISMATCH');
  out = [1, NaN];
  assert.throws(() => store.add('b', { text: 'x' }), (e) => e.code === 'EMBEDDING_INVALID');
  out = 'bad';
  assert.throws(() => store.add('b', { text: 'x' }), (e) => e.code === 'EMBEDDING_INVALID');
  assert.throws(() => createVectorStore({}), (e) => e.code === 'INVALID_ARGUMENT');
  const ok = createVectorStore({ embedder: createHashingEmbedder({ dimensions: 16 }) });
  assert.throws(() => ok.add('', { text: 'x' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => ok.add('a', { text: '' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => ok.add('a', { text: 'x', metadata: [] }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('RAG 管道：ingest 切块入库并带 docId/chunkIndex 元数据；重复入库清理旧块；remove 按文档删除', () => {
  const store = createVectorStore({ embedder: createHashingEmbedder({ dimensions: 128 }) });
  const rag = createRagPipeline({ store, maxChars: 20, overlap: 0 });
  const text = '第一段：BV2.5 铜线报价 168 元。第二段：铜线规格与用途说明。第三段：注意事项。';
  const res = rag.ingest('d1', text, { metadata: { source: 'price-list' } });
  assert.equal(res.docId, 'd1');
  assert.ok(res.chunks >= 2);
  assert.deepEqual(res.ids, res.ids.map((_, i) => `d1#${i}`));
  assert.equal(store.size(), res.chunks);
  assert.deepEqual(store.get('d1#0').metadata, { source: 'price-list', docId: 'd1', chunkIndex: 0 });
  assert.deepEqual(rag.docs(), ['d1']);

  // 内容变短后重新入库：旧的多余块被清理
  const shorter = rag.ingest('d1', '只有一句话。', { metadata: { source: 'price-list' } });
  assert.equal(shorter.chunks, 1);
  assert.equal(store.size(), 1);
  assert.equal(store.get('d1#1'), null);

  assert.equal(rag.remove('d1'), 1);
  assert.equal(store.size(), 0);
  assert.equal(rag.remove('d1'), 0);
  assert.throws(() => rag.ingest('', 'x'), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => rag.ingest('d', '   '), (e) => e.code === 'DOCUMENT_INVALID');
  assert.throws(() => rag.ingest('d', 'x', { metadata: [] }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('RAG 管道：中文查询检索命中正确文档，返回 docId/chunkIndex/score 且分数降序', () => {
  const store = createVectorStore({ embedder: createHashingEmbedder({ dimensions: 256 }) });
  const rag = createRagPipeline({ store, topK: 3 });
  rag.ingest('d1', 'BV2.5 平方铜线今日报价 168 元一卷，适合家装照明回路使用。', { metadata: { category: '电线' } });
  rag.ingest('d2', '800x800 抛釉瓷砖报价 45 元一片，适用于客厅地面铺贴。', { metadata: { category: '瓷砖' } });
  rag.ingest('d3', '304 不锈钢自攻螺丝 M4x30 报价 0.12 元一颗，用于板材固定。', { metadata: { category: '五金' } });

  const q1 = rag.retrieve('铜线多少钱一卷');
  assert.equal(q1.results[0].docId, 'd1');
  assert.equal(q1.results[0].chunkIndex, 0);
  assert.equal(q1.results[0].metadata.category, '电线');
  for (let i = 1; i < q1.results.length; i += 1) assert.ok(q1.results[i - 1].score >= q1.results[i].score);

  assert.equal(rag.retrieve('瓷砖 客厅 地面').results[0].docId, 'd2');
  assert.equal(rag.retrieve('自攻螺丝 M4x30').results[0].docId, 'd3');
  // 元数据过滤
  assert.deepEqual(rag.retrieve('报价', { filter: { category: '五金' } }).results.map((r) => r.docId), ['d3']);
  assert.deepEqual(rag.retrieve('报价', { topK: 2 }).results.length, 2);
  // 阈值过滤：高阈值把无关查询滤空
  assert.deepEqual(rag.retrieve('完全无关的词语xyz', { minScore: 0.5 }).results, []);
  assert.throws(() => rag.retrieve(''), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => rag.retrieve('x', { topK: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('RAG 管道：buildContext 输出 [1][2] 编号上下文与一一对应引用；预算不足时跳过低分块且不再使用其后的编号', () => {
  const store = createVectorStore({ embedder: createHashingEmbedder({ dimensions: 256 }) });
  const rag = createRagPipeline({ store, topK: 3 });
  rag.ingest('d1', 'BV2.5 铜线报价 168 元一卷。');
  rag.ingest('d2', 'BV2.5 铜线规格表说明。');
  rag.ingest('d3', '铜线的常见用途介绍。');
  const ctx = rag.buildContext('BV2.5 铜线报价');
  assert.equal(ctx.used, ctx.citations.length);
  assert.ok(ctx.used >= 1);
  ctx.citations.forEach((c, i) => {
    assert.equal(c.marker, `[${i + 1}]`);
    assert.ok(ctx.context.includes(`${c.marker} `));
    assert.equal(typeof c.docId, 'string');
    assert.equal(typeof c.score, 'number');
  });
  assert.deepEqual(ctx.skipped, []);
  // 预算只够第一块
  const first = ctx.results[0];
  const budget = 4 + first.text.length;
  const tight = rag.buildContext('BV2.5 铜线报价', { maxChars: budget });
  assert.equal(tight.used, 1);
  assert.equal(tight.context, `[1] ${first.text}`);
  assert.equal(tight.citations.length, 1);
  assert.ok(tight.skipped.length >= 1);
  assert.ok(!tight.context.includes('[2]'));
  // 预算连第一块都放不下
  const none = rag.buildContext('BV2.5 铜线报价', { maxChars: 2 });
  assert.equal(none.used, 0);
  assert.equal(none.context, '');
  assert.deepEqual(none.citations, []);
});

test('RAG 管道：端到端确定性（重复执行 id/顺序/分数/上下文完全一致）与配置校验', () => {
  const make = () => createRagPipeline({ store: createVectorStore({ embedder: createHashingEmbedder({ dimensions: 128 }) }), topK: 5 });
  const run = (rag) => {
    rag.ingest('a', '螺丝 M4 报价 0.12 元。');
    rag.ingest('b', '铜线 BV2.5 报价 168 元。');
    return rag.buildContext('铜线和螺丝报价');
  };
  assert.deepEqual(run(make()), run(make()));

  assert.throws(() => createRagPipeline({}), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createRagPipeline({ store: { add() {} } }), (e) => e.code === 'INVALID_ARGUMENT');
  const store = createVectorStore({ embedder: createHashingEmbedder({ dimensions: 32 }) });
  assert.throws(() => createRagPipeline({ store, topK: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createRagPipeline({ store, minScore: 'x' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createRagPipeline({ store, maxChars: 10, overlap: 10 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createRagPipeline({ store, maxContextChars: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
});