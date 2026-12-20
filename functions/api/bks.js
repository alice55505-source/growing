// GET /api/bks → 書報清單 [{t:書名, u:目錄網址, s:來源}]，給前端做書名搜尋（每週重抓一次）
const UA = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' };
const json = (d, s = 200, cache = 0) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache ? `public, max-age=${cache}` : 'no-store' } });
const decode = s => s.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, d) => String.fromCodePoint(parseInt(d, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const clean = s => decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
async function get(u) {
  const r = await fetch(u, { headers: UA }); if (!r.ok) throw new Error(r.status + ' ' + u);
  const buf = await r.arrayBuffer(), head = new TextDecoder('latin1').decode(buf.slice(0, 2000));
  const cs = (head.match(/charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
  try { return new TextDecoder(/gb/i.test(cs) ? 'gb18030' : /big5/i.test(cs) ? 'big5' : 'utf-8').decode(buf); } catch (e) { return new TextDecoder().decode(buf); }
}
// 抓一頁裡指向書的連結：href 符合 re，連結文字當書名
function links(html, base, re, src) {
  const out = [];
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([^<]*)/gi)) {
    const t = clean(m[2]); if (!t || t.length > 60 || !re.test(m[1])) continue;
    let u; try { u = new URL(decode(m[1]), base).href; } catch (e) { continue; }
    out.push({ t, u, s: src });
  }
  return out;
}
// lightinnj.org 屬靈書報：6 個分類目錄頁，每本書在分類資料夾底下一層（只有 http）
const LIJ = 'http://www.lightinnj.org/%E5%B1%9E%E7%81%B5%E4%B9%A6%E6%8A%A5/';
async function lightinnj() {
  const first = LIJ + encodeURI('001福音类 目录/001福音类 目录.htm');
  const all = html => [...html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)];
  const h0 = await get(first), cats = new Set([first]);
  for (const m of all(h0)) { try { const u = new URL(decode(m[1]), first).href; if (u.startsWith(LIJ) && /%E7%9B%AE%E5%BD%95\/[^/]+\.htm$/i.test(u) && u.slice(LIJ.length).split('/').length === 2) cats.add(u); } catch (e) {} }
  const out = [];
  await Promise.all([...cats].map(async c => {
    const h = c === first ? h0 : await get(c).catch(() => ''), dir = c.slice(0, c.lastIndexOf('/') + 1);
    for (const m of all(h)) {
      const t = clean(m[2]).replace(/\s+/g, ''); if (!t || t.length > 60) continue;
      let u; try { u = new URL(decode(m[1]), c).href; } catch (e) { continue; }
      if (u.startsWith(dir) && u.slice(dir.length).split('/').length === 2) out.push({ t, u, s: 'lij' });
    }
  }));
  return out;
}
const SOURCES = [
  // mana.stmn1.com 職事書報：各類別一頁
  ...[1, 2, 3, 4, 5, 7, 8].map(c => async () => links(await get(`https://mana.stmn1.com/books/${c}/${c}000.html`), `https://mana.stmn1.com/books/${c}/`, /^\d{4,5}\.html$/, 'mana')),
  // 水流職事站 網上圖書
  async () => links(await get('https://www.lsmchinese.org/books/index.html'), 'https://www.lsmchinese.org/books/', /^\d\d-\d{3}-\d{3}\.html$/, 'lsm'),
  lightinnj,
];
export async function onRequestGet({ waitUntil }) {
  const key = new Request('https://cache.local/bks2'), cache = caches.default;
  const hit = await cache.match(key); if (hit) return hit;
  const parts = await Promise.all(SOURCES.map(f => f().catch(() => [])));
  const seen = new Set(), list = [];
  for (const x of parts.flat()) { if (seen.has(x.u)) continue; seen.add(x.u); list.push(x); }
  if (!list.length) return json({ error: '書報清單讀取失敗' }, 502);
  const res = json({ list, n: list.length }, 200, 7 * 86400);
  if (parts.every(p => p.length)) { const p = cache.put(key, res.clone()); if (waitUntil) waitUntil(p); }
  return res;
}
