// GET /api/pdf?u=PDF網址 → 轉送 rucoc.com 的李常受文集 PDF（對方沒有 CORS、https 不穩，只走這裡）
const OK = /^https?:\/\/(www\.)?rucoc\.com\/Selbooks\/[\w\/.-]+\.pdf$/i;
export async function onRequestGet({ request }) {
  const u = new URL(request.url).searchParams.get('u') || '';
  // 職事文摘：notion 的 signed 網址會轉到檔案主機，跟著轉就好
  if (/^https:\/\/mygoodland\.notion\.site\/signed\/attachment%3A[^?]+\.pdf\?/i.test(u)) {
    try {
      const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' }, redirect: 'follow' });
      if (r.ok) return new Response(r.body, { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'public, max-age=86400' } });
    } catch (e) {}
    return new Response(JSON.stringify({ error: 'PDF 讀取失敗' }), { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  }
  if (!OK.test(u)) return new Response(JSON.stringify({ error: '不支援這個網址' }), { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  const path = u.replace(/^https?:\/\/(www\.)?rucoc\.com/i, '');
  for (const base of ['http://www.rucoc.com', 'https://www.rucoc.com']) {
    try {
      const r = await fetch(base + path, { headers: { 'User-Agent': 'Mozilla/5.0' }, cf: { cacheTtl: 30 * 86400, cacheEverything: true } });
      if (r.ok) return new Response(r.body, { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'public, max-age=2592000' } });
    } catch (e) {}
  }
  return new Response(JSON.stringify({ error: 'PDF 讀取失敗' }), { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
