// GET /api/ls?b=書卷(1-66)&m=第幾篇 → 生命讀經（篇數超過該卷時自動接到下一卷）
// GET /api/ls?b=書卷&toc=1 → 該卷篇目
const BASE = 'https://line.twgbr.org/life-study/';
const UA = { 'User-Agent': 'Mozilla/5.0' };
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const decode = s => s.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const text = s => decode(s.replace(/<button[\s\S]*?<\/button>/g, '').replace(/<input[^>]*>/g, '').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '')).trim();

async function cached(ctx, key, ttl, fn) {
  const req = new Request('https://cache.local/ls/' + encodeURIComponent(key));
  const hit = await caches.default.match(req);
  if (hit) return hit.json();
  const data = await fn();
  ctx.waitUntil(caches.default.put(req, new Response(JSON.stringify(data), { headers: { 'Cache-Control': `max-age=${ttl}` } })));
  return data;
}
async function page(path) {
  const r = await fetch(BASE + path, { headers: UA });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}
async function toc(ctx, b) {
  return cached(ctx, 'toc' + b, 7 * 86400, async () => {
    const html = await page(`${b}.html`);
    const book = text((html.match(/<h1>([\s\S]*?)<\/h1>/) || [])[1] || '');
    const re = new RegExp(`href="(?:#C1\\w+|${b}_(\\d+)\\.html)"[^>]*>\\s*(\\d{3})\\s*<`, 'g');
    let n = 0, m;
    while ((m = re.exec(html))) n = Math.max(n, +m[2]);
    return { book, total: n || 1 };
  });
}
async function message(ctx, b, m) {
  return cached(ctx, `msg2_${b}_${m}`, 30 * 86400, async () => {
    const html = await page(m === 1 ? `${b}.html` : `${b}_${m}.html`);
    const start = html.search(/<h3 id="C\d+/);
    if (start < 0) throw new Error('找不到內容');
    const body = html.slice(start);
    const title = text((body.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || [])[1] || '');
    const blocks = [];
    const re = /<p class="calibre\d*">([\s\S]*?)<\/p>|<div id="O\d+" class="O(\d)">([\s\S]*?)<\/div>|<h3 id="C(\d+)/g;
    let x, first = true;
    while ((x = re.exec(body))) {
      if (x[4]) { if (!first) break; first = false; continue; }   // 下一篇開始就停
      if (x[1] !== undefined) { const t = text(x[1]); if (t) blocks.push({ p: t }); }
      else { const t = text(x[3]); if (t) blocks.push({ h: t, lv: +x[2] }); }
    }
    const a = html.match(/(?:https?:\/\/line\.twgbr\.org\/life-study\/)?(mp3\/(?:ot|nt)\/[\w-]+\.mp3)/);
    return { title, blocks, audio: a ? 'https://line.twgbr.org/life-study/' + a[1] : '' };
  });
}

export async function onRequestGet(ctx) {
  const q = new URL(ctx.request.url).searchParams;
  let b = parseInt(q.get('b')), m = parseInt(q.get('m')) || 1;
  if (!(b >= 1 && b <= 66)) return json({ error: '參數錯誤' }, 400);
  try {
    if (q.get('toc')) return json({ b, ...(await toc(ctx, b)) });
    for (let guard = 0; guard < 66; guard++) {        // 超過本卷篇數 → 接下一卷
      const t = await toc(ctx, b);
      if (m <= t.total) return json({ b, m, book: t.book, total: t.total, ...(await message(ctx, b, m)) });
      m -= t.total; b = b % 66 + 1;
    }
    return json({ error: '找不到' }, 404);
  } catch (e) {
    return json({ error: '讀取失敗：' + e.message }, 502);
  }
}
