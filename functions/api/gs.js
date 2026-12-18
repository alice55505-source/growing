// 生命讀經「共追」：花東眾召會每日生命讀經追求（Google Sites）
// GET /api/gs            → { weeks:[{w, t, u, days:[{d,u}]}] }（最新的在最後）
// GET /api/gs?w=週的路徑   → { days:[{d,u}] }
// GET /api/gs?u=某日的路徑 → { u, head:[…], title, blocks:[{h,lv}|{p}] }
const ROOT = '/view/hunandttt/每日生命讀經追求';
const ORIGIN = 'https://sites.google.com';
const UA = { 'User-Agent': 'Mozilla/5.0' };
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const decode = s => s.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (_, d) => String.fromCodePoint(parseInt(d, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const text = s => decode(s.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')).replace(/[ \u3000\u00a0]+$/g, '').trim();
const ZH = { 〇: 0, 零: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function zh2n(s) {
  let n = 0, cur = 0;
  for (const c of s) {
    if (c in ZH) cur = ZH[c];
    else if (c === '十') { n += (cur || 1) * 10; cur = 0; }
    else if (c === '百') { n += (cur || 1) * 100; cur = 0; }
    else if (c === '千') { n += (cur || 1) * 1000; cur = 0; }
  }
  return n + cur;
}
async function cached(ctx, key, ttl, fn) {
  const req = new Request('https://cache.local/gs/' + encodeURIComponent(key));
  const hit = await caches.default.match(req);
  if (hit) return hit.json();
  const data = await fn();
  ctx.waitUntil(caches.default.put(req, new Response(JSON.stringify(data), { headers: { 'Cache-Control': `max-age=${ttl}` } })));
  return data;
}
async function get(path) {
  const r = await fetch(ORIGIN + encodeURI(path), { headers: UA });
  if (!r.ok) throw new Error('讀取失敗（HTTP ' + r.status + '）');
  return r.text();
}
function links(html) {
  const out = [], seen = new Set(), re = /<a[^>]*href="(\/view\/hunandttt\/[^"?#]+)[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(html))) {
    let u; try { u = decodeURIComponent(m[1]); } catch (e) { u = m[1]; }
    if (seen.has(u)) continue; seen.add(u);
    out.push({ u, t: text(m[2]) });
  }
  return out;
}
// 某週底下的每日頁：slug 結尾 -1 … -6
const dayList = (ls, wu) => ls.filter(x => x.u.startsWith(wu + '/') && /-(\d)$/.test(x.u))
  .map(x => ({ d: +x.u.match(/-(\d)$/)[1], u: x.u })).sort((a, b) => a.d - b.d);

async function weeks(ctx) {
  return cached(ctx, 'weeks', 3 * 3600, async () => {
    const ls = links(await get(ROOT));
    const ws = [];
    for (const x of ls) {
      const m = x.t.match(/^第(.+?)週\s*(.*)$/);
      if (!m || x.u.split('/').length !== ROOT.split('/').length + 2) continue;
      const book = (x.u.split('/')[4] || '').replace(/生命讀經$/, '').replace('創世紀', '創世記');
      ws.push({ w: zh2n(m[1]), t: m[2].replace(/~/g, '～'), book, u: x.u, days: dayList(ls, x.u) });
    }
    ws.sort((a, b) => a.w - b.w || (a.u < b.u ? -1 : 1));
    if (!ws.length) throw new Error('找不到共追進度');
    return { weeks: ws };
  });
}
async function days(ctx, wu) {
  return cached(ctx, 'w' + wu, 86400, async () => ({ days: dayList(links(await get(wu)), wu) }));
}
// 字的顏色：紅 r、藍 b、其他 ''
function colorOf(st) {
  const m = (st || '').match(/(?:^|[;\s"])color:\s*#([0-9a-f]{6})/i);
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  if (r >= 0xb0 && g < 0x70 && b < 0x70) return 'r';
  if (b >= 0x90 && b > r + 50 && b > g + 20) return 'b';
  return '';
}
// 一個 <p> → 好幾行，每行是 [[字, 顏色], …]
function runsOf(inner) {
  const lines = [[]], stack = [];
  const re = /<span\b([^>]*)>|<\/span>|<br\s*\/?>|<[^>]+>|([^<]+)/g;
  let m;
  while ((m = re.exec(inner))) {
    if (m[1] !== undefined) { const st = (m[1].match(/style="([^"]*)"/) || [])[1]; const c = colorOf(st); stack.push(c === null ? (stack.length ? stack[stack.length - 1] : '') : c); }
    else if (m[0] === '</span>') stack.pop();
    else if (/^<br/.test(m[0])) lines.push([]);
    else if (m[2] !== undefined) {
      const t = decode(m[2]); if (!t) continue;
      const c = stack.length ? stack[stack.length - 1] : '', L = lines[lines.length - 1], last = L[L.length - 1];
      if (last && last[1] === c) last[0] += t; else L.push([t, c]);
    }
  }
  return lines.map(L => {
    while (L.length && !L[0][0].trim()) L.shift();
    while (L.length && !L[L.length - 1][0].trim()) L.pop();
    if (L.length) { L[0][0] = L[0][0].replace(/^[\s\u00a0]+/, ''); L[L.length - 1][0] = L[L.length - 1][0].replace(/[\s\u3000\u00a0]+$/, ''); }
    return L.filter(r => r[0]);
  }).filter(L => L.length);
}
async function day(ctx, u) {
  return cached(ctx, 'd4' + u, 7 * 86400, async () => {
    const html = await get(u);
    let s = html.indexOf('生命讀經</span></h1>');
    if (s < 0) s = html.search(/<div[^>]*role="main"/);
    const e = html.indexOf('回上一頁', s);
    const body = html.slice(s, e > 0 ? e : undefined);
    const ps = [];
    const re = /<(p|h[1-6]|li)\b[^>]*>([\s\S]*?)<\/\1>/g;
    let m;
    while ((m = re.exec(body))) {
      for (const L of runsOf(m[2])) { const x = L.map(r => r[0]).join(''); if (x.trim() && !/^Image by|Pixabay$/.test(x)) ps.push({ x, L }); }
    }
    const ti = ps.findIndex(({ x }) => /^第[一二三四五六七八九十百〇\d]+篇[\s\u3000]/.test(x));
    const title = ti >= 0 ? ps[ti].x.replace(/\u3000+/g, ' ') : '';
    const head = ps.slice(0, Math.max(ti, 0)).map(p => p.x);
    const blocks = [];
    let sec = '';
    for (const { x, L } of ps.slice(ti + 1)) {
      const cs = L.filter(r => r[0].trim()).map(r => r[1]), blue = cs.includes('b') && cs.every(c => c === 'b' || c === 'r') ? 1 : 0;
      const r = cs.some(c => c) ? L : undefined;
      if (/^(禱讀|生命讀經|當日讀經|晨興餧養|信息選讀)[:：]$/.test(x)) { sec = x[0]; blocks.push({ h: x.replace(/[:：]$/, ''), lv: 1 }); continue; }
      if (sec === '生' && x.length <= 40 && /^[壹貳叁參肆伍陸柒捌玖拾]+[\s\u3000\u00a0、]/.test(x)) { blocks.push({ h: x, lv: 2, r }); continue; }
      if (sec === '生' && x.length <= 40 && /^[一二三四五六七八九十]+[\s\u3000\u00a0、]/.test(x)) { blocks.push({ h: x, lv: 3, r }); continue; }
      if (sec === '生' && x.length <= 24 && !/[。！？，；：」』）]$/.test(x)) { blocks.push({ h: x, lv: 2, blue, r }); continue; }
      blocks.push({ p: x, blue, r });
    }
    if (!blocks.length) throw new Error('找不到內容');
    return { u, head, title, blocks };
  });
}
// 斗六市召會週訊「生命讀經問答」：只取題目
const QA = 'https://sites.google.com/view/the-weekly-news-of-the-church/%E7%94%9F%E5%91%BD%E8%AE%80%E7%B6%93%E5%95%8F%E7%AD%94';
async function qa(ctx) {
  return cached(ctx, 'qa', 3 * 3600, async () => {
    const r = await fetch(QA, { headers: UA });
    if (!r.ok) throw new Error('讀取失敗（HTTP ' + r.status + '）');
    const html = await r.text();
    const ps = [], re = /<(p|h[1-6]|li)\b[^>]*>([\s\S]*?)<\/\1>/g;
    let m;
    while ((m = re.exec(html))) for (const L of runsOf(m[2])) { const x = L.map(r => r[0]).join('').trim(); if (x) ps.push(x); }
    let book = '';
    const msgs = [];
    let cur = null, q = null;
    for (const x of ps) {
      if (/回首頁/.test(x)) { if (msgs.length) break; continue; }
      const b = x.match(/^(.+?)生命讀經\s*第/); if (b && !book) { book = b[1].trim(); continue; }
      const t = x.match(/^第([一二三四五六七八九十百〇]+)篇[\s\u3000]+(.*)$/);
      if (t) { cur = { m: zh2n(t[1]), title: t[2].trim(), qs: [] }; msgs.push(cur); q = null; continue; }
      if (!cur) continue;
      const qq = x.match(/^問題[一二三四五六七八九十\d]+[\s\u3000、，,:：.]*(.+)$/);
      if (qq) { q = { q: qq[1].trim(), a: '' }; cur.qs.push(q); continue; }
      if (q && q.a.length < 600) q.a += x;   // 答案只拿來比對是哪一天的
    }
    return { book, msgs };
  });
}
// 問答網站每週覆蓋、沒有歷史：每次讀到就存進 D1（PUSH_DB 的 qa 表），回傳全部歷史
async function qaAll(ctx) {
  const db = ctx.env && ctx.env.PUSH_DB;
  let cur = null;
  try { cur = await qa(ctx); } catch (e) { if (!db) throw e; }
  if (!db) return cur;
  if (cur && cur.book) {
    const st = db.prepare('INSERT INTO qa (k, book, m, title, qs, upd) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(k) DO UPDATE SET title = ?4, qs = ?5, upd = ?6');
    const rows = cur.msgs.filter(x => x.qs.length).map(x => st.bind(`${cur.book}|${x.m}`, cur.book, x.m, x.title, JSON.stringify(x.qs), Date.now()));
    if (rows.length) ctx.waitUntil(db.batch(rows).catch(() => {}));
  }
  let all = [];
  try { all = (await db.prepare('SELECT book, m, title, qs FROM qa').all()).results.map(r => ({ book: r.book, m: r.m, title: r.title, qs: JSON.parse(r.qs) })); } catch (e) {}
  // 這週的也併進去（剛存還沒寫進去的情況）
  if (cur && cur.book) cur.msgs.forEach(x => { if (x.qs.length && !all.some(y => y.book === cur.book && y.m === x.m)) all.push({ book: cur.book, m: x.m, title: x.title, qs: x.qs }); });
  return { ...(cur || { book: '', msgs: [] }), all };
}
export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  const u = q.get('u'), w = q.get('w');
  const ok = p => p && p.startsWith(ROOT + '/') && !p.includes('..');
  try {
    if (q.get('qa')) return json(await qaAll(ctx));
    if (u) { if (!ok(u)) return json({ error: '網址不對' }, 400); return json(await day(ctx, u)); }
    if (w) { if (!ok(w)) return json({ error: '網址不對' }, 400); return json(await days(ctx, w)); }
    return json(await weeks(ctx));
  } catch (e) { return json({ error: e.message || '讀取失敗' }, 502); }
}
