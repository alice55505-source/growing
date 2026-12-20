// GET /api/mrau?s=系列名稱&w=週&d=天(0=綱目,1-6) → { url } 晨興聖言朗讀 mp3（台灣福音書房的 Podcast）
// Podcast 只留最近幾週；同一系列只要有一集在裡面，就能推出其他週、其他天的音檔位置
const FEED = 'https://feeds.feedburner.com/morning-revival';
const json = (d, s = 200, cache = 0) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache ? `public, max-age=${cache}` : 'no-store' } });
const N = s => (s || '').replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '');
const ZH = '〇一二三四五六七八九';
const zh2n = s => { let n = 0, c = 0; for (const ch of s) { const i = ZH.indexOf(ch); if (i >= 0) c = i; else if (ch === '十') { n += (c || 1) * 10; c = 0; } } return n + c; };
async function feed() {
  const key = new Request('https://cache.local/mrfeed1'), cache = caches.default;
  const hit = await cache.match(key); if (hit) return hit.json();
  const r = await fetch(FEED, { headers: { 'User-Agent': 'Mozilla/5.0' } }); if (!r.ok) throw new Error('Podcast ' + r.status);
  const x = await r.text(), items = [];
  for (const it of x.match(/<item>[\s\S]*?<\/item>/g) || []) {
    const t = (it.match(/<title>([^<]*)<\/title>/) || [])[1] || '', u = (it.match(/<enclosure[^>]*url="([^"]+)"/) || [])[1];
    const m = t.match(/第([一二三四五六七八九十]+)週（(?:週([一二三四五六])|(綱目))）【([^】]+)】/);
    if (u && m) items.push({ w: zh2n(m[1]), d: m[3] ? 0 : ZH.indexOf(m[2]), s: m[4], u });
  }
  await cache.put(key, json(items, 200, 3600));
  return items;
}
export async function onRequestGet({ request }) {
  const q = new URL(request.url).searchParams, s = N(q.get('s')), w = +q.get('w'), d = +q.get('d');
  if (!s || !(w >= 1 && w <= 20) || !(d >= 0 && d <= 6)) return json({ error: '參數錯誤' }, 400);
  try {
    const items = (await feed()).filter(x => N(x.s) === s || N(x.s).includes(s) || s.includes(N(x.s)));
    const hit = items.find(x => x.w === w && x.d === d);
    if (hit) return json({ url: hit.u }, 200, 3600);
    const any = items.find(x => /\/week-\d+\/week\d+(day\d|-outline)\.mp3$/.test(x.u));
    if (!any) return json({ url: '' }, 200, 3600);
    const url = any.u.replace(/\/week-\d+\/.*$/, `/week-${String(w).padStart(2, '0')}/week${w}${d ? 'day' + d : '-outline'}.mp3`);
    return json({ url, guess: 1 }, 200, 3600);
  } catch (e) { return json({ error: '找不到朗讀：' + e.message }, 502); }
}
