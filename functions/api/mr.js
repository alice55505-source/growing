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

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  try {
    if (q.get('list')) {
      const names = await cached(ctx, 'series-list', 3600, async () => {
        const set = [];
        for (let p = 0; p < 30 && set.length < 4; p++) {
          const items = await listPage(p);
          if (!items.length) break;
          for (const i of items) if (!set.includes(i.series)) set.push(i.series);
        }
        return set;
      });
      return json({ series: names });
    }
    const series = (q.get('series') || '').trim();
    const w = parseInt(q.get('w')), d = parseInt(q.get('d'));
    if (!(w > 0) || !(d >= 0 && d <= 7)) return json({ error: '參數錯誤' }, 400);

    let idx = await cached(ctx, 'idx:' + series, 3 * 3600, () => buildIndex(series));
    let id = idx.index[`${w}-${d}`];
    if (!id) { // 可能是新貼的文章，重新掃描一次（短快取）
      idx = await cached(ctx, 'idx2:' + series + ':' + Math.floor(Date.now() / 6e5), 600, () => buildIndex(series));
      id = idx.index[`${w}-${d}`];
    }
    if (!id) return json({ error: `找不到「${idx.series || series}」第${w}週${d ? '週' + '一二三四五六日'[d - 1] : '綱目'}`, series: idx.series }, 404);
    const art = await cached(ctx, 'art2:' + id, 7 * 86400, () => article(id));
    return json({ series: idx.series, week: w, day: d, ...art });
  } catch (e) {
    return json({ error: '讀取失敗：' + e.message }, 502);
  }
}
