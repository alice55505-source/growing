// GET /api/bible?b=書卷(1-66)&c=章 → 恢復本經文
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });

export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  const b = parseInt(q.get('b')), c = parseInt(q.get('c'));
  if (q.get('ol') && b >= 1 && b <= 66) {   // 整卷書的綱目
    const cache = caches.default, key = new Request(`https://cache.local/bibleol/${b}`), hit = await cache.match(key);
    if (hit) return hit;
    try {
      const r = await fetch(`https://recoveryversion.com.tw/api/getOutlines?VERSION=1&chapter_code=${b}&section_code=1`, { headers: { 'User-Agent': 'Mozilla/5.0' } }).then(r => r.json());
      const ol = (Array.isArray(r) ? r : []).sort((x, y) => x.volume_order - y.volume_order).map(o => ({ l: o.level, t: String(o.outline_content || '').trim(), c: o.related_chapters, v: o.related_number }));
      const res = json({ b, ol }); ctx.waitUntil(cache.put(key, res.clone())); return res;
    } catch (e) { return json({ error: '讀取失敗：' + e.message }, 502); }
  }
  if (!(b >= 1 && b <= 66 && c >= 1 && c <= 150)) return json({ error: '參數錯誤' }, 400);
  const cache = caches.default;
  const key = new Request(`https://cache.local/bible3/${b}/${c}`);
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const base = 'https://recoveryversion.com.tw/api/';
    const q = `VERSION=1&chapter_code=${b}&section_code=${c}`;
    const get = u => fetch(base + u, { headers: { 'User-Agent': 'Mozilla/5.0' } }).then(r => r.json());
    const [rows, notes, refs, outl] = await Promise.all([
      get(`getVerses?${q}&output[]=content&output[]=unit_code&output[]=segment_code&ORDER=id`),
      get(`getFootnotes?${q}`).catch(() => []),
      get(`getFoots?${q}`).catch(() => []),
      get(`getOutlines?VERSION=1&chapter_code=${b}&section_code=${c}`).catch(() => []),
    ]);
    // 綱目：整卷書的，挑這一章的，插在開始的那節前面
    const ol = {};
    for (const o of Array.isArray(outl) ? outl.sort((x, y) => x.volume_order - y.volume_order) : []) {
      if (o.related_chapters !== c) continue;
      (ol[o.related_number] = ol[o.related_number] || []).push({ l: o.level, t: String(o.outline_content || '').trim() });
    }
    // 註解(n)、串珠(x) 的位置：loc 為詞的起始字（從 1 起算）
    const marks = {};
    const add = (r, loc, m) => { const k = `${r.segment_code}-${r.unit_code}`; (marks[k] = marks[k] || []).push({ at: Math.max(0, loc - 1), ...m }); };
    for (const n of Array.isArray(notes) ? notes : []) add(n, n.note_loc, { n: n.note_num, c: n.note_content });
    for (const f of Array.isArray(refs) ? refs : []) add(f, f.loc, { x: f.beaded, c: f.beaded_content });
    const verses = [];
    for (const r of rows) {
      const v = r.segment_code;
      const text = [...r.content];
      const ms = (marks[`${v}-${r.unit_code}`] || []).sort((a, b) => a.at - b.at || (a.n ? -1 : 1));
      const parts = []; let pos = 0;
      for (const m of ms) {
        if (m.at > pos) parts.push(text.slice(pos, m.at).join(''));
        pos = Math.max(pos, m.at);
        parts.push(m.n ? { n: m.n, c: m.c } : { x: m.x, c: m.c });
      }
      if (pos < text.length) parts.push(text.slice(pos).join(''));
      const last = verses[verses.length - 1];
      if (last && last.v === v) last.p.push(...parts); else verses.push({ v, p: parts });
    }
    if (!verses.length) return json({ error: '找不到經文' }, 404);
    for (const v of verses) if (ol[v.v]) v.o = ol[v.v];
    const res = json({ b, c, verses });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    return json({ error: '讀取失敗：' + e.message }, 502);
  }
}
