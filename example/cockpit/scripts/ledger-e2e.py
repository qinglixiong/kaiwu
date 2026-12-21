#!/usr/bin/env python3
"""登记中枢端到端验收（隔离实例）：在独立端口起一个强制 SQLite 后端的中枢，
初始化独立账户后跑完整协作闭环，不碰真库（Turso）不污染真实台账。

用法：python3 scripts/ledger-e2e.py
前提：仓库根目录运行；entry.ts 可用；端口 18091 空闲。
覆盖：类别登记 → 流水登记 → 状态推进（含回退拒绝）→ 跟进挂 refId →
      统计聚合 → 类别计数读时聚合一致性 → 检索过滤。
"""
import json
import os
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..'))
PORT = 18091
API = f'http://localhost:{PORT}/api.node.js'
BOOTSTRAP = 'e2e-bootstrap-token'
ACCOUNT, PASSWORD = 'e2e', 'e2e-pass-123'
COOKIE = []


def call(action, body=None, method='POST'):
    data = json.dumps(body or {}).encode() if method == 'POST' else None
    req = urllib.request.Request(f'{API}?action={action}', data=data, method=method,
                                 headers={'Content-Type': 'application/json', **dict(cookie_header())})
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            sc = r.headers.get_all('Set-Cookie') or []
            for c in sc:
                if c.startswith('hs_session=') or 'session' in c.split('=')[0]:
                    COOKIE.clear()
                    COOKIE.append(c.split(';')[0])
            return json.load(r)
    except urllib.error.HTTPError as e:
        return {'_http': e.code, **json.load(e)}


def cookie_header():
    return {'Cookie': '; '.join(COOKIE)} if COOKIE else {}


def main():
    env = {**os.environ, 'PORT': str(PORT), 'TURSO_DATABASE_URL': '', 'HS_BOOTSTRAP': BOOTSTRAP}
    log = open('/tmp/ledger-e2e-hub.log', 'a')
    proc = subprocess.Popen(['node', 'foundation/deploys/full-server/server/entry.ts'],
                            cwd=ROOT, env=env, stdout=log, stderr=log)
    try:
        for _ in range(30):
            try:
                urllib.request.urlopen(f'http://localhost:{PORT}/health', timeout=2)
                break
            except Exception:
                time.sleep(0.5)
        else:
            print('中枢未起：/tmp/ledger-e2e-hub.log')
            sys.exit(1)

        # 初始化（已初始化则直接登录）
        r = call('setup', {'bootstrap': BOOTSTRAP, 'account': ACCOUNT, 'password': PASSWORD})
        if r.get('_http') == 403 and '已初始化' in str(r):
            r = call('login', {'account': ACCOUNT, 'password': PASSWORD})
        assert r.get('ok'), f'初始化/登录失败：{r}'
        print('0) 隔离实例就绪（SQLite 后端，独立账户）')

        r = call('ledger.category.add', {'name': 'e2e验证', 'description': '端到端验收专用：现象四段式记录'})
        assert r.get('id') or r.get('category') or '已登记' in str(r), f'类别登记失败：{r}'
        call('ledger.category.add', {'name': '协作留言', 'description': '跟进挂 refId'})
        print('1) 类别登记（重复登记被拒或已存在）')

        r = call('ledger.append', {'category': 'e2e验证', 'subject': 'e2e',
                                   'summary': f'协作闭环验证 {int(time.time())}', 'status': 'open'})
        eid = r['id']
        assert r.get('status') == 'open'
        print('2) 登记 open:', eid)

        assert call('ledger.status.set', {'id': eid, 'status': 'doing'})['entry']['status'] == 'doing'
        r = call('ledger.status.set', {'id': eid, 'status': 'open'})
        assert 'error' in r, f'回退未被拒：{r}'
        assert call('ledger.status.set', {'id': eid, 'status': 'done'})['entry']['status'] == 'done'
        print('3) 状态推进 doing→done，回退被拒')

        r = call('ledger.reply', {'refId': eid, 'summary': 'e2e 跟进收口'})
        assert r['entry']['refId'] == eid and r['entry']['by'], r
        print('4) 跟进挂 refId，by =', r['entry']['by'])

        s = call('ledger.stats', {}, method='GET')['stats'].get('e2e验证')
        assert s and s['done'] >= 1, s
        print('5) 统计聚合（实时）：', s)

        cats = call('ledger.categories', {}, method='GET')['categories']
        view = [c for c in cats if c['name'] == 'e2e验证'][0]
        rows = [e for e in call('ledger.search', {'q': '', 'limit': 500}, method='GET')['entries']
                if e['category'] == view['id']]
        assert view['count'] == len(rows), f"聚合不一致：count={view['count']} 实际={len(rows)}"
        print(f"6) 类别计数读时聚合一致（count={view['count']}）")

        r = call('ledger.search', {'category': 'e2e验证', 'status': 'done'}, method='GET')
        assert len(r['entries']) >= 1
        print('7) 状态过滤检索')
        print('\n端到端全部通过 ✓')
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


if __name__ == '__main__':
    main()
