// GET /api/page?url=… → 抓網頁，取出標題與段落 { url, title, paras:[...] }（簡轉繁在前端做）
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const ENT = { nbsp: ' ', lt: '<', gt: '>', quot: '"', amp: '&', apos: "'", ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', mdash: '—', hellip: '…', middot: '·' };
const decode = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&(\w+);/g, (m, n) => ENT[n.toLowerCase()] ?? m);
const strip = s => decode(s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[ \t\u3000\u00a0]+/g, ' ').trim();

// 目錄頁：找出同一種網址格式、數量最多的一組連結（各章）
function tocLinks(body, base) {
  const host = new URL(base).host, groups = {}, seen = new Set();
  for (const m of body.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let u; try { u = new URL(decode(m[1]).trim(), base); } catch (e) { continue; }
    if (!/^https?:$/.test(u.protocol) || u.host !== host) continue;
    u.hash = '';
    const href = u.href, t = strip(m[2]).replace(/\s+/g, ' ').trim();
    if (!t || t.length > 80 || seen.has(href) || href === base) continue;
    if (/^(首頁|首页|上一[章頁页篇]|下一[章頁页篇]|返回|回首[頁页]|回目錄|回目录|目錄|目录|登入|登录|註冊|注册|more|next|prev|home)$/i.test(t)) continue;
    seen.add(href);
    const path = u.pathname.replace(/\d+/g, '#'), q = '?' + [...u.searchParams.keys()].sort().join('&');
    const dir = path.replace(/[^/]*$/, ''), ext = (path.match(/\.[a-z]+$/i) || [''])[0];
    const item = { t: /^\d+$/.test(t) ? `第 ${+t} 篇` : t, u: href };
    for (const key of ['p:' + path + q, 'd:' + dir + '*' + ext + q]) (groups[key] = groups[key] || []).push(item);
  }
  // 先找「網址只差數字」的一組（最準），找不到再用同資料夾的一組
  const pick = pre => Object.entries(groups).filter(([k]) => k.startsWith(pre)).map(([, v]) => v).sort((a, b) => b.length - a.length)[0] || [];
  // 只有兩篇的書：網址格式跟目錄頁本身不一樣（例：2001.html → 2001-1.html、2001-2.html）也算目錄
  const selfP = 'p:' + new URL(base).pathname.replace(/\d+/g, '#') + '?' + [...new URL(base).searchParams.keys()].sort().join('&');
  const p2 = Object.entries(groups).filter(([k, v]) => k.startsWith('p:') && k !== selfP && v.length >= 2).sort((a, b) => b[1].length - a[1].length)[0];
  if (pick('p:').length < 3 && p2) { const l = p2[1].slice(); l.weak = true; return l; }
  const best = pick('p:').length >= 3 ? pick('p:') : pick('d:');
  return best.length >= 3 ? best : [];
}

// 拿掉一整個區塊（含裡面巢狀的 div）
function dropBlock(body, openRe, out, rep) {
  let from = 0;
  for (let k = 0; k < 5000; k++) {
    const re0 = new RegExp(openRe.source, 'gi'); re0.lastIndex = from;
    const m = re0.exec(body); if (!m) return body;
    const tag = (m[0].match(/^<(\w+)/) || [, 'div'])[1].toLowerCase(), re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'gi');
    re.lastIndex = m.index + m[0].length; let depth = 1, t, end = body.length;
    while ((t = re.exec(body))) { depth += t[1] ? -1 : 1; if (!depth) { end = t.index + t[0].length; break; } }
    if (out) out.push(body.slice(m.index, end));
    const r = rep ? rep(body.slice(m.index, end)) : '';
    body = body.slice(0, m.index) + r + body.slice(end); from = m.index + r.length;
  }
  return body;
}
function extract(html, base) {
  let title = strip((html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)/i) || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  // 去掉標題前的編號、後面的「丨目录」之類
  title = title.replace(/^\d+\s*/, '').replace(/\s*[丨|｜\-–—_]\s*(目[录錄]|首[页頁]|目次)\s*$/, '').trim();
  // 水流職事站：正文夾在固定的註解之間，外面是整站導覽
  const on = html.match(/<!--\s*begin text for online reading\s*-->([\s\S]*?)<!--\s*end online reading text\s*-->/i);
  if (on) on[1] = on[1].replace(/<div class="ls-title">[\s\S]*?<\/div>/i, '').replace(/\r?\n[ \t\u3000]*\r?\n/g, '</p><p>');   // 整章在一個 <p> 裡，用空行分段
  let body = (on || html.match(/<body[^>]*>([\s\S]*)<\/body>/i) || [, html])[1]
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form|button|select|iframe)\b[\s\S]*?<\/\1>/gi, '');
  let toc = tocLinks(body, base);
  if (toc.weak && strip(body).length > toc.reduce((n, x) => n + x.t.length, 0) * 4 + 800) toc = [];   // 一般文章裡剛好有兩個同樣格式的連結，不是目錄
  // 經文彈出框（點經節跳出的 modal）不要，經節名稱留在原句裡
  body = dropBlock(body, /<div\b[^>]*class\s*=\s*["']?modal\b[^>]*>/i);
  // 段落沒有關（<p> 比 </p> 多，例如 lightinnj）：每個 <p 前面先關掉上一段
  if ((body.match(/<p\b/gi) || []).length > (body.match(/<\/p>/gi) || []).length * 1.5) body = body.replace(/<p\b/gi, '</p><p');
  // 綱目：「纲目」小標後面緊接的那一整塊（裡面一行一行是 class="l1"、"l2"…，有的還夾每一點的「读经：」）
  //       → 從內文拿出來另外給（前端摺起來）；找不到小標就只抓 l1/l2 那些列
  const rowLine = r => {
    const lv = (r.match(/class\s*=\s*["']?l(\d)/i) || [, 1])[1];
    const inner = r.replace(/^<div\b[^>]*>/i, '').replace(/<\/div>\s*$/i, '');
    const cells = inner.split(/<\/?div\b[^>]*>/i).map(strip).filter(t => t && t !== '　');
    return cells.length ? lv + '|' + cells.join('　') : '';
  };
  const ol = [];
  const hm = /<(div|p|h[1-6])\b[^>]*>\s*(?:纲目|綱目)\s*<\/\1>/i.exec(body);
  if (hm) {
    const after = body.slice(hm.index + hm[0].length), blk = [];
    const rest = dropBlock(after.replace(/^\s*(<br\s*\/?>|\s|　|&nbsp;)*/i, ''), /^<div\b[^>]*>/i, blk);
    if (blk.length) {
      const rows = []; let g = blk[0].replace(/^<div\b[^>]*>/i, '');
      g = dropBlock(g, /<div\b[^>]*class\s*=\s*["']?l\d\b[^>]*>/i, rows);
      // 列換成記號，剩下的（每一點的读经和經文）照順序插回去
      let k = 0; const src = blk[0].replace(/^<div\b[^>]*>/i, '');
      const marked0 = dropBlock(src, /<div\b[^>]*class\s*=\s*["']?l\d\b[^>]*>/i, null, () => `\n@@${k++}@@\n`);
      // 有的網站內文開頭也包在同一塊裡：最後一行綱目之後的都還給內文
      const cut = k ? marked0.lastIndexOf(`@@${k - 1}@@`) + `@@${k - 1}@@`.length : marked0.length;
      const marked = marked0.slice(0, cut), tail = marked0.slice(cut);
      strip(marked.replace(/<\/?(div|p|br|li|tr)\b[^>]*>/gi, '\n')).split(/\n+/).map(t => t.trim()).filter(t => t && t !== '　').forEach(t => {
        const m = t.match(/^@@(\d+)@@$/);
        if (m) { const x = rowLine(rows[+m[1]] || ''); if (x) ol.push(x); }
        else if (/^(读经|讀經)\s*[：:]$/.test(t)) ol.push('v|' + t);
        else if (ol.length && /^v\|(读经|讀經)\s*[：:]$/.test(ol[ol.length - 1])) ol[ol.length - 1] += t;
        else ol.push('v|' + t);
      });
      body = body.slice(0, hm.index) + (k ? tail : '') + rest;
    } else body = body.slice(0, hm.index) + after;
  }
  if (!ol.length) {
    // 晨興聖言體（mana 初信餵養／初信讀本）：綱目在第一個 cn1 小標之前，裡面夾「周一」「周二、周三」→ 記成 0|周一；後面內文的 l1/l2 不算綱目
    const cn = body.search(/<div\b[^>]*class\s*=\s*["']?cn1\b/i);
    const cut = cn > 0 && /class\s*=\s*["']?l\d/i.test(body.slice(0, cn)) ? cn : body.length;
    let head = body.slice(0, cut); const tail = body.slice(cut), D = '[周週][一二三四五六日]';
    if (tail) head = head.replace(new RegExp(`(>\\s*)(${D}(?:、${D})*)(?=\\s*<)`, 'g'), (m, a, d) => `${a}<div class=l0>${d}</div>`);
    const rows = [];
    if (cn > 0 && !tail && /晨[兴興]/.test(title)) {   // 初信讀本：l1/l2 是最後「學習與光照」的問題，留在內文、一題一行
      head = dropBlock(head, /<div\b[^>]*class\s*=\s*["']?l\d\b[^>]*>/i, null, r => `<div>${rowLine(r).replace(/^\d\|/, '')}</div>`);
    } else head = dropBlock(head, /<div\b[^>]*class\s*=\s*["']?l\d\b[^>]*>/i, rows);
    body = head + tail;
    rows.map(rowLine).filter(Boolean).forEach(x => ol.push(x));
  }
  body = dropBlock(body, /<div\b[^>]*\bid\s*=\s*["']?GM\b[^>]*>/i);
  // 小標題裡面還包一層編號（<div class=cn1><div>壹</div>　標題</div>）→ 合成一行
  body = body.replace(/(<div\b[^>]*class\s*=\s*["']?[^"'>]*\bcn\d*\b[^>]*>)\s*<div\b[^>]*>([^<]{1,6})<\/div>/gi, '$1$2　');
  // 小標題：<h1>～<h6>，或 class 像 title／head／cn1 的短區塊 → 前面加 §§ 標記
  body = body.replace(/<(h[1-6]|div|p)\b([^>]*)>((?:(?!<\/?(?:div|p|h[1-6])\b)[\s\S])*?)<\/\1>/gi, (m, tag, attrs, inner) => {
    const t = strip(inner).replace(/\s+/g, ' ');
    const headish = /^h/i.test(tag) || /class\s*=\s*["']?[^"'>]*\b(cn\d*|title|subtitle|sub-?title|heading|head|subhead)\b/i.test(attrs);
    return headish && t && t.length <= 40 ? `<p>§§${/class\s*=\s*["']?cn1\b/i.test(attrs) ? '¶' : ''}${t}</p>` : m;
  });
  const art = body.match(/<article\b[\s\S]*?<\/article>/gi);
  if (art && strip(art.join('')).length > 300) body = art.join('\n');
  // 先試 <p>/<h*>；字數夠就用它，否則把區塊標籤當換行
  const ps = [...body.matchAll(/<(p|h[1-6]|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map(m => strip(m[2])).flatMap(t => t.split(/\n{2,}/));
  let paras = ps.map(t => t.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
  if (paras.filter(t => !t.startsWith('§§')).join('').length < 300) {   // 小標題不算：只有小標題是 <p>、內文在 <div> 的網站
    paras = strip(body.replace(/<\/?(div|p|h[1-6]|li|tr|section|article|blockquote|pre)\b[^>]*>/gi, '\n'))
      .split(/\n+/).map(t => t.trim()).filter(Boolean);
  }
  // 去掉上一章、下一章、目錄之類的導覽字
  paras = paras.filter(t => !/^[\s|｜·•<>《》«»←→]*(首頁|首页|上一[章頁页篇]|下一[章頁页篇]|返回|回首[頁页]|回目錄|回目录|目錄|目录|書籤|书签|加入書架|加入书架)([\s|｜·•<>《》«»←→]*(首頁|首页|上一[章頁页篇]|下一[章頁页篇]|返回|回首[頁页]|回目錄|回目录|目錄|目录|書籤|书签))*[\s|｜·•<>《》«»←→]*$/.test(t));
  // 開頭的「讀經：…」另外給（前端摺起來）
  let read = '';
  paras = paras.filter((t, i) => !(i < 3 && (/^(书名|書名)\s*[:：]/.test(t) || /^李常受文集.{4,12}[册冊]$/.test(t) || /^倪柝[声聲]文集(\s*[书書]名[:：].*)?$/.test(t) || /^《[^》]*》$/.test(t))));   // 「書名：…」、文集冊名、《書名》那幾行不要
  paras = paras.filter((t, i) => { if (i < 4 && !read && /^(读经|讀經)\s*[：:]/.test(t)) { read = t.replace(/^(读经|讀經)\s*[：:]\s*/, ''); return false; } return true; });
  // 晨興聖言體：一篇是一週，cn1 大標是每一天（週一…週六，或初信讀本每天的課名）→ 給段落位置，前端做成分天的頁籤
  paras = paras.filter(t => !/^.{0,30}?\s*(>>|<<|»|«)$/.test(t));
  // 出處「（《屬靈的實際》五、四五至四六頁）。」自己成一段 → 併回上一段
  paras = paras.reduce((o, t) => { if (o.length && /^[（(]\s*《[^》]{1,40}》[^（）()]{0,40}[）)][。.]?$/.test(t) && !o[o.length - 1].startsWith('§§')) o[o.length - 1] += t; else o.push(t); return o; }, []);   // mana 底下「下一篇標題 >>」
  const di = []; paras = paras.map((t, i) => t.startsWith('§§¶') ? (di.push(i), '§§' + t.slice(3)) : t);
  const days = di.length >= 3 && (/晨[兴興]/.test(title) || di.every(i => /^§§[周週][一二三四五六日]/.test(paras[i]))) ? di : null;
  return { title, paras, toc, pre: read || ol.length || days ? Object.assign({ read, ol }, days ? { days } : {}) : null };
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
    const { title, paras, toc, pre } = extract(html, r.url || url);
    if (!paras.length && !toc.length && !new URL(request.url).searchParams.get('links')) return json({ error: '這個網頁抓不到文字內容' }, 422);
    // links=1：另外列出頁面上所有連結（書報搜尋整理網站目錄時用）
    if (new URL(request.url).searchParams.get('links')) {
      const links = [];
      for (const m of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) { try { links.push({ t: strip(m[2]), u: new URL(m[1].replace(/&amp;/g, '&'), r.url || url).href }); } catch (e) {} }
      return json({ url: r.url || url, title, links });
    }
    return json({ url: r.url || url, title, paras, toc, pre });
  } catch (e) {
    return json({ error: '網頁讀取失敗：' + e.message }, 502);
  }
}
