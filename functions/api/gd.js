// 新約聖經恢復本讀經指引（進階版）
// GET /api/gd?toc=1        → { days:[{p:'1-1', t:'第一天：太一1~6'}] }（略過「活力排追求重點提示」）
// GET /api/gd?p=1-1        → { secs:[{h:'祷告', items:[[文字或 {r:'太一1', c:'經文／註解'}…]]}] }（簡體，前端轉繁）
const BASE = 'https://mana.stmn1.com/books/7/7014';
const json = (d, s = 200, age = 604800) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${age}` } });
const get = u => fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' } }).then(r => { if (!r.ok) throw new Error('來源讀取失敗 ' + r.status); return r.text(); });
const ent = s => s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const plain = h => ent(h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/div>\s*<div[^>]*>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/[ \t]+\n/g, '\n').replace(/\n{2,}/g, '\n').trim();

// 從 i（某個 <div 開頭）找到對應的 </div> 結尾
function divEnd(s, i) {
  const re = /<div\b|<\/div>/gi; re.lastIndex = i; let depth = 0, m;
  while ((m = re.exec(s))) { depth += m[0][1] === '/' ? -1 : 1; if (!depth) return m.index + m[0].length; }
  return s.length;
}
// 一段 cont：文字 + 經節／註解參考
function parts(h) {
  const out = [], push = t => { t = ent(t.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')); if (t) out.push(t); };
  const re = /<a\b(?:[^>'"]|'[^']*'|"[^"]*")*>([^<]*)<\/a>/gi; let pos = 0, m;
  while ((m = re.exec(h))) {
    const tag = m[0], label = m[1].trim();
    let c = '', end = m.index + tag.length;
    const pc = tag.match(/data-content='([^']*)'/);
    if (pc) c = plain(pc[1]);
    else if (/data-toggle='modal'/.test(tag)) {
      const ms = h.slice(end).match(/^\s*<div class='modal/);
      if (ms) { const st = end + ms[0].indexOf('<div'), en = divEnd(h, st), box = h.slice(st, en); const b = box.match(/class='modal-body'>([\s\S]*)$/); c = b ? plain(b[1]) : ''; end = en; re.lastIndex = en; }
    }
    if (!/id=wt/.test(tag)) continue;   // 不是經節／註解的連結：當一般文字
    if (!label) { pos = end; continue; }
    if (!c) { push(h.slice(pos, m.index) + label); pos = end; continue; }
    push(h.slice(pos, m.index)); out.push({ r: label, c }); pos = end;
  }
  push(h.slice(pos));
  return out;
}
function page(s) {
  const i = s.indexOf("<div class='main'>"); if (i < 0) return [];
  const body = s.slice(i), secs = [];
  const re = /<div class=cn1[^>]*>([^<]*)<\/div>|<div class=cont>/gi; let m;
  while ((m = re.exec(body))) {
    if (m[1] != null) { secs.push({ h: m[1].trim().replace(/[：:]$/, ''), items: [] }); continue; }
    const en = divEnd(body, m.index), inner = body.slice(m.index + m[0].length, en - 6);
    if (!secs.length) secs.push({ h: '', items: [] });
    const p = parts(inner); if (p.length) secs[secs.length - 1].items.push(p);
    re.lastIndex = en;
  }
  return secs;
}
export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  const cache = caches.default;
  const p = q.get('p');
  if (p && !/^[123]-\d{1,3}$/.test(p)) return json({ error: '參數錯誤' }, 400, 0);
  const key = new Request(`https://cache.local/gd1/${p || 'toc'}`);
  const hit = await cache.match(key); if (hit) return hit;
  try {
    let res;
    if (p) res = json({ p, secs: page(await get(`${BASE}-${p}.html`)) });
    else {
      const days = [];
      for (const v of [1, 2, 3]) {
        const s = await get(`${BASE}-${v}.html`);
        for (const m of s.matchAll(new RegExp(`href="7014-(${v}-\\d+)\\.html"\\s*>([^<]*)</a>`, 'g'))) if (/^第.天：/.test(m[2].trim())) days.push({ p: m[1], t: m[2].trim() });
      }
      if (days.length < 100) throw new Error('目錄讀取失敗');
      res = json({ days });
    }
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) { return json({ error: e.message || '讀取失敗' }, 502, 0); }
}
