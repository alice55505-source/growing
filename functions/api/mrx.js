// 晨興要點、問題的自訂版本：網站沒有時，任何有同步身分的人都可以打，全部人一起看到。
// GET  ?series=&w=          → {days:{d:{t, p:[], q:[], by, upd}}}
// POST {id, auth, series, w, d, t, p:[], q:[], nick} → {ok}（全部空白＝刪除）
// 職事文摘（上傳 PDF 在手機轉成文字）：GET ?dg=1&series=&w= → {items:[{id, title, paras, by}]}
//   POST {op:'dg', series, w, title, paras, nick} → {id}；{op:'dgdel', did}、{op:'dgedit', did, title, paras} → {ok}（只能刪、改自己上傳的）
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
let ready = false;
async function ensure(db) {
  if (ready) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS mrx (series TEXT NOT NULL, w INTEGER NOT NULL, d INTEGER NOT NULL, t TEXT, p TEXT, q TEXT, by TEXT, upd INTEGER, PRIMARY KEY (series, w, d))').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS mrdg (id INTEGER PRIMARY KEY AUTOINCREMENT, series TEXT NOT NULL, w INTEGER NOT NULL, title TEXT, paras TEXT, by TEXT, uid TEXT, upd INTEGER)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS mrdg_sw ON mrdg (series, w)').run();
  ready = true;
}
const lines = (a, n) => (Array.isArray(a) ? a : []).map(x => String(x || '').trim().slice(0, 500)).filter(Boolean).slice(0, n);
const parse = s => { try { return JSON.parse(s) || []; } catch (e) { return []; } };

export async function onRequestGet({ request, env }) {
  const db = env.PUSH_DB; if (!db) return json({ days: {} });
  const q = new URL(request.url).searchParams, series = String(q.get('series') || '').trim().slice(0, 100), w = parseInt(q.get('w')) || 0;
  if (!series || !w) return json({ days: {} });
  await ensure(db);
  if (q.get('dg')) {
    const r = await db.prepare('SELECT id, title, paras, by FROM mrdg WHERE series = ? AND w = ? ORDER BY id').bind(series, w).all();
    return json({ items: r.results.map(x => ({ id: x.id, title: x.title || '職事文摘', paras: parse(x.paras), by: x.by || '' })) });
  }
  const r = await db.prepare('SELECT d, t, p, q, by, upd FROM mrx WHERE series = ? AND w = ?').bind(series, w).all();
  const days = {};
  for (const x of r.results) days[x.d] = { t: x.t || '', p: parse(x.p), q: parse(x.q), by: x.by || '', upd: x.upd };
  return json({ days });
}

export async function onRequestPost({ request, env }) {
  const db = env.PUSH_DB; if (!db) return json({ error: '伺服器沒有資料庫' }, 503);
  const txt = await request.text(); if (txt.length > 800000) return json({ error: '資料太大' }, 413);
  let b; try { b = JSON.parse(txt); } catch (e) { return json({ error: 'bad json' }, 400); }
  await ensure(db);
  const uid = String(b.id || '').trim().toLowerCase();
  const me = uid && await db.prepare('SELECT auth FROM sync WHERE name = ?').bind(uid).first();
  if (!me) return json({ error: '請先在設定裡設定同步密碼' }, 401);
  if (typeof b.auth !== 'string' || await sha(b.auth) !== me.auth) return json({ error: '身分驗證失敗，請重新設定同步' }, 403);
  if (b.op === 'dgdel') {
    const r = await db.prepare('DELETE FROM mrdg WHERE id = ? AND uid = ?').bind(parseInt(b.did) || 0, uid).run();
    return r.meta && r.meta.changes ? json({ ok: 1 }) : json({ error: '只能刪除自己上傳的' }, 403);
  }
  if (b.op === 'dgedit') {   // 改文字：只有上傳的人能改
    const paras = (Array.isArray(b.paras) ? b.paras : []).map(x => String(x || '').trim().slice(0, 5000)).filter(Boolean).slice(0, 2000);
    if (!paras.length) return json({ error: '內容不能是空的' }, 400);
    const r = await db.prepare('UPDATE mrdg SET title = ?, paras = ?, upd = ? WHERE id = ? AND uid = ?')
      .bind(String(b.title || '').trim().slice(0, 200) || '職事文摘', JSON.stringify(paras), Date.now(), parseInt(b.did) || 0, uid).run();
    return r.meta && r.meta.changes ? json({ ok: 1 }) : json({ error: '只有上傳的人能修改' }, 403);
  }
  if (b.op === 'dg') {
    const series = String(b.series || '').trim().slice(0, 100), w = parseInt(b.w) || 0;
    const paras = (Array.isArray(b.paras) ? b.paras : []).map(x => String(x || '').trim().slice(0, 5000)).filter(Boolean).slice(0, 2000);
    if (!series || !(w >= 1 && w <= 60) || !paras.length) return json({ error: '沒有讀到文字' }, 400);
    const r = await db.prepare('INSERT INTO mrdg (series, w, title, paras, by, uid, upd) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(series, w, String(b.title || '').trim().slice(0, 200) || '職事文摘', JSON.stringify(paras), String(b.nick || '').trim().slice(0, 12), uid, Date.now()).run();
    return json({ id: r.meta && r.meta.last_row_id });
  }
  if (txt.length > 30000) return json({ error: '資料太大' }, 413);
  const series = String(b.series || '').trim().slice(0, 100), w = parseInt(b.w) || 0, d = parseInt(b.d);
  if (!series || !(w >= 1 && w <= 60) || !(d >= 0 && d <= 6)) return json({ error: '參數錯誤' }, 400);
  const t = String(b.t || '').trim().slice(0, 200), p = lines(b.p, 20), qs = lines(b.q, 20);
  if (!t && !p.length && !qs.length) { await db.prepare('DELETE FROM mrx WHERE series = ? AND w = ? AND d = ?').bind(series, w, d).run(); return json({ ok: 1 }); }
  await db.prepare('INSERT OR REPLACE INTO mrx (series, w, d, t, p, q, by, upd) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(series, w, d, t, JSON.stringify(p), JSON.stringify(qs), String(b.nick || '').trim().slice(0, 12), Date.now()).run();
  return json({ ok: 1 });
}
