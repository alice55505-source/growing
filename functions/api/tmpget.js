// 暫時：抓使用者提供的李常受書目 PDF 來看（看完就刪）
export async function onRequestGet() {
  for (const u of ['http://www.rucoc.com/Selbooks/listen/NEW/WitnessLeeBooksIndex1.pdf', 'https://www.rucoc.com/Selbooks/listen/NEW/WitnessLeeBooksIndex1.pdf']) {
    try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0' } }); if (r.ok) return new Response(r.body, { headers: { 'Content-Type': 'application/pdf' } }); } catch (e) {}
  }
  return new Response('fail', { status: 502 });
}
