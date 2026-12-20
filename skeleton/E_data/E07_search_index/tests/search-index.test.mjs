/**
 * E07 搜索索引层单测：正常/边界/失败/确定性。
 * 运行：node --test E_data/E07_search_index/tests/search-index.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SearchIndexError,
  bm25TermScore,
  boundedLevenshtein,
  createSearchIndex,
  idf,
  tokenize,
} from '../src/index.mjs';

const sample = () => [
  { id: '1', title: 'Product Launch', body: 'we launch the new product today' },
  { id: '2', title: 'Release Notes', body: 'product updates and product fixes and product roadmap' },
  { id: '3', title: '中文分词指南', body: '搜索引擎需要中文分词与倒排索引' },
];

test('tokenize：英文小写切词、标点断开、全角归一', () => {
  assert.deepEqual(tokenize('Hello, World! Node.js-18'), ['hello', 'world', 'node', 'js', '18']);
  assert.deepEqual(tokenize('ＡＢＣ　１２３'), ['abc', '123']);
  assert.deepEqual(tokenize(''), []);
  assert.deepEqual(tokenize(null), []);
  assert.deepEqual(tokenize('...!!'), []);
});

test('tokenize：汉字单字＋二元组双产出，单字查询也能命中', () => {
  assert.deepEqual(tokenize('中文分词'), ['中', '中文', '文', '文分', '分', '分词', '词']);
  assert.deepEqual(tokenize('分词'), ['分', '分词', '词']);
  assert.deepEqual(tokenize('Node 中文'), ['node', '中', '中文', '文']);
});

test('add/search 基础：命中返回 id/score/doc，无命中返回空', () => {
  const index = createSearchIndex({ fields: ['title', 'body'] });
  assert.equal(index.addAll(sample()), 3);
  assert.equal(index.size, 3);
  const r = index.search('launch');
  assert.equal(r.total, 1);
  assert.equal(r.results[0].id, '1');
  assert.ok(r.results[0].score > 0);
  assert.equal(r.results[0].doc.title, 'Product Launch');
  assert.deepEqual(index.search('nothing-here'), { total: 0, results: [] });
  assert.deepEqual(index.search('   '), { total: 0, results: [] });
});

test('BM25 排序：短字段得分高于长字段（长度归一化）', () => {
  const index = createSearchIndex({ fields: ['body'] });
  index.addAll([
    { id: 'short', body: 'alpha' },
    { id: 'long', body: 'alpha beta gamma delta epsilon zeta eta theta iota kappa' },
  ]);
  const r = index.search('alpha');
  assert.deepEqual(r.results.map((x) => x.id), ['short', 'long']);
  assert.ok(r.results[0].score > r.results[1].score);
});

test('BM25 排序：词频饱和（5 次与 20 次得分差距远小于线性）', () => {
  const index = createSearchIndex({ fields: ['body'] });
  index.addAll([
    { id: 'tf5', body: 'term term term term term ' + 'pad '.repeat(20) },
    { id: 'tf20', body: 'term '.repeat(20) + 'pad '.repeat(20) },
  ]);
  const r = index.search('term');
  const s5 = r.results.find((x) => x.id === 'tf5').score;
  const s20 = r.results.find((x) => x.id === 'tf20').score;
  assert.ok(s20 > s5);
  assert.ok(s20 / s5 < 2.5, `tf 4 倍只应带来亚线性增长：${s20 / s5}`);
});

test('BM25 排序：稀有词（高 IDF）压过常见词', () => {
  const index = createSearchIndex({ fields: ['body'], k1: 1.2, b: 0.75 });
  index.addAll([
    { id: 'common', body: 'news news news' },
    { id: 'rare', body: 'xylophone xylophone xylophone' },
    ...Array.from({ length: 20 }, (_, i) => ({ id: `bg${i}`, body: 'news filler' })),
  ]);
  const r = index.search('news xylophone', { operator: 'or' });
  assert.equal(r.results[0].id, 'rare');
  assert.ok(idf(100, 1) > idf(100, 50));
  assert.ok(Number.isFinite(bm25TermScore({ tf: 2, dl: 10, avgdl: 10, docCount: 10, df: 2 })));
});

test('字段权重 boost：标题命中压过正文命中', () => {
  const index = createSearchIndex({ fields: ['title', 'body'], boost: { title: 3, body: 1 } });
  index.addAll([
    { id: 'body-hit', title: 'misc', body: 'catalyst' },
    { id: 'title-hit', title: 'catalyst', body: 'misc' },
  ]);
  const r = index.search('catalyst');
  assert.deepEqual(r.results.map((x) => x.id), ['title-hit', 'body-hit']);
  assert.ok(Math.abs(r.results[0].score / r.results[1].score - 3) < 1e-9);
});

test('filter / limit / offset / total 与确定性并列排序（按 id 升序）', () => {
  const index = createSearchIndex({ fields: ['title', 'body'] });
  index.addAll([
    { id: 'b', title: 'same', body: 'same', active: true },
    { id: 'a', title: 'same', body: 'same', active: true },
    { id: 'c', title: 'same', body: 'same', active: false },
  ]);
  const all = index.search('same', { limit: 10 });
  assert.deepEqual(all.results.map((x) => x.id), ['a', 'b', 'c']);
  const filtered = index.search('same', { filter: (doc) => doc.active === true, limit: 1, offset: 1 });
  assert.equal(filtered.total, 2);
  assert.deepEqual(filtered.results.map((x) => x.id), ['b']);
  const again = index.search('same', { limit: 10 });
  assert.deepEqual(again, all);
});

test('AND 需全部词命中；OR 任一命中即可', () => {
  const index = createSearchIndex({ fields: ['body'] });
  index.addAll([
    { id: '1', body: 'red apple' },
    { id: '2', body: 'red car' },
  ]);
  assert.equal(index.search('red apple', { operator: 'or' }).total, 2);
  assert.deepEqual(index.search('red apple', { operator: 'and' }).results.map((x) => x.id), ['1']);
});

test('remove 与 upsert：删除后不再命中，改文档后旧词项清掉', () => {
  const index = createSearchIndex({ fields: ['body'] });
  index.add({ id: '1', body: 'alpha' });
  assert.equal(index.remove('1'), true);
  assert.equal(index.remove('1'), false);
  assert.equal(index.size, 0);
  assert.equal(index.search('alpha').total, 0);
  assert.deepEqual(index.stats(), { docs: 0, terms: 0, fields: ['body'] });

  index.add({ id: '2', body: 'alpha beta' });
  const r = index.upsert({ id: '2', body: 'gamma' });
  assert.equal(r.replaced, true);
  assert.equal(index.search('alpha').total, 0);
  assert.equal(index.search('gamma').total, 1);
  assert.equal(index.size, 1);
  index.clear();
  assert.equal(index.size, 0);
  assert.equal(index.stats().terms, 0);
});

test('前缀检索：prefix=true 匹配词首，缺省不匹配', () => {
  const index = createSearchIndex({ fields: ['body'] });
  index.addAll([{ id: '1', body: 'productivity' }, { id: '2', body: 'banana' }]);
  assert.equal(index.search('prod').total, 0);
  assert.deepEqual(index.search('prod', { prefix: true }).results.map((x) => x.id), ['1']);
  assert.deepEqual(index.search('product', { prefix: true }).results.map((x) => x.id), ['1']);
});

test('模糊检索：编辑距离 1 内命中；fuzzy=false 不命中；距离函数边界正确', () => {
  const index = createSearchIndex({ fields: ['body'] });
  index.addAll([{ id: '1', body: 'product' }, { id: '2', body: 'project' }]);
  assert.equal(index.search('prodcut').total, 0);
  const r = index.search('prodcut', { fuzzy: true });
  assert.deepEqual(r.results.map((x) => x.id), ['1']);
  assert.equal(boundedLevenshtein('product', 'prodcut', 1), 1);
  assert.equal(boundedLevenshtein('product', 'pro', 1), 2);
});

test('字段子集检索：fields 限定只查指定字段', () => {
  const index = createSearchIndex({ fields: ['title', 'body'] });
  index.addAll([
    { id: '1', title: 'apple', body: 'banana' },
    { id: '2', title: 'banana', body: 'apple' },
  ]);
  assert.deepEqual(index.search('apple', { fields: ['title'] }).results.map((x) => x.id), ['1']);
  assert.deepEqual(index.search('apple', { fields: ['body'] }).results.map((x) => x.id), ['2']);
  assert.throws(() => index.search('apple', { fields: ['nope'] }), (e) => e instanceof SearchIndexError && e.code === 'FIELD_UNKNOWN');
});

test('中文检索：词/单字/跨文档排序可命中', () => {
  const index = createSearchIndex({ fields: ['title', 'body'] });
  index.addAll(sample());
  assert.deepEqual(index.search('中文分词').results.map((x) => x.id), ['3']);
  assert.deepEqual(index.search('分词', { fields: ['title'] }).results.map((x) => x.id), ['3']);
  assert.deepEqual(index.search('倒排索引').results.map((x) => x.id), ['3']);
  assert.deepEqual(index.search('搜').results.map((x) => x.id), ['3']);
});

test('参数与文档校验：缺 id / 非法配置 / 非法分页与操作符', () => {
  assert.throws(() => createSearchIndex({ fields: [] }), (e) => e.code === 'FIELDS_REQUIRED');
  assert.throws(() => createSearchIndex({ fields: ['a'], k1: -1 }), (e) => e.code === 'BM25_PARAMS_INVALID');
  assert.throws(() => createSearchIndex({ fields: ['a'], b: 2 }), (e) => e.code === 'BM25_PARAMS_INVALID');
  assert.throws(() => createSearchIndex({ fields: ['a'], boost: { b: 2 } }), (e) => e.code === 'BOOST_FIELD_UNKNOWN');
  assert.throws(() => createSearchIndex({ fields: ['a'], boost: { a: 0 } }), (e) => e.code === 'BOOST_INVALID');
  const index = createSearchIndex({ fields: ['title'] });
  assert.throws(() => index.add({ title: 'x' }), (e) => e.code === 'DOCUMENT_ID_MISSING');
  assert.throws(() => index.add(null), (e) => e.code === 'DOCUMENT_INVALID');
  assert.throws(() => index.search('x', { limit: -1 }), (e) => e.code === 'PAGING_INVALID');
  assert.throws(() => index.search('x', { operator: 'xor' }), (e) => e.code === 'OPERATOR_INVALID');
  assert.throws(() => index.search('x', { filter: 1 }), (e) => e.code === 'FILTER_INVALID');
});

test('隔离性与确定性：修改返回 doc 不影响索引；相同查询结果逐字节一致', () => {
  const index = createSearchIndex({ fields: ['title', 'body'] });
  index.addAll(sample());
  const first = index.search('product');
  first.results[0].doc.title = 'hacked';
  const second = index.search('product');
  assert.notEqual(second.results[0].doc.title, 'hacked');
  assert.equal(JSON.stringify(index.search('product')), JSON.stringify(index.search('product')));
});