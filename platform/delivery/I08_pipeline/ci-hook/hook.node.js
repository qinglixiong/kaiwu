/**
 * kaiwu-ci 接收端（热铁盒 Node.js 云函数，沙箱运行时：req/res  mock、document.write 输出、res.statusCode 设状态）。
 * 职责：收 GitHub Actions 完成回调 → 回源 GitHub 公共 API 验真（不存共享密钥、沙箱无 RSA 验签能力）→
 *       写 KV（DORA 部署历史）→ 转发飞书群机器人（webhook 由回调携带，来自 GitHub Secrets，不落库不落仓）。
 * 防重放：同一 run_id 只受理一次（KV 幂等键）。
 * 路由：POST /hook.node.js 受理回调；GET /hook.node.js?format=json 读最近一次；GET 其余=状态页由 index.html 承担。
 */
const REPO = 'qinglixiong/kaiwu';
const db = new Database('ci_runs');

const writeJson = (obj, code) => {
  res.statusCode = code || 200;
  document.write(JSON.stringify(obj));
};

async function main() {
  if (req.method === 'GET') {
    const latest = await db.get('latest');
    writeJson(latest ? JSON.parse(latest) : { conclusion: null, sha: null, run_number: null, html_url: null, at: null });
    return;
  }
  if (req.method !== 'POST') { writeJson({ error: 'method not allowed' }, 405); return; }

  const p = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  if (p.repo !== REPO || !/^\d+$/.test(String(p.run_id || ''))) { writeJson({ error: 'bad payload' }, 400); return; }

  const dup = await db.get('run_' + p.run_id);
  if (dup) { writeJson({ ok: true, dup: true }); return; }

  /* 回源验真：只信 GitHub 自己说的结论；最多等 6 秒让 run 落定 */
  let run = null;
  for (let i = 0; i < 3; i++) {
    const r = await fetch('https://api.github.com/repos/' + REPO + '/actions/runs/' + p.run_id, { headers: { 'user-agent': 'kaiwu-ci-hook', accept: 'application/vnd.github+json' } });
    if (r.ok) { run = await r.json(); if (run.status === 'completed') break; }
    await new Promise((res2) => setTimeout(res2, 2000));
  }
  if (!run || run.status !== 'completed' || run.head_sha !== p.sha) { writeJson({ error: 'verify failed' }, 403); return; }

  const rec = {
    repo: REPO, sha: run.head_sha, run_id: run.id, run_number: run.run_number,
    conclusion: run.conclusion, html_url: run.html_url,
    started: run.run_started_at, updated: run.updated_at, at: new Date().toISOString(),
  };
  db.set('run_' + p.run_id, JSON.stringify(rec));
  db.set('latest', JSON.stringify(rec));
  db.push('history', JSON.stringify(rec));

  /* 飞书转发：webhook 只来自 GitHub Secrets 随回调携带；未配置则只存不推 */
  let pushed = false;
  if (typeof p.feishu === 'string' && p.feishu.startsWith('https://open.feishu.cn/open-apis/bot/v2/hook/')) {
    const ok = rec.conclusion === 'success';
    const text = (ok ? '✅ CI 绿 ' : '🔴 CI 红 ') + REPO + ' #' + rec.run_number + ' ' + rec.conclusion + '\ncommit ' + rec.sha.slice(0, 7) + '\n' + rec.html_url;
    try {
      const fr = await fetch(p.feishu, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ msg_type: 'text', content: { text } }) });
      pushed = fr.ok;
    } catch (e) { pushed = false; }
  }
  writeJson({ ok: true, conclusion: rec.conclusion, pushed });
}
main();