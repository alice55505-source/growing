// GET /api/tl?b=書卷號&c=章 → 這章朗讀音檔裡每一節開始的秒數 [[節, 秒], ...]
// 來源：恢復本網站的朗讀時間軸（和 plan.bible365.today 的章節 mp3 同一套）
const SITE = 'https://recoveryversion.com.tw';
const json = (d, s = 200, cache = 0) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache ? `public, max-age=${cache}` : 'no-store' } });
async function text(u) { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' } }); if (!r.ok) throw new Error(r.status + ' ' + u); return r.text(); }
export async function onRequestGet({ request }) {
  const q = new URL(request.url).searchParams, b = +q.get('b'), c = +q.get('c');
  if (!(b >= 1 && b <= 66 && c >= 1 && c <= 150)) return json({ error: '參數錯誤' }, 400);
  const key = new Request(`https://cache.local/tl1/${b}-${c}`), cache = caches.default;
  const hit = await cache.match(key); if (hit) return hit;
  try {
    const home = await text(SITE + '/');
    const idx = (home.match(/\/assets\/index-[\w-]+\.js/) || [])[0]; if (!idx) throw new Error('找不到網站程式');
    const js = await text(SITE + idx);
    const m = js.match(new RegExp(`"\\.\\./assets/timeline/${b}-${c}\\.json":\\(\\)=>\\w+\\(\\(\\)=>import\\("\\./([\\w-]+\\.js)"`));
    if (!m) return json({ v: [] }, 200, 86400);
    const t = await text(SITE + '/assets/' + m[1]);
    const v = [], seen = {};
    for (const x of t.matchAll(/"?start"?:([\d.]+),"?end"?:[\d.]+,"?selector"?:"#verse-(\d+)(?:-\d+)*"/g)) { const n = +x[2]; if (!seen[n]) { seen[n] = 1; v.push([n, +x[1]]); } }
    const head = (t.match(/start"?:([\d.]+)/) || [])[1];
    const res = json({ v, head: head ? +head : 0 }, 200, 30 * 86400);
    await cache.put(key, res.clone());
    return res;
  } catch (e) { return json({ error: '時間軸讀取失敗：' + e.message }, 502); }
}
