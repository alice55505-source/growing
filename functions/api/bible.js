// GET /api/bible?b=書卷(1-66)&c=章 → 恢復本經文
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });

export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  const b = parseInt(q.get('b')), c = parseInt(q.get('c'));
  if (!(b >= 1 && b <= 66 && c >= 1 && c <= 150)) return json({ error: '參數錯誤' }, 400);
  const cache = caches.default;
  const key = new Request(`https://cache.local/bible2/${b}/${c}`);
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const base = 'https://recoveryversion.com.tw/api/';
    const q = `VERSION=1&chapter_code=${b}&section_code=${c}`;
    const get = u => fetch(base + u, { headers: { 'User-Agent': 'Mozilla/5.0' } }).then(r => r.json());
    const [rows, notes, refs] = await Promise.all([
      get(`getVerses?${q}&output[]=content&output[]=unit_code&output[]=segment_code&ORDER=id`),
      get(`getFootnotes?${q}`).catch(() => []),
      get(`getFoots?${q}`).catch(() => []),
    ]);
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
    const res = json({ b, c, verses });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    return json({ error: '讀取失敗：' + e.message }, 502);
  }
}
