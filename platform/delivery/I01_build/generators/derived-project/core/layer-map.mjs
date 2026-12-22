/* 层表读取：唯一的"层码 ↔ 中文名 ↔ 英文目录 ↔ 环位"映射来源。
   数据全部来自 分层标准.md；目录名从目录树补齐。消费方：中文架构地图、验收台目录树显示名。 */
import fs from 'node:fs';
import path from 'node:path';

function expandCodes(text) {
  const set = new Set();
  for (const m of text.matchAll(/([A-J])(\d{2})\s*[–-]\s*([A-J])?(\d{2})/g)) {
    const letter = m[1];
    if ((m[3] || letter) !== letter) continue;
    for (let i = Number(m[2]); i <= Number(m[4]); i++) set.add(letter + String(i).padStart(2, '0'));
  }
  for (const m of text.matchAll(/([A-J])(\d{2})/g)) set.add(m[1] + m[2]);
  return set;
}

export function loadLayerMap({ stdFile, skeleton }) {
  const std = fs.readFileSync(stdFile, 'utf8');
  const s3 = std.indexOf('## 三、完整层表');
  const s32 = std.indexOf('## 三·二');
  if (s3 < 0 || s32 < 0) throw new Error('分层标准.md 缺 §三 或 §三·二，无法读取层表');

  const domains = [];
  let cur = null;
  for (const line of std.slice(s3, s32).split('\n')) {
    const h = line.match(/^###\s+([A-J])\s+(.+?)(?:环位组|域)\s+—\s+(\w+)（(\d+)\s*层）(?:——(.+))?/);
    if (h) {
      cur = { letter: h[1], cn: h[2], dir: h[3], declared: Number(h[4]), tagline: (h[5] || '').trim(), layers: [] };
      domains.push(cur);
      continue;
    }
    const r = line.match(/^\|\s*([A-J]\d{2})\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|/);
    if (r && cur) cur.layers.push({ code: r[1], name: r[2], duty: r[3], domain: cur.letter });
  }

  /* 环位：§三·二 表第二列的层码 */
  const s4 = std.indexOf('## 四、依赖规则');
  const ringOf = new Map();
  for (const line of (s4 > s32 ? std.slice(s32, s4) : '').split('\n')) {
    if (!/^\|/.test(line) || /六边形环位|^\|\s*-+/.test(line)) continue;
    const cells = line.split('|').map((s) => s.trim());
    if (!cells[1]) continue;
    for (const code of expandCodes(cells[2] || '')) ringOf.set(code, cells[1]);
  }

  /* 目录归位：catalog.json 的 Component.spec.path（platform/<system>/<layerDir>） */
  const catalogFile = path.join(path.dirname(stdFile), 'software-catalog/catalog.json');
  const catalog = fs.existsSync(catalogFile) ? JSON.parse(fs.readFileSync(catalogFile, 'utf8')) : { entities: [] };
  const compByLayer = new Map();
  for (const e of catalog.entities || []) {
    if (e.kind !== 'Component') continue;
    const m = String(e.spec?.path || '').match(/^platform\/([^/]+)\/([A-J]\d{2})_([a-z0-9_]+)$/);
    if (m) compByLayer.set(m[2], { system: m[1], dirName: `${m[2]}_${m[3]}` });
  }
  for (const d of domains) {
    for (const l of d.layers) {
      const loc = compByLayer.get(l.code);
      if (loc) {
        l.system = loc.system;
        l.dirName = loc.dirName;
        l.relPath = `${loc.system}/${loc.dirName}`;
      }
      l.ring = ringOf.get(l.code) || '';
    }
    d.systems = [...new Set(d.layers.map((l) => l.system).filter(Boolean))];
  }

  /* 英文后缀：目录名恒为「层码/域字母 + _ + 后缀」。剥离只在这里做一次，
     消费方拿 tail 不再自己截字符串；不合规则 tail 留空，显示层退回全名。 */
  for (const d of domains) {
    d.tail = d.dir.startsWith(d.letter + '_') ? d.dir.slice(d.letter.length + 1) : '';
    for (const l of d.layers) {
      l.tail = l.dirName && l.dirName.startsWith(l.code + '_') ? l.dirName.slice(l.code.length + 1) : '';
    }
  }

  const layers = domains.flatMap((d) => d.layers);

  /* 目录显示名词典：§十三 表「英文目录名 → 中文显示名」。
     只登记非域/层目录；域/层中文名来自 §三 层表。 */
  const dict = new Map();
  const s13 = std.indexOf('## 十三');
  for (const line of (s13 > 0 ? std.slice(s13) : '').split('\n')) {
    const m = line.match(/^\|\s*`([A-Za-z0-9_.-]+)`\s*\|\s*([^|]+?)\s*\|/);
    if (m && m[2]) dict.set(m[1], m[2]);
  }

  return { domains, layers, dict };
}
