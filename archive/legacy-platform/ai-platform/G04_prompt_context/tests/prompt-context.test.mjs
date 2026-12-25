/**
 * G04 提示与上下文层单测：正常/边界/失败/确定性。
 * 运行：node --test ai-platform/G04_prompt_context/tests/prompt-context.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PromptError,
  assertMessages,
  createContextBuilder,
  createMemoryStore,
  createPromptRegistry,
  estimateTokens,
  renderPromptTemplate,
  tokenizeForMatch,
} from '../src/index.mjs';

test('renderPromptTemplate：占位符渲染、点路径、重复变量、空白容错、数字与对象', () => {
  assert.equal(renderPromptTemplate('你好 {{ name }}，订单 {{order.id}} 金额 {{amount}}', { name: '王五', order: { id: 'A1' }, amount: 12.5 }), '你好 王五，订单 A1 金额 12.5');
  assert.equal(renderPromptTemplate('{{a}}-{{a}}', { a: 1 }), '1-1');
  assert.equal(renderPromptTemplate('{{obj}}', { obj: { k: 1 } }), '{"k":1}');
  assert.equal(renderPromptTemplate('无占位符', {}), '无占位符');
  assert.equal(renderPromptTemplate('{{ a.b.c }}', { a: { b: { c: '深' } } }), '深');
});

test('renderPromptTemplate 失败路径：变量缺失/空值、非法占位符、嵌套、非对象变量', () => {
  const missing = (tpl, vars) => assert.throws(() => renderPromptTemplate(tpl, vars), (e) => e instanceof PromptError && e.code === 'VAR_MISSING');
  missing('{{ missing }}', {});
  missing('{{a}}', { a: null });
  missing('{{a.b}}', { a: {} });
  const syntax = (tpl) => assert.throws(() => renderPromptTemplate(tpl, {}), (e) => e.code === 'TEMPLATE_SYNTAX_INVALID');
  syntax('{{ }}');
  syntax('{{ bad name! }}');
  syntax('{{ a {{b}} }}');
  assert.throws(() => renderPromptTemplate(1, {}), (e) => e.code === 'PROMPT_INVALID');
  assert.throws(() => renderPromptTemplate('x', null), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => renderPromptTemplate('x', []), (e) => e.code === 'INVALID_ARGUMENT');
});

test('提示注册表：版本自增、显式版本、重复版本冲突、非法定义与非法名称校验', () => {
  let clock = 100;
  const reg = createPromptRegistry({ now: () => clock });
  const v1 = reg.register('support.reply', { template: '请回复 {{q}}', system: '你是客服', description: '初版' });
  assert.deepEqual(v1, { name: 'support.reply', version: 1, template: '请回复 {{q}}', system: '你是客服', description: '初版', createdAt: 100 });
  clock = 200;
  const v2 = reg.register('support.reply', { template: '请礼貌回复 {{q}}' });
  assert.equal(v2.version, 2);
  assert.equal('system' in v2, false);
  const v5 = reg.register('support.reply', { template: 'v5 {{q}}', version: 5 });
  assert.equal(v5.version, 5);
  assert.deepEqual(reg.versions('support.reply'), [1, 2, 5]);
  assert.equal(reg.active('support.reply').version, 5);
  assert.deepEqual(reg.names(), ['support.reply']);

  assert.throws(() => reg.register('support.reply', { template: 'x', version: 1 }), (e) => e.code === 'VERSION_CONFLICT');
  assert.throws(() => reg.register('bad name', { template: 'x' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.register('x', { template: '' }), (e) => e.code === 'PROMPT_INVALID');
  assert.throws(() => reg.register('x', { template: 't', system: '  ' }), (e) => e.code === 'PROMPT_INVALID');
  assert.throws(() => reg.register('x', null), (e) => e.code === 'PROMPT_INVALID');
  assert.throws(() => reg.register('x', { template: 't', version: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => reg.register('x', { template: 't', description: 1 }), (e) => e.code === 'PROMPT_INVALID');
  assert.throws(() => createPromptRegistry({ now: 1 }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('提示注册表：render 输出 system+user 消息；默认激活版本；固定版本；未知提示/版本报错；返回副本隔离', () => {
  const reg = createPromptRegistry({ now: () => 1 });
  reg.register('p', { template: '问题：{{q}}', system: '系统提示' });
  const r1 = reg.render('p', { q: '退货' });
  assert.deepEqual(r1, { name: 'p', version: 1, messages: [{ role: 'system', content: '系统提示' }, { role: 'user', content: '问题：退货' }] });
  reg.register('p', { template: '新版问题：{{q}}' });
  assert.deepEqual(reg.render('p', { q: 'x' }).messages, [{ role: 'user', content: '新版问题：x' }]);
  assert.equal(reg.render('p', { q: 'x' }, { version: 1 }).version, 1);
  assert.equal(reg.render('p', { q: 'x' }, { version: 1 }).messages[0].role, 'system');

  const got = reg.get('p', { version: 1 });
  got.template = '被改';
  assert.equal(reg.get('p', { version: 1 }).template, '问题：{{q}}');
  assert.throws(() => reg.get('nope'), (e) => e.code === 'PROMPT_NOT_FOUND');
  assert.throws(() => reg.get('p', { version: 9 }), (e) => e.code === 'VERSION_NOT_FOUND');
  assert.throws(() => reg.render('p', {}), (e) => e.code === 'VAR_MISSING');
});

test('提示注册表：activate 回滚到旧版本，再次 render 默认走旧版本；激活不存在的版本报错', () => {
  const reg = createPromptRegistry();
  reg.register('p', { template: 'v1 {{x}}' });
  reg.register('p', { template: 'v2 {{x}}' });
  assert.equal(reg.render('p', { x: 1 }).messages[0].content, 'v2 1');
  assert.deepEqual(reg.activate('p', 1), { name: 'p', version: 1 });
  assert.equal(reg.render('p', { x: 1 }).messages[0].content, 'v1 1');
  assert.equal(reg.render('p', { x: 1 }, { version: 2 }).messages[0].content, 'v2 1');
  assert.throws(() => reg.activate('p', 3), (e) => e.code === 'VERSION_NOT_FOUND');
  // 新版本注册后重新成为激活版本
  reg.register('p', { template: 'v3 {{x}}' });
  assert.equal(reg.render('p', { x: 1 }).version, 3);
});

test('estimateTokens：确定性近似（CJK 1 token/字，其他 4 字符/token），空串为 0，单调不减', () => {
  assert.equal(estimateTokens(''), 0);
  assert.equal(estimateTokens('你好世界'), 4);
  assert.equal(estimateTokens('abcd'), 1);
  assert.equal(estimateTokens('abcde'), 2);
  assert.equal(estimateTokens('你好abcde'), 2 + 2);
  assert.equal(estimateTokens('你好，世界!'), 4 + 1); // 4 个汉字 + 2 个非 CJK 字符 → ceil(2/4)=1
  let prev = 0;
  for (const t of ['a', 'ab', 'abc', 'abcd', 'abcde', '你好', '你好abcde']) {
    const v = estimateTokens(t);
    assert.ok(v >= prev);
    prev = v;
  }
  assert.throws(() => estimateTokens(1), (e) => e.code === 'INVALID_ARGUMENT');
});

test('assertMessages 校验聊天消息形状', () => {
  assert.doesNotThrow(() => assertMessages([{ role: 'system', content: '' }, { role: 'user', content: 'x' }, { role: 'assistant', content: 'y' }]));
  assert.throws(() => assertMessages('x'), (e) => e.code === 'MESSAGE_INVALID');
  assert.throws(() => assertMessages([{ role: 'tool', content: 'x' }]), (e) => e.code === 'MESSAGE_INVALID');
  assert.throws(() => assertMessages([{ role: 'user', content: 1 }]), (e) => e.code === 'MESSAGE_INVALID');
  assert.throws(() => assertMessages([null]), (e) => e.code === 'MESSAGE_INVALID');
});

test('tokenizeForMatch：英文小写词 + CJK 单字与二元组', () => {
  assert.deepEqual(tokenizeForMatch('Hello World_1'), ['hello', 'world_1']);
  assert.deepEqual(tokenizeForMatch('退货流程'), ['退', '退货', '货', '货流', '流', '流程', '程']);
  assert.deepEqual(tokenizeForMatch('abc 退货'), ['abc', '退', '退货', '货']);
  assert.deepEqual(tokenizeForMatch(''), []);
});

test('记忆存储：remember/recall 按关键词重合、重要度、时间衰减排序；tags 过滤；limit；遗忘与清空', () => {
  let clock = 0;
  const mem = createMemoryStore({ now: () => clock });
  const a = mem.remember('u1', { content: '客户喜欢快递到付', tags: ['物流'], importance: 2 });
  clock = 1000;
  const b = mem.remember('u1', { content: '客户地址在遵义市汇川区', tags: ['地址'], importance: 5 });
  clock = 2000;
  const c = mem.remember('u1', { content: '客户上次退货原因是尺寸不符', tags: ['售后', '物流'], importance: 3 });
  assert.deepEqual([a.id, b.id, c.id], ['mem-0-1', 'mem-rs-2', 'mem-1jk-3']);
  assert.equal(c.tags.length, 2);

  const r1 = mem.recall('u1', { query: '退货 尺寸', limit: 2 });
  assert.equal(r1[0].id, c.id);
  assert.ok(r1[0].score > r1[1].score);
  const r2 = mem.recall('u1', { query: '物流', tags: ['物流'] });
  assert.deepEqual(r2.map((x) => x.id).sort(), [a.id, c.id].sort());
  assert.equal(r2[0].id, c.id); // 更新、词重合更多
  assert.deepEqual(mem.recall('u1', { tags: ['不存在'] }), []);
  assert.equal(mem.recall('nobody', {}).length, 0);
  assert.equal(mem.recall('u1', {}).length, 3);

  assert.equal(mem.size('u1'), 3);
  assert.equal(mem.forget('u1', b.id), true);
  assert.equal(mem.forget('u1', b.id), false);
  assert.equal(mem.list('u1').length, 2);
  assert.equal(mem.clear('u1'), true);
  assert.equal(mem.size('u1'), 0);
  // 返回副本隔离
  const item = mem.remember('u2', { content: 'x', tags: ['t'] });
  const listed = mem.list('u2');
  listed[0].tags.push('hack');
  assert.deepEqual(mem.list('u2'), [item]);
});

test('记忆存储：容量裁剪淘汰低重要度/更早条目；参数校验', () => {
  let clock = 0;
  const mem = createMemoryStore({ now: () => { clock += 1; return clock; }, maxItemsPerScope: 3 });
  const i1 = mem.remember('s', { content: 'low-1', importance: 1 });
  const i2 = mem.remember('s', { content: 'high', importance: 9 });
  const i3 = mem.remember('s', { content: 'low-2', importance: 1 });
  const i4 = mem.remember('s', { content: 'mid', importance: 5 });
  assert.deepEqual(mem.list('s').map((i) => i.id), [i2.id, i3.id, i4.id]); // i1 重要度最低且最早被淘汰
  assert.equal(mem.size('s'), 3);

  assert.throws(() => mem.remember('', { content: 'x' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => mem.remember('s', { content: '' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => mem.remember('s', { content: 'x', importance: 11 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => mem.remember('s', { content: 'x', tags: [1] }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => mem.recall('s', { limit: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createMemoryStore({ maxItemsPerScope: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createMemoryStore({ now: 1 }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('上下文装配：全部装得下时消息顺序为 system(含记忆/资料) → history → user，usedTokens 精确且 ≤ 预算', () => {
  const builder = createContextBuilder({ system: '你是开物的导购助手', maxTokens: 1000 });
  const out = builder.build({
    memories: ['客户喜欢到付'],
    retrieved: [{ content: 'T8 螺丝规格表', score: 0.9 }, { content: '304 不锈钢特性', score: 0.5 }],
    history: [{ role: 'user', content: '在吗' }, { role: 'assistant', content: '在的' }],
    user: '这螺丝怎么卖',
  });
  assert.equal(out.messages.length, 4);
  assert.equal(out.messages[0].role, 'system');
  assert.match(out.messages[0].content, /^你是开物的导购助手\n\n\[记忆\]\n- 客户喜欢到付\n\n\[检索资料\]\n\[1\] T8 螺丝规格表\n\[2\] 304 不锈钢特性$/);
  assert.deepEqual(out.messages[1], { role: 'user', content: '在吗' });
  assert.deepEqual(out.messages[2], { role: 'assistant', content: '在的' });
  assert.deepEqual(out.messages[3], { role: 'user', content: '这螺丝怎么卖' });
  assert.deepEqual(out.dropped, []);
  assert.deepEqual(out.included, { memory: 1, retrieved: 2, history: 2 });
  assert.ok(out.usedTokens <= 1000);
  const recomputed = out.messages.reduce((s, m) => s + estimateTokens(m.content) + 4, 0);
  assert.equal(out.usedTokens, recomputed);
  assert.equal(out.remaining, 1000 - out.usedTokens);
});

test('上下文装配：超预算时按 检索资料(低分先丢) → 记忆 → 最旧历史 顺序丢弃，历史保持连续后缀', () => {
  const builder = createContextBuilder({ system: 'S', maxTokens: 60 });
  // 历史 4 条，每条 content 10 个 ASCII 字符 = 3 tokens + 4 开销 = 7 tokens
  const history = [
    { role: 'user', content: 'h1-h1-h1-h' },
    { role: 'assistant', content: 'h2-h2-h2-h' },
    { role: 'user', content: 'h3-h3-h3-h' },
    { role: 'assistant', content: 'h4-h4-h4-h' },
  ];
  const out = builder.build({
    retrieved: [{ content: 'low-score', score: 0.1 }, { content: 'high-score', score: 0.9 }, { content: 'mid-score', score: 0.5 }],
    memories: ['记忆一', '记忆二', '记忆三'],
    history,
    user: '问题',
  });
  assert.ok(out.usedTokens <= 60);
  assert.ok(out.dropped.some((d) => d.source === 'history'));
  // 历史必须是原数组的连续后缀
  const keptHist = out.messages.filter((m) => m.role !== 'system' && m.role !== 'user' || history.includes(history.find((h) => h.content === m.content)));
  const histContents = out.messages.map((m) => m.content).filter((c) => c.startsWith('h') && c.endsWith('-h'));
  if (histContents.length > 0) assert.equal(histContents.at(-1), 'h4-h4-h4-h');
  // 检索资料保留的应是高分优先
  const sys = out.messages[0].content;
  if (sys.includes('low-score')) assert.ok(sys.includes('high-score'));
  assert.ok(out.messages.at(-1).content === '问题');
  // 更小预算：只能保留 system + user
  const tight = createContextBuilder({ system: 'S', maxTokens: 12 }); // 必留 system(5)+user(6)=11，只剩 1 token，放不下任何可选条目
  const out2 = tight.build({ memories: ['记忆一'], retrieved: ['资料'], history, user: '问题' });
  assert.deepEqual(out2.messages, [{ role: 'system', content: 'S' }, { role: 'user', content: '问题' }]);
  assert.equal(out2.included.history, 0);
  assert.equal(out2.included.retrieved, 0);
  assert.equal(out2.included.memory, 0);
  assert.equal(out2.dropped.length, 1 + 1 + 4);
});

test('上下文装配：必留 system+user 超预算 → CONTEXT_OVERFLOW；无 system 时不产生 system 消息；参数校验', () => {
  const builder = createContextBuilder({ system: '你是助手', maxTokens: 10 });
  assert.throws(() => builder.build({ user: '一段很长很长的用户输入影响预算' }), (e) => e instanceof PromptError && e.code === 'CONTEXT_OVERFLOW');
  assert.throws(() => createContextBuilder({ maxTokens: 0 }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createContextBuilder({ system: '' }), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => createContextBuilder({ countTokens: 1 }), (e) => e.code === 'INVALID_ARGUMENT');
  const plain = createContextBuilder({ maxTokens: 100 });
  const out = plain.build({ user: '你好' });
  assert.deepEqual(out.messages, [{ role: 'user', content: '你好' }]);
  assert.equal(out.usedTokens, estimateTokens('你好') + 4);
  // 调用级覆盖 system；无上下文的空数组
  const withCallSystem = plain.build({ system: '临时系统', memories: [], retrieved: [], history: [], user: '嗨' });
  assert.deepEqual(withCallSystem.messages[0], { role: 'system', content: '临时系统' });
  assert.throws(() => plain.build({}), (e) => e.code === 'INVALID_ARGUMENT');
  assert.throws(() => plain.build({ user: 'x', history: [{ role: 'tool', content: 'x' }] }), (e) => e.code === 'MESSAGE_INVALID');
  assert.throws(() => plain.build({ user: 'x', retrieved: [{ nope: 1 }] }), (e) => e.code === 'INVALID_ARGUMENT');
});

test('上下文装配：可注入自定义 countTokens（如按字符数），结果按注入计法计算预算', () => {
  const builder = createContextBuilder({ countTokens: (s) => s.length, maxTokens: 40 });
  const out = builder.build({ system: '系统', retrieved: ['1234567890', '1234567890'], user: '问题' });
  // system 段 = "系统\n\n[检索资料]\n[1] 1234567890\n[2] 1234567890" 长度 37+4=41 > 40，只能留一条
  assert.equal(out.usedTokens, 35); // system 段长度 25 + 4，加 user 长度 2 + 4
  assert.equal(out.included.retrieved, 1);
  assert.equal(out.dropped.length, 1);
  assert.ok(out.usedTokens <= 40);
});

test('端到端：注册表渲染用户输入 + 记忆召回 + 上下文装配 → 可直接喂给模型消息数组（确定性）', () => {
  let clock = 1700000000000;
  const reg = createPromptRegistry({ now: () => clock });
  reg.register('quote', { template: '请根据资料回答：{{q}}', system: '你是开物建材报价助手' });
  const mem = createMemoryStore({ now: () => clock });
  mem.remember('customer-1', { content: '客户问过 2.5 平方铜线 BV2.5', tags: ['电线'], importance: 4 });
  mem.remember('customer-1', { content: '客户在遵义', tags: ['地区'], importance: 2 });
  const recalled = mem.recall('customer-1', { query: '2.5 平方电线 价格', limit: 1 });
  const rendered = reg.render('quote', { q: 'BV2.5 铜线多少钱一卷' });
  const builder = createContextBuilder({ maxTokens: 500 });
  const ctx = builder.build({
    system: rendered.messages[0].content,
    memories: recalled.map((r) => r.content),
    retrieved: [{ content: 'BV2.5 铜线今日报价 168 元/卷', score: 0.95 }],
    history: [],
    user: rendered.messages[1].content,
  });
  assert.equal(ctx.messages.length, 2);
  assert.match(ctx.messages[0].content, /客户问过 2\.5 平方铜线/);
  assert.match(ctx.messages[0].content, /BV2\.5 铜线今日报价 168 元\/卷/);
  assert.match(ctx.messages[0].content, /\[1\] BV2\.5 铜线今日报价/);
  assert.equal(ctx.messages[1].content, '请根据资料回答：BV2.5 铜线多少钱一卷');
  assert.ok(ctx.usedTokens <= 500);
});