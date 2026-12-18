// GET /api/bible?b=書卷(1-66)&c=章 → 恢復本經文
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });

export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  const b = parseInt(q.get('b')), c = parseInt(q.get('c'));
  if (!(b >= 1 && b <= 66 && c >= 1 && c <= 150)) return json({ error: '參數錯誤' }, 400);
  const cache = caches.default;
  const key = new Request(`https://cache.local/bible/${b}/${c}`);
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const url = `https://recoveryversion.com.tw/api/getVerses?VERSION=1&output[]=content&output[]=unit_code&output[]=segment_code&chapter_code=${b}&section_code=${c}&ORDER=id`;
    const rows = await (await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })).json();
    const verses = [];
    for (const r of rows) {
      const v = r.segment_code;
      const last = verses[verses.length - 1];
      if (last && last.v === v) last.t += r.content; else verses.push({ v, t: r.content });
    }
    if (!verses.length) return json({ error: '找不到經文' }, 404);
    const res = json({ b, c, verses });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    return json({ error: '讀取失敗：' + e.message }, 502);
  }
}
