// Cloudflare Pages Function：從 udn 部落格抓取晨興聖言
// GET /api/mr?series=系列名稱&w=週&d=天(0=綱目, 1-6)
// GET /api/mr?list=1  → 最近的系列名稱
const BLOG = 'https://blog.udn.com';
const UID = 'ymch130';
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; ArielCheckin/1.0)' };
const MAX_PAGES = 40;

const decode = s => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');

// 「晨興聖言-亞伯拉罕、以撒、雅各的神-(W9-5)」
function parseTitle(t) {
  const m = t.match(/晨興聖言-(.+?)-?\s*\(\s*W0*(\d+)\s*-\s*([^)]*)\)/);   // 新系列沒有「-」：晨興聖言-雅歌中所描繪的得勝生活(W1-6)
  if (!m) return null;
  const dm = m[3].match(/\d+/);
  const day = /綱目/.test(m[3]) ? 0 : dm ? +dm[0] : null;
  if (day === null) return null;
  return { series: m[1].trim(), week: +m[2], day };
}

async function cached(ctx, key, ttl, fn) {
  const cache = caches.default;
  const req = new Request('https://cache.local/' + encodeURIComponent(key));
  const hit = await cache.match(req);
  if (hit) return hit.json();
  const data = await fn();
  ctx.waitUntil(cache.put(req, new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${ttl}` },
  })));
  return data;
}

async function listPage(pno) {
  const url = `${BLOG}/blog/mobile/m_article_list_head_ajax.jsp?uid=${UID}&pno=${pno}`;
  const html = await (await fetch(url, { headers: UA })).text();
  const out = [];
  const re = /href="\/mobile\/ymch130\/(\d+)"[\s\S]*?<span class="article_title">([^<]*)<\/span>/g;
  let m;
  while ((m = re.exec(html))) {
    const info = parseTitle(decode(m[2]));
    if (info) out.push({ id: m[1], ...info });
  }
  return out;
}

// 依序掃描列表頁，建立某系列的索引 {"週-天": 文章id}
async function buildIndex(series) {
  const index = {};
  let seen = false, missAfter = 0;
  for (let p = 0; p < MAX_PAGES; p++) {
    const items = await listPage(p);
    if (!items.length) break;
    if (!series && items.length) series = items[0].series;
    for (const i of items) if (i.series === series) {
      const k = `${i.week}-${i.day}`;
      if (!index[k]) index[k] = i.id;
    }
    if (items.some(i => i.series === series)) { seen = true; missAfter = 0; }
    else if (seen && ++missAfter >= 2) break;
  }
  return { series, index };
}

async function article(id) {
  let r = await fetch(`${BLOG}/mobile/${UID}/${id}`, { headers: UA }), html = await r.text();
  if (html.indexOf('<div id="article_show_content">') < 0) { r = await fetch(`${BLOG}/${UID}/${id}`, { headers: UA }); html = await r.text(); }   // 手機版抓不到就改抓電腦版
  const title = decode((html.match(/<div class="article_topic">([^<]*)<\/div>/) || [])[1] || (html.match(/<title>([^<]*)/) || [])[1] || '');
  const start = html.indexOf('<div id="article_show_content">');
  if (start < 0) throw new Error(`找不到文章內容（${r.status} ${html.replace(/\s+/g, ' ').slice(0, 160)}）`);
  const end = html.indexOf('</div>', start);
  const lines = decode(html.slice(start, end)
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, ''))
    .split('\n').map(s => s.trim()).filter(Boolean);
  // 英文從「WEEK 8」或「Week Eight」那行開始
  const cut = lines.findIndex(l => /^WEEK\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/i.test(l));
  const zh = (cut > 0 ? lines.slice(0, cut) : lines).filter(l => !/^W\d+-d?\w+-(ch|en)$/i.test(l));
  const en = cut > 0 ? lines.slice(cut).filter(l => !/^W\d+-d?\w+-(ch|en)$/i.test(l)) : [];
  return { id, title, url: `${BLOG}/ymch130/${id}`, zh, en };
}

// ---------- 備用來源：mygoodland.notion.site（簡體；udn 擋伺服器時用） ----------
// 首頁的 header_4 連到各特會頁 →「總題：…」＋資料庫（第N篇）→ 篇裡的「晨兴喂养」頁 →「第X周 • 周Y」頁
const NH = 'https://mygoodland.notion.site', NROOT = '117eeafd-2854-4582-8856-f7d6be113607';
const nPost = async (p, body) => { const r = await fetch(`${NH}/api/v3/${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...UA }, body: JSON.stringify(body) }); if (!r.ok) throw new Error('notion ' + r.status); return r.json(); };
const nUn = x => x && (x.value && x.value.value ? x.value.value : x.value);
const nTxt = v => ((v && v.properties && v.properties.title) || []).map(x => x[0]).join('');
const nUuid = h => h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
async function nPage(id) {
  const j = await nPost('loadPageChunk', { pageId: id, limit: 300, cursor: { stack: [] }, chunkNumber: 0, verticalColumns: false });
  const B = j.recordMap.block || {}, root = nUn(B[id]) || {};
  return { root, kids: (root.content || []).map(c => nUn(B[c])).filter(Boolean), coll: j.recordMap.collection || {} };
}
const CN = '〇一二三四五六七八九';
const cn2n = t => { if (/^\d+$/.test(t)) return +t; const m = t.match(/^([一二三四五六七八九]?)(十?)([一二三四五六七八九]?)$/); if (!m) return 0; return m[2] ? (m[1] ? CN.indexOf(m[1]) : 1) * 10 + (m[3] ? CN.indexOf(m[3]) : 0) : CN.indexOf(m[1]); };
// 特會清單：[{ name(簡體總題), page }]
async function nSeries() {
  const { kids } = await nPage(NROOT), out = [];
  for (const v of kids) {
    if (v.type !== 'header_4') continue;
    const link = ((v.properties && v.properties.title) || []).flatMap(x => x[1] || []).find(a => a[0] === 'a');
    const m = link && link[1].match(/\/p\/([0-9a-f]{32})/); if (!m) continue;
    const pg = nUuid(m[1]), p = await nPage(pg);
    const t = p.kids.map(nTxt).find(x => /^总题[：:]/.test(x));
    const cv = /^collection_view/.test(p.root.type) ? p.root : p.kids.find(x => /^collection_view/.test(x.type));   // 有的連結直接就是資料庫
    if (!cv) continue;
    const s = { name: t ? t.replace(/^总题[：:]\s*/, '').trim() : nTxt(v).replace(/^\d{4}年/, ''), coll: cv.collection_id, view: (cv.view_ids || [])[0], space: cv.space_id };
    const w = await nWeeks(s); s.wk = w.wk; s.wt = w.wt; s.key = s.name + w.titles;   // 比對系列名稱用：總題＋各篇標題
    out.push(s);
  }
  return out;
}
// 簡繁不同字：用共同字比例找最像的系列
const nSim = (a, b) => { const A = [...a.replace(/[\s、，]/g, '')], B = new Set(b); return A.length ? A.filter(c => B.has(c)).length / A.length : 0; };
async function nWeeks(s) {
  const j = await nPost('queryCollection?src=initial_load', { source: { type: 'collection', id: s.coll, spaceId: s.space }, collectionView: { id: s.view, spaceId: s.space }, loader: { type: 'reducer', reducers: { collection_group_results: { type: 'results', limit: 100 } }, searchQuery: '', userTimeZone: 'Asia/Taipei' } });
  const ids = (((j.result || {}).reducerResults || {}).collection_group_results || {}).blockIds || [], B = (j.recordMap || {}).block || {}, wk = {};
  let titles = ''; const wt = {};
  ids.forEach(id => { const t = nTxt(nUn(B[id])), m = t.match(/^第(.{1,3})篇/); if (m && cn2n(m[1])) { wk[cn2n(m[1])] = id; wt[cn2n(m[1])] = t.replace(/^第.{1,3}篇\s*/, ''); titles += t; } });
  return { wk, wt, titles };
}
async function nDays(weekPage) {
  const feed = (await nPage(weekPage)).kids.find(v => v.type === 'page' && /晨兴喂养|晨興餧養/.test(nTxt(v))); if (!feed) return {};
  const days = {};
  (await nPage(feed.id)).kids.forEach(v => { const m = nTxt(v).match(/周([一二三四五六日])\s*$/); if (v.type === 'page' && m) days['一二三四五六日'.indexOf(m[1]) + 1] = v.id; });
  return days;
}
// 一天：做成和 udn 一樣的行（晨興餧養、經節、信息選讀、參讀），簡體交給前端轉繁體
async function nDay(id) {
  const { root, kids } = await nPage(id), zh = [nTxt(root)], outline = [];
  // 綱目裡每點後面的「📖 经文」摺疊塊：子區塊沒跟著頁面載入，另外一次抓
  const tg = kids.filter(v => v.type === 'toggle').flatMap(v => v.content || []), vs = {};
  if (tg.length) {
    const j = await nPost('syncRecordValuesMain', { requests: tg.map(x => ({ pointer: { table: 'block', id: x }, version: -1 })) });
    const B = (j.recordMap || {}).block || {}; tg.forEach(x => { vs[x] = nTxt(nUn(B[x])).trim(); });
  }
  let sec = '';
  for (const v of kids) {
    const t = nTxt(v).trim();
    const isSec = v.type === 'sub_header' && /晨兴音频|纲目|綱目|晨兴喂养|信息选读|^[🎵📖]/.test(t);
    if (isSec && /纲目|綱目/.test(t)) { sec = 'ol'; continue; }
    if (sec === 'ol' && !isSec) {
      if (v.type === 'toggle') { if (outline.length) outline[outline.length - 1].vs.push(...(v.content || []).map(x => vs[x]).filter(Boolean)); }
      else if (t) outline.push({ p: t, vs: [] });
      continue;
    }
    if (v.type === 'sub_header') { sec = /晨兴喂养/.test(t) ? 'feed' : /信息选读/.test(t) ? 'msg' : 'skip'; if (sec === 'feed') zh.push('晨兴喂养'); else if (sec === 'msg') zh.push('📖信息选读'); continue; }
    if (/^\p{Extended_Pictographic}/u.test(t) && !/晨兴喂养|信息选读/.test(t)) { sec = 'skip'; continue; }   // 🌅晨光同行、五分钟好时光等附加影片
    if (!t || sec === 'skip' || !sec || v.type === 'toggle' || v.type === 'audio' || v.type === 'video') continue;
    if (/^参读[：:]/.test(t)) { zh.push(t); sec = 'skip'; continue; }
    // 經節「歌一2　愿他…」→ 加『』，前端才認得是經節
    const vm = sec === 'feed' && !/^[\s　]/.test(nTxt(v)) && t.match(/^(\S{1,14}?\d[\d～~，、上下中]*)　+(.+)$/);
    zh.push(vm ? `${vm[1]}　『${vm[2]}』` : t);
  }
  return { id, title: nTxt(root), url: `${NH}/${id.replace(/-/g, '')}`, zh, en: [], outline, simp: 1 };
}
// 目前進度（最新系列）：晨興 podcast 清單「第一週（週五）【雅歌中所描繪的得勝生活】」，新的在前
async function feedSeries() {
  const x = await (await fetch('https://feeds.feedburner.com/morning-revival', { headers: UA })).text(), out = [];
  for (const m of x.matchAll(/<title>[^<]*?【([^】]+)】/g)) if (!out.includes(m[1].trim())) out.push(m[1].trim());
  return out;
}
// 最新系列從哪個週一開始：取該系列第一週最早一集的發布日；週五～週日發的算下一週
async function feedNow() {
  const x = await (await fetch('https://feeds.feedburner.com/morning-revival', { headers: UA })).text();
  const items = [...x.matchAll(/<item>[\s\S]*?<\/item>/g)].map(m => {
    const t = (m[0].match(/<title>([^<]*)/) || [])[1] || '', p = (m[0].match(/<pubDate>([^<]*)/) || [])[1] || '';
    const s = (t.match(/【([^】]+)】/) || [])[1], w = (t.match(/第(.)週/) || [])[1];
    return s ? { s: s.trim(), w, t: Date.parse(p) } : null;
  }).filter(Boolean);
  if (!items.length) return null;
  const s = items[0].s, L = items.filter(i => i.s === s && i.t && '一二三四五六七八九十'.includes(i.w)).sort((a, b) => a.t - b.t);
  if (!L.length) return { series: s };
  const n = '一二三四五六七八九十'.indexOf(L[0].w), d = new Date(L[0].t + 8 * 3600e3);   // 台灣時間
  const wd = d.getUTCDay(), back = (wd + 6) % 7, mon = new Date(d - back * 864e5 + (wd === 0 || wd >= 5 ? 7 * 864e5 : 0) - n * 7 * 864e5);
  return { series: s, anchor: mon.toISOString().slice(0, 10) };
}
// 職事文摘：每篇底下的「职事文摘」頁，幾份 PDF＋音檔；連結用 notion 的 signed 網址（點了會轉到檔案）
async function nDigest(weekPage) {
  const pg = (await nPage(weekPage)).kids.find(v => v.type === 'page' && /职事文摘|職事文摘/.test(nTxt(v))); if (!pg) return [];
  const out = []; let cur = null;
  const url = v => { const src = (((v.properties || {}).source || [])[0] || [])[0] || ''; return src ? `${NH}/signed/${encodeURIComponent(src)}?table=block&id=${v.id}&spaceId=${v.space_id}&cache=v2` : ''; };
  for (const v of (await nPage(pg.id)).kids) {
    if (/header/.test(v.type)) out.push(cur = { title: nTxt(v) });
    else if (v.type === 'file' || v.type === 'pdf' || v.type === 'audio') {
      if (!cur) out.push(cur = { title: nTxt(v).replace(/\.\w+$/, '') });
      cur[v.type === 'audio' ? 'audio' : 'pdf'] = url(v);
    }
  }
  return out.filter(x => x.pdf || x.audio);
}
// 負擔應用：每篇底下的「负担应用」頁，整段文字（簡體，前端轉繁體）
async function nBurden(weekPage) {
  const pg = (await nPage(weekPage)).kids.find(v => v.type === 'page' && /负担应用|負擔應用/.test(nTxt(v))); if (!pg) return [];
  return (await nPage(pg.id)).kids.filter(v => v.type !== 'header' && /header|text|quote|bulleted|numbered|callout|toggle/.test(v.type))
    .map(v => nTxt(v).trim()).filter(t => t && !/^(负担应用|負擔應用)[：:]?$/.test(t));
}
async function notionBurden(ctx, series, w) {
  const list = await cached(ctx, 'n-series3', 3 * 3600, nSeries);
  if (!series) series = ((await cached(ctx, 'feed-series', 3600, feedSeries).catch(() => [])) || [])[0] || '';
  const s = list.map(x => [x, nSim(series, x.key)]).sort((a, b) => b[1] - a[1]).filter(x => x[1] >= 0.5).map(x => x[0])[0];
  if (!s || !s.wk[w]) return [];
  const cache = caches.default, req = new Request('https://cache.local/' + encodeURIComponent('n-bd1:' + s.wk[w]));
  const hit = await cache.match(req); if (hit) return hit.json();
  const out = await nBurden(s.wk[w]);
  ctx.waitUntil(cache.put(req, new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${out.length ? 3 * 3600 : 600}` } })));
  return out;
}
async function notionDigest(ctx, series, w) {
  const list = await cached(ctx, 'n-series3', 3 * 3600, nSeries);
  if (!series) series = ((await cached(ctx, 'feed-series', 3600, feedSeries).catch(() => [])) || [])[0] || '';
  const s = list.map(x => [x, nSim(series, x.key)]).sort((a, b) => b[1] - a[1]).filter(x => x[1] >= 0.5).map(x => x[0])[0];
  if (!s || !s.wk[w]) return [];
  // 還沒有文摘：只存 10 分鐘，notion 一放上來很快就抓得到；有了就存 3 小時
  const cache = caches.default, req = new Request('https://cache.local/' + encodeURIComponent('n-dig2:' + s.wk[w]));
  const hit = await cache.match(req); if (hit) return hit.json();
  const items = await nDigest(s.wk[w]);
  ctx.waitUntil(cache.put(req, new Response(JSON.stringify(items), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${items.length ? 3 * 3600 : 600}` } })));
  return items;
}
// 每天的主題與要點：屏東召會部落格「晨興聖言指引」。每天那行的「朗讀」連到 notion 那天的頁面 → 用它對到系列、週、天
const PTC = 'https://pingtungchurch33.blogspot.com/feeds/posts/default/-/' + encodeURIComponent('[F4]  晨興聖言指引') + '?alt=json&max-results=12';
const unEnt = t => t.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
function ptcDays(html) {
  // 這週的「問題」：Google 雲端硬碟上的一張圖
  const q = (html.match(/drive\.google\.com\/open\?id=([\w-]+)[^"]*"[^>]*>\s*問題/) || [])[1] || '';
  const t = unEnt(html.replace(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (m, h, x) => /朗讀/.test(x) ? `${x}[[${h}]]` : x)
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ''));
  const out = {}; let cur = null;
  for (let l of t.split('\n')) {
    l = l.trim(); if (!l) continue;
    const d = l.match(/^\d{1,2}\/\d{1,2}\s*週[一二三四五六日]/);
    if (d) { const id = (l.match(/notion\.site\/(?:[^\]]*-)?([0-9a-f]{32})/) || [])[1]; cur = id ? (out[id] = { t: '', p: [], q }) : null; continue; }
    if (!cur) continue;
    const m = l.match(/^主題[：:]\s*(.+)/); if (m) { cur.t = m[1].trim(); continue; }
    const n = l.match(/^\d{1,2}\s*[.．、]\s*(.+)/); if (n && cur.t) cur.p.push(n[1].trim());
  }
  return out;
}
async function notionPts(ctx, series, w) {
  const list = await cached(ctx, 'n-series3', 3 * 3600, nSeries);
  if (!series) series = ((await cached(ctx, 'feed-series', 3600, feedSeries).catch(() => [])) || [])[0] || '';
  const s = list.map(x => [x, nSim(series, x.key)]).sort((a, b) => b[1] - a[1]).filter(x => x[1] >= 0.5).map(x => x[0])[0];
  if (!s || !s.wk[w]) return {};
  const days = await cached(ctx, 'n-days:' + s.wk[w], 3 * 3600, () => nDays(s.wk[w]));
  const cache = caches.default, req = new Request('https://cache.local/' + encodeURIComponent('ptc-pts2:' + s.wk[w]));
  const hit = await cache.match(req); if (hit) return hit.json();
  const j = await (await fetch(PTC, { headers: UA })).json(), all = {};
  for (const e of (j.feed || {}).entry || []) Object.assign(all, ptcDays(((e.content || {}).$t) || ''));
  const out = {};
  for (const [d, id] of Object.entries(days)) { const x = all[id.replace(/-/g, '')]; if (x && (x.t || x.q)) out[d] = x; }
  ctx.waitUntil(cache.put(req, new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${Object.keys(out).length ? 3 * 3600 : 600}` } })));
  return out;
}
async function notionMR(ctx, series, w, d) {
  const list = await cached(ctx, 'n-series3', 3 * 3600, nSeries);
  if (!list.length) throw new Error('備用來源沒有資料');
  if (!series) series = ((await cached(ctx, 'feed-series', 3600, feedSeries).catch(() => [])) || [])[0] || '';   // 沒指定 → podcast 最新的系列
  const s = series ? list.map(x => [x, nSim(series, x.key)]).sort((a, b) => b[1] - a[1]).filter(x => x[1] >= 0.5).map(x => x[0])[0] : list[list.length - 1];
  if (!s) return null;
  const wk = s.wk;
  if (!wk[w]) return { series: s.name, simp: 1, miss: true };
  const days = await cached(ctx, 'n-days:' + wk[w], 3 * 3600, () => nDays(wk[w]));
  if (!d) {   // 綱目（主日）：把週一到週六每天的綱目接起來，篇題、讀經只留一次
    const ol0 = [], top = [];
    for (let k = 1; k <= 6; k++) {
      if (!days[k]) continue;
      const x = await cached(ctx, 'n-day2:' + days[k], 86400, () => nDay(days[k]));
      const items = (x.outline || []).filter(o => { if (/^第.{1,3}篇|^读经[：:]|^讀經[：:]/.test(o.p)) { if (k === Object.keys(days).map(Number).sort((a, b) => a - b)[0]) top.push(o); return false; } return true; });
      ol0.push({ d: k, items });
    }
    if (!ol0.length) return { series: s.name, simp: 1, miss: true };
    return { series: series || s.name, week: w, day: 0, wtitle: (s.wt || {})[w] || '', id: wk[w], title: `第${w}篇`, url: `${NH}/${wk[w].replace(/-/g, '')}`, zh: [], top, en: [], ol0, simp: 1 };
  }
  if (!days[d]) return { series: s.name, simp: 1, miss: true };
  return { series: series || s.name, week: w, day: d, wtitle: (s.wt || {})[w] || '', ...(await cached(ctx, 'n-day2:' + days[d], 86400, () => nDay(days[d]))) };
}

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  try {
    if (q.get('burden')) return json({ lines: await notionBurden(ctx, (q.get('series') || '').trim(), parseInt(q.get('w')) || 1), simp: 1 });
    if (q.get('pts')) return json({ days: await notionPts(ctx, (q.get('series') || '').trim(), parseInt(q.get('w')) || 1) });
    if (q.get('digest')) return json({ items: await notionDigest(ctx, (q.get('series') || '').trim(), parseInt(q.get('w')) || 1), simp: 1 });
    if (q.get('list')) {
      const fs = await cached(ctx, 'feed-series', 3600, feedSeries).catch(() => []);
      if (fs.length) {
        // 每個系列有幾週（notion 的篇數），前端用來在讀完一本時接到下一本
        const ns = await cached(ctx, 'n-series3', 3 * 3600, nSeries).catch(() => []), weeks = {};
        for (const f of fs.slice(0, 4)) { const m = ns.map(x => [x, nSim(f, x.key)]).sort((a, b) => b[1] - a[1])[0]; if (m && m[1] >= 0.5) weeks[f] = Math.max(...Object.keys(m[0].wk).map(Number)); }
        return json({ series: fs.slice(0, 4), weeks, now: await cached(ctx, 'feed-now', 3600, feedNow).catch(() => null) });
      }
      const names = await cached(ctx, 'series-list', 3600, async () => {
        const set = [];
        for (let p = 0; p < 30 && set.length < 4; p++) {
          const items = await listPage(p);
          if (!items.length) break;
          for (const i of items) if (!set.includes(i.series)) set.push(i.series);
        }
        return set;
      });
      if (names.length) return json({ series: names });
      const ns = await cached(ctx, 'n-series3', 3 * 3600, nSeries);   // udn 抓不到 → notion 的特會（簡體，前端轉繁體）
      return json({ series: ns.map(x => x.name).reverse(), simp: 1 });
    }
    const series = (q.get('series') || '').trim();
    const w = parseInt(q.get('w')), d = parseInt(q.get('d'));
    if (!(w > 0) || !(d >= 0 && d <= 7)) return json({ error: '參數錯誤' }, 400);

    // 內容一律先用 notion；notion 沒有的才去 udn
    if (q.get('src') !== 'udn') { const n = await notionMR(ctx, series, w, d).catch(() => null); if (n && n.zh) { if (series) n.series = series; return json(n); } }
    if (q.get('src') === 'notion') { const n = await notionMR(ctx, series, w, d); return json(n && n.zh ? n : { error: '找不到', ...n }, n && n.zh ? 200 : 404); }   // 測試用：直接用備用來源
    let idx = await cached(ctx, 'idx:' + series, 3 * 3600, () => buildIndex(series)).catch(() => ({ series, index: {} }));
    let id = idx.index[`${w}-${d}`];
    if (!id) { // 可能是新貼的文章，重新掃描一次（短快取）
      idx = await cached(ctx, 'idx2:' + series + ':' + Math.floor(Date.now() / 6e5), 600, () => buildIndex(series));
      id = idx.index[`${w}-${d}`];
    }
    let art = null;
    if (id) art = await cached(ctx, 'art2:' + id, 7 * 86400, () => article(id)).catch(() => null);
    if (art) return json({ series: idx.series, week: w, day: d, ...art });
    return json({ error: `找不到「${idx.series || series}」第${w}週${d ? '週' + '一二三四五六日'[d - 1] : '綱目'}`, series: idx.series }, 404);
  } catch (e) {
    return json({ error: '讀取失敗：' + e.message }, 502);
  }
}
