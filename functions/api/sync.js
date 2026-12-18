// 同步：同步名稱＋密碼（不用登入）。資料在手機上先用密碼加密，伺服器只存亂碼。
// POST {op:'salt', name}                → {salt} / {none:1}
// POST {op:'create', name, salt, auth}  → {ok, ver:0}；名稱已被用 → 409
// POST {op:'get', name, auth}           → {data, ver}
// POST {op:'put', name, auth, data, ver}→ {ver}；ver 不是最新 → 409 {data, ver}
// POST {op:'del', name, auth}           → {ok}
// auth＝密碼推出來的驗證碼；伺服器只存它的 SHA-256。連續錯 10 次鎖 15 分鐘。
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
const MAX = 1900000;

export async function onRequestPost({ request, env }) {
  const db = env.PUSH_DB;
  if (!db) return json({ error: '伺服器沒有資料庫' }, 503);
  const txt = await request.text();
  if (txt.length > MAX + 2000) return json({ error: '資料太大' }, 413);
  let b; try { b = JSON.parse(txt); } catch (e) { return json({ error: 'bad json' }, 400); }
  const name = String(b.name || '').trim().toLowerCase();
  if (name.length < 3 || name.length > 30 || /\s/.test(name)) return json({ error: '同步名稱要 3～30 個字，不能有空白' }, 400);
  const row = await db.prepare('SELECT * FROM sync WHERE name = ?').bind(name).first();
  const now = Date.now();

  if (b.op === 'salt') return json(row ? { salt: row.salt } : { none: 1 });

  if (b.op === 'create') {
    if (row) return json({ error: '這個同步名稱已經有人用了' }, 409);
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(b.salt || '') || !/^[A-Za-z0-9_-]{32,128}$/.test(b.auth || '')) return json({ error: 'bad' }, 400);
    await db.prepare('INSERT INTO sync (name, salt, auth, data, ver, upd) VALUES (?, ?, ?, NULL, 0, ?)').bind(name, b.salt, await sha(b.auth), now).run();
    return json({ ok: 1, ver: 0 });
  }

  if (!row) return json({ error: '找不到這個同步名稱' }, 404);
  if (row.lock > now) return json({ error: `密碼錯太多次，請 ${Math.ceil((row.lock - now) / 60000)} 分鐘後再試` }, 429);
  if (typeof b.auth !== 'string' || await sha(b.auth) !== row.auth) {
    const f = row.fails + 1;
    await db.prepare('UPDATE sync SET fails = ?, lock = ? WHERE name = ?').bind(f >= 10 ? 0 : f, f >= 10 ? now + 15 * 60000 : 0, name).run();
    return json({ error: '密碼不對' }, 403);
  }
  if (row.fails) await db.prepare('UPDATE sync SET fails = 0 WHERE name = ?').bind(name).run();

  if (b.op === 'get') return json({ data: row.data, ver: row.ver });
  if (b.op === 'put') {
    if (typeof b.data !== 'string' || b.data.length > MAX) return json({ error: '資料太大' }, 413);
    if (b.ver !== row.ver) return json({ conflict: 1, data: row.data, ver: row.ver }, 409);
    const r = await db.prepare('UPDATE sync SET data = ?, ver = ver + 1, upd = ? WHERE name = ? AND ver = ?').bind(b.data, now, name, row.ver).run();
    if (!r.meta || !r.meta.changes) { const x = await db.prepare('SELECT data, ver FROM sync WHERE name = ?').bind(name).first(); return json({ conflict: 1, data: x.data, ver: x.ver }, 409); }
    return json({ ver: row.ver + 1 });
  }
  if (b.op === 'del') { await db.prepare('DELETE FROM sync WHERE name = ?').bind(name).run(); return json({ ok: 1 }); }
  return json({ error: 'bad op' }, 400);
}
