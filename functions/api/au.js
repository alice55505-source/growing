// GET /api/au?u=MP3網址&k=第幾段 → 這一段（1MB）每一格 MP3 的音量（global_gain，兩位十六進位一格），拿來找句子之間的停頓
// 不解碼、只讀每格的標頭；分段做，每次計算量很小。結果存在邊緣快取，同一篇只分析一次。
const HOSTS = ['line.twgbr.org', 'plan.bible365.today', 'morning-revival.twgbr.org', 'mygoodland.notion.site'];   // notion：職事文摘音檔（signed 網址會轉到檔案主機）
const SEG = 1 << 20;
const json = (d, s = 200, cache = 0) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache ? `public, max-age=${cache}` : 'no-store' } });
const BR1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], BR2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SR = [[11025, 12000, 8000], null, [22050, 24000, 16000], [44100, 48000, 32000]];
// i 這個位置是不是一格 MP3 的開頭；是的話回傳 [這格長度, 每格秒數]
function hdr(u, i) {
  const b1 = u[i + 1];
  if (u[i] !== 0xff || (b1 & 0xe0) !== 0xe0) return null;
  const ver = (b1 >> 3) & 3, layer = (b1 >> 1) & 3, b2 = u[i + 2], bri = b2 >> 4, sri = (b2 >> 2) & 3;
  if (layer !== 1 || ver === 1 || bri === 0 || bri === 15 || sri === 3) return null;
  const v1 = ver === 3, sr = SR[ver][sri];
  const len = ((v1 ? 144 : 72) * (v1 ? BR1 : BR2)[bri] * 1000 / sr | 0) + ((b2 >> 1) & 1);
  return len < 21 ? null : [len, (v1 ? 1152 : 576) / sr, v1];
}
export async function onRequestGet({ request }) {
  const q = new URL(request.url).searchParams, src = q.get('u') || '', k = Math.max(0, parseInt(q.get('k')) || 0);
  let url; try { url = new URL(src); } catch (e) { return json({ error: '網址錯誤' }, 400); }
  if (url.protocol !== 'https:' || !HOSTS.includes(url.hostname)) return json({ error: '不支援這個音檔來源' }, 400);
  const key = new Request(`https://cache.local/au1/${encodeURIComponent(src)}/${k}`);
  const hit = await caches.default.match(key); if (hit) return hit;
  try {
    const from = k * SEG, r = await fetch(src, { headers: { Range: `bytes=${from}-${from + SEG + 8191}`, 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) return json({ error: `音檔讀取失敗（HTTP ${r.status}）` }, 502);
    const size = +((r.headers.get('content-range') || '').split('/')[1] || r.headers.get('content-length') || 0);
    const u = new Uint8Array(await r.arrayBuffer());
    let i = 0;
    if (k === 0 && u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) i = 10 + ((u[6] & 127) << 21 | (u[7] & 127) << 14 | (u[8] & 127) << 7 | (u[9] & 127));
    // 找第一格：連續兩格標頭都對才算（避免資料裡剛好出現 0xFF）
    while (i + 4 < u.length) { const h = hdr(u, i); if (h && hdr(u, i + h[0])) break; i++; }
    const g = []; let step = 0;
    while (i + 40 < u.length && i < SEG) {
      const h = hdr(u, i); if (!h) { i++; continue; }
      const [len, st, v1] = h; step = st;
      const b1 = u[i + 1], mono = (u[i + 3] >> 6) === 3, nch = mono ? 1 : 2;
      const off = (v1 ? 9 + (mono ? 5 : 3) + 4 * nch : 8 + (mono ? 1 : 2)) + 21;   // 到第一個 granule 的 global_gain
      const bp = (i + 4 + (b1 & 1 ? 0 : 2)) * 8 + off, B = bp >> 3, sh = bp & 7;
      g.push(((u[B] << 8 | u[B + 1]) >> (8 - sh)) & 255);
      i += len;
    }
    const res = json({ k, size, segs: Math.ceil(size / SEG) || 1, step, g: g.map(x => (x < 16 ? '0' : '') + x.toString(16)).join('') }, 200, 30 * 86400);
    await caches.default.put(key, res.clone());
    return res;
  } catch (e) {
    return json({ error: '音檔分析失敗：' + e.message }, 502);
  }
}
