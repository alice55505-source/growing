// 提醒推播訂閱：POST {sub, tz, rem, done} 新增/更新；POST {sub, off:1} 刪除
// 資料存在 D1（PUSH_DB），由 worker/push-worker.js 每分鐘檢查並發送
const KEYS = ['morning', 'bible', 'lifestudy', 'books', 'pray'];
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });

export async function onRequestPost({ request, env }) {
  if (!env.PUSH_DB) return json({ error: 'no db' }, 503);
  const txt = await request.text();
  if (txt.length > 8000) return json({ error: 'too large' }, 413);
  let b; try { b = JSON.parse(txt); } catch (e) { return json({ error: 'bad json' }, 400); }
  const s = b && b.sub;
  if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || s.endpoint.length > 1000
    || !s.keys || typeof s.keys.p256dh !== 'string' || typeof s.keys.auth !== 'string') return json({ error: 'bad sub' }, 400);
  const id = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.endpoint)))].map(x => x.toString(16).padStart(2, '0')).join('');
  const db = env.PUSH_DB;
  const rem = {};
  if (b.rem && typeof b.rem === 'object') for (const k of KEYS) if (/^\d{1,2}:\d{2}$/.test(b.rem[k] || '')) rem[k] = b.rem[k];
  if (b.off || !Object.keys(rem).length) { await db.prepare('DELETE FROM subs WHERE id = ?').bind(id).run(); return json({ ok: 1, off: 1 }); }
  const tz = typeof b.tz === 'string' && b.tz.length < 64 ? b.tz : 'Asia/Taipei';
  const d = b.done && typeof b.done.d === 'string' ? { d: b.done.d.slice(0, 10), k: (Array.isArray(b.done.k) ? b.done.k : []).filter(k => KEYS.includes(k)) } : {};
  const sub = JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } });
  const old = await db.prepare('SELECT rem, sent FROM subs WHERE id = ?').bind(id).first();
  const remS = JSON.stringify(rem);
  let sent = old ? JSON.parse(old.sent || '{}') : {};
  if (old && old.rem !== remS) { const o = JSON.parse(old.rem || '{}'); for (const k in sent) if (o[k] !== rem[k]) delete sent[k]; }   // 改了時間，今天可再提醒
  await db.prepare('INSERT INTO subs (id, sub, tz, rem, done, sent, upd) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT(id) DO UPDATE SET sub = ?2, tz = ?3, rem = ?4, done = ?5, sent = ?6, upd = ?7')
    .bind(id, sub, tz, remS, JSON.stringify(d), JSON.stringify(sent), Date.now()).run();
  return json({ ok: 1 });
}
