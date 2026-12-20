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
// mana 初信餵養：一頁裡分好幾個系列，每系列幾週、每週 8 篇 → 每個系列當一本書，目錄直接給
async function manaCxxl() {
  const base = 'https://mana.stmn1.com/cxxl/', html = await get(base + 'index.html');
  const pages = {}; for (const m of html.matchAll(/<div data-role="page" id="(Gallery\d+)"[\s\S]*?(?=<div data-role="page"|$)/g)) pages[m[1]] = m[0];
  const main = html.slice(0, html.search(/<div data-role="page" id="Gallery/));
  const books = []; let cur = null;
  for (const m of main.matchAll(/<a href="#(Gallery\d+)">([^<]*)<\/a>|>\s*((?:初信|牧養|牧养)[^<>]{1,20}?)\s*</g)) {
    if (m[3]) { cur = { t: clean(m[3]), u: base + 'index.html#s' + (books.length + 1), s: 'mana', toc: [] }; books.push(cur); continue; }
    if (!cur || !pages[m[1]]) continue;
    const wk = clean(m[2]).split(/\s+/)[0];
    for (const x of pages[m[1]].matchAll(/<a href="(chuxinhtml\/[^"]+)"[^>]*>([^<]*)<\/a>/g)) cur.toc.push({ t: `${wk}・${clean(x[2])}`, u: base + x[1] });
  }
  const out = books.filter(b => b.toc.length);
  // 牧養材料系列：一般的目錄頁
  for (const m of html.matchAll(/<a href="\.\/(7012\/\d+\/index\d+\.htm)"[^>]*>([^<]*)<\/a>/g)) out.push({ t: '牧養材料・' + clean(m[2]), u: base + m[1], s: 'mana' });
  return out;
}
// mana 李常受文集：每冊是一串連續頁面（沒有目錄頁），給起訖頁號，加入時再抓各頁標題
async function manaLee() {
  const base = 'https://mana.stmn1.com/Lee8/', html = await get(base + 'index.html');
  const vols = []; let year = '';
  for (const m of html.matchAll(/<a href="(\d{6})\.html"\s*>([^<]*)<\/a>/g)) {
    const t = clean(m[2]);
    if (/^李常受文集/.test(t)) { year = t; continue; }
    vols.push({ t: year + t, n: +m[1] });
  }
  const last = +((await get(base + vols[0].n + '.html')).match(/href="(\d{6})\.html"[^>]*>\s*上一页/) || [])[1] || vols[vols.length - 1].n + 80;
  return vols.map((v, i) => ({ t: v.t, u: `${base}${v.n}.html`, s: 'mana', lee: [v.n, i + 1 < vols.length ? vols[i + 1].n - 1 : last] }));
}
// 李常受文集一冊的目錄：GET /api/bks?lee=起-訖（一次最多 40 頁）
async function leeToc(a, b) {
  const base = 'https://mana.stmn1.com/Lee8/', ids = []; for (let i = a; i <= b && ids.length < 40; i++) ids.push(i);
  return Promise.all(ids.map(async i => {
    const u = `${base}${i}.html`, t = ((await get(u).catch(() => '')).match(/<title>([^<]*)/) || [])[1] || '';
    const [, part = '', chap = ''] = t.split('|').map(x => x.trim());
    return { t: !part ? '說明' : !chap || chap === part ? part : `${part}・${chap}`, u };
  }));
}
// christiansquare.org 倪柝聲文集：一頁目錄列出三輯共 62 冊（只有 http）
async function neeColl() {
  const idx = 'http://www.christiansquare.org/%E5%80%AA%E6%9F%9D%E8%81%B2%E6%96%87%E9%9B%86/%E5%80%AA%E6%9F%9D%E5%A3%B0%E6%96%87%E9%9B%86%E7%9A%84%E7%9B%AE%E5%BD%95.htm';
  const html = await get(idx), out = [];
  for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) {
    const t = clean(m[2]).replace(/\s+/g, '').replace('属录人', '属灵人'); if (!t) continue;   // 原網站的錯字
    let u; try { u = new URL(decode(m[1]), idx).href; } catch (e) { continue; }
    if (/%E7%9B%AE%E5%BD%95\.htm$/i.test(u) && u.split('/').length >= 7) out.push({ t, u, s: 'nee' });
  }
  return out;
}
const SOURCES = [
  manaCxxl, manaLee,
  // mana.stmn1.com 職事書報：各類別一頁
  ...[1, 2, 3, 4, 5, 7, 8].map(c => async () => links(await get(`https://mana.stmn1.com/books/${c}/${c}000.html`), `https://mana.stmn1.com/books/${c}/`, /^\d{4,5}\.html$/, 'mana')),
  // 水流職事站 網上圖書
  async () => links(await get('https://www.lsmchinese.org/books/index.html'), 'https://www.lsmchinese.org/books/', /^\d\d-\d{3}-\d{3}\.html$/, 'lsm'),
  lightinnj, neeColl,
];
export async function onRequestGet({ request, waitUntil }) {
  const lee = request && new URL(request.url).searchParams.get('lee');
  if (lee) { const [a, b] = lee.split('-').map(Number); if (!(a >= 880000 && b >= a && b < 890000)) return json({ error: '參數錯誤' }, 400); return json({ toc: await leeToc(a, b) }, 200, 30 * 86400); }
  const key = new Request('https://cache.local/bks5'), cache = caches.default;
  const hit = await cache.match(key); if (hit) return hit;
  const parts = await Promise.all(SOURCES.map(f => f().catch(() => [])));
  const seen = new Set(), list = [];
  for (const x of parts.flat()) { if (seen.has(x.u)) continue; seen.add(x.u); list.push(x); }
  if (!list.length) return json({ error: '書報清單讀取失敗' }, 502);
  const res = json({ list, n: list.length }, 200, 7 * 86400);
  if (parts.every(p => p.length)) { const p = cache.put(key, res.clone()); if (waitUntil) waitUntil(p); }
  return res;
}
