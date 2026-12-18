// GET /api/page?url=… → 抓網頁，取出標題與段落 { url, title, paras:[...] }（簡轉繁在前端做）
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const ENT = { nbsp: ' ', lt: '<', gt: '>', quot: '"', amp: '&', apos: "'", ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', mdash: '—', hellip: '…', middot: '·' };
const decode = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&(\w+);/g, (m, n) => ENT[n.toLowerCase()] ?? m);
const strip = s => decode(s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t\u3000\u00a0]+/g, ' ').trim();

function extract(html) {
  const title = strip((html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)/i) || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  let body = (html.match(/<body[^>]*>([\s\S]*)<\/body>/i) || [, html])[1]
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|button|select|iframe)\b[\s\S]*?<\/\1>/gi, '');
  const art = body.match(/<article\b[\s\S]*?<\/article>/gi);
  if (art && strip(art.join('')).length > 300) body = art.join('\n');
  // 先試 <p>/<h*>；字數夠就用它，否則把區塊標籤當換行
  const ps = [...body.matchAll(/<(p|h[1-6]|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m => strip(m[2])).flatMap(t => t.split(/\n{2,}/));
  let paras = ps.map(t => t.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
  if (paras.join('').length < 300) {
    paras = strip(body.replace(/<\/?(div|p|h[1-6]|li|tr|section|article|blockquote|pre)\b[^>]*>/gi, '\n'))
      .split(/\n+/).map(t => t.trim()).filter(Boolean);
  }
  return { title, paras };
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url).searchParams.get('url') || '';
  if (!/^https?:\/\//i.test(url)) return json({ error: '請貼上 http(s) 開頭的連結' }, 400);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', 'Accept-Language': 'zh-TW,zh;q=0.9' }, redirect: 'follow' });
    if (!r.ok) return json({ error: `網頁讀取失敗（HTTP ${r.status}）` }, 502);
    const buf = await r.arrayBuffer();
    let cs = ((r.headers.get('content-type') || '').match(/charset=([\w-]+)/i) || [])[1];
    if (!cs) {
      const head = new TextDecoder('latin1').decode(buf.slice(0, 4096));
      cs = (head.match(/<meta[^>]+charset=["']?([\w-]+)/i) || [])[1] || 'utf-8';
    }
    let html;
    try { html = new TextDecoder(cs.toLowerCase()).decode(buf); } catch (e) { html = new TextDecoder('utf-8').decode(buf); }
    const { title, paras } = extract(html);
    if (!paras.length) return json({ error: '這個網頁抓不到文字內容' }, 422);
    return json({ url: r.url || url, title, paras });
  } catch (e) {
    return json({ error: '網頁讀取失敗：' + e.message }, 502);
  }
}
