// 小組：只有拿到邀請碼的人能加入、只有成員看得到；沒有公開列表、不能搜尋。
// 身分沿用同步的 id＋auth（名字＋密碼推出來的），不另外登入。
// 房主決定小組公開哪些項目；摸著、申言稿、代禱還要成員自己同意才會分享。
// POST {op, id, auth, ...}
//   create {name, pub, nick}  → {gid, code}
//   peek   {code}             → {name, n}（不用身分）
//   join   {code, nick}       → {gid}
//   mine                      → {groups:[{gid, name, own, pub, opt}]}
//   view   {gid}              → {name, pub, own, code?, opt, members:[{mk, nick, me, own, stat, upd}]}
//   stat   {stat, nick}       → {ok}（寫進自己所有小組）
//   opt    {gid, opt}         → {ok}
//   leave  {gid}              → {ok}
//   房主：pub {gid, pub, name}、kick {gid, mk}、recode {gid}、dissolve {gid}
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
const AB = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rand = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => AB[x % AB.length]).join('');
const PUB_KEYS = ['chk', 'streak', 'co', 'mo', 'ph', 'pray', 'inv'];   // inv：組員也可以邀請（預設只有房主）
const PUB_DEF = { chk: 1, streak: 1, co: 1, mo: 0, ph: 0, pray: 0, inv: 0 };
const cleanPub = p => Object.fromEntries(PUB_KEYS.map(k => [k, p && p[k] ? 1 : 0]));
const cleanName = s => String(s || '').trim().slice(0, 20);
const cleanNick = s => String(s || '').trim().slice(0, 12) || '（沒有名字）';
const parse = (s, d) => { try { return JSON.parse(s) || d; } catch (e) { return d; } };
// 只留下小組公開、而且成員同意的項目
function filt(stat, pub, opt) {
  if (!stat || typeof stat !== 'object') return null;
  const o = { d: String(stat.d || '').slice(0, 10) };
  if (pub.chk && Array.isArray(stat.chk)) o.chk = stat.chk.slice(0, 10).map(String);
  if (pub.streak && stat.st && typeof stat.st === 'object') o.st = Object.fromEntries(Object.entries(stat.st).slice(0, 10).map(([k, v]) => [k, +v || 0]));
  if (pub.co && stat.co) o.co = String(stat.co).slice(0, 80);
  if (pub.co && stat.pg && typeof stat.pg === 'object') o.pg = Object.fromEntries(['bible', 'ls', 'book'].filter(k => stat.pg[k]).map(k => [k, String(stat.pg[k]).slice(0, 160)]));   // 閱讀進度
  if (pub.mo && opt.mo && Array.isArray(stat.mo)) o.mo = stat.mo.slice(0, 10).map(x => ({ c: String(x.c || '').slice(0, 10), t: String(x.t || '').slice(0, 400) }));
  if (pub.ph && opt.ph && stat.ph && typeof stat.ph === 'object') o.ph = Object.fromEntries(['w', 'topic', 'verses', 'truth', 'burden', 'exp'].map(k => [k, String(stat.ph[k] || '').slice(0, k === 'w' ? 10 : 3000)]));
  if (pub.pray && opt.pray && Array.isArray(stat.pray)) o.pray = stat.pray.slice(0, 20).map(x => String(x).slice(0, 200));
  return o;
}
let ready = false;
async function ensure(db) {
  if (ready) return;
  await db.prepare('CREATE TABLE IF NOT EXISTS grp (gid TEXT PRIMARY KEY, name TEXT NOT NULL, owner TEXT NOT NULL, pub TEXT NOT NULL, code TEXT NOT NULL UNIQUE, upd INTEGER)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS gmem (gid TEXT NOT NULL, uid TEXT NOT NULL, nick TEXT, opt TEXT, stat TEXT, upd INTEGER, PRIMARY KEY (gid, uid))').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS gmem_uid ON gmem (uid)').run();
  ready = true;
}

export async function onRequestPost({ request, env }) {
  const db = env.PUSH_DB;
  if (!db) return json({ error: '伺服器沒有資料庫' }, 503);
  const txt = await request.text();
  if (txt.length > 40000) return json({ error: '資料太大' }, 413);
  let b; try { b = JSON.parse(txt); } catch (e) { return json({ error: 'bad json' }, 400); }
  await ensure(db);
  const now = Date.now();

  if (b.op === 'peek') {
    const g = await db.prepare('SELECT gid, name FROM grp WHERE code = ?').bind(String(b.code || '').trim()).first();
    if (!g) return json({ error: '邀請碼不對，或小組已經解散' }, 404);
    const n = await db.prepare('SELECT COUNT(*) AS n FROM gmem WHERE gid = ?').bind(g.gid).first();
    return json({ name: g.name, n: n.n });
  }

  // 其他動作都要同步身分
  const uid = String(b.id || '').trim().toLowerCase();   // 同 sync.js：名稱一律小寫
  const me = uid && await db.prepare('SELECT auth FROM sync WHERE name = ?').bind(uid).first();
  if (!me) return json({ error: '請先在設定裡設定同步密碼' }, 401);
  if (typeof b.auth !== 'string' || await sha(b.auth) !== me.auth) return json({ error: '身分驗證失敗，請重新設定同步' }, 403);

  const grp = async gid => db.prepare('SELECT * FROM grp WHERE gid = ?').bind(String(gid || '')).first();
  const mem = async gid => db.prepare('SELECT * FROM gmem WHERE gid = ? AND uid = ?').bind(String(gid || ''), uid).first();
  const mkOf = (gid, u) => sha(gid + '|' + u).then(h => h.slice(0, 12));

  if (b.op === 'create') {
    const name = cleanName(b.name); if (!name) return json({ error: '請輸入小組名稱' }, 400);
    const n = await db.prepare('SELECT COUNT(*) AS n FROM grp WHERE owner = ?').bind(uid).first();
    if (n.n >= 20) return json({ error: '一個人最多建 20 個小組' }, 400);
    const gid = rand(12), code = rand(8);
    await db.prepare('INSERT INTO grp (gid, name, owner, pub, code, upd) VALUES (?, ?, ?, ?, ?, ?)').bind(gid, name, uid, JSON.stringify(b.pub ? cleanPub(b.pub) : PUB_DEF), code, now).run();
    await db.prepare('INSERT INTO gmem (gid, uid, nick, opt, stat, upd) VALUES (?, ?, ?, ?, NULL, ?)').bind(gid, uid, cleanNick(b.nick), '{}', now).run();
    return json({ gid, code });
  }
  if (b.op === 'join') {
    const g = await db.prepare('SELECT gid, name FROM grp WHERE code = ?').bind(String(b.code || '').trim()).first();
    if (!g) return json({ error: '邀請碼不對，或小組已經解散' }, 404);
    if (await mem(g.gid)) return json({ gid: g.gid, name: g.name, already: 1 });
    const n = await db.prepare('SELECT COUNT(*) AS n FROM gmem WHERE gid = ?').bind(g.gid).first();
    if (n.n >= 100) return json({ error: '這個小組人數已滿（100 人）' }, 400);
    await db.prepare('INSERT INTO gmem (gid, uid, nick, opt, stat, upd) VALUES (?, ?, ?, ?, NULL, ?)').bind(g.gid, uid, cleanNick(b.nick), '{}', now).run();
    return json({ gid: g.gid, name: g.name });
  }
  if (b.op === 'mine') {
    const r = await db.prepare('SELECT g.gid, g.name, g.owner, g.pub, m.opt FROM gmem m JOIN grp g ON g.gid = m.gid WHERE m.uid = ? ORDER BY g.upd').bind(uid).all();
    return json({ groups: r.results.map(x => ({ gid: x.gid, name: x.name, own: x.owner === uid ? 1 : 0, pub: parse(x.pub, PUB_DEF), opt: parse(x.opt, {}) })) });
  }
  if (b.op === 'stat') {
    const raw = b.stat && typeof b.stat === 'object' ? b.stat : null;
    const r = await db.prepare('SELECT m.gid, m.opt, g.pub FROM gmem m JOIN grp g ON g.gid = m.gid WHERE m.uid = ?').bind(uid).all();
    for (const x of r.results) {
      const s = filt(raw, parse(x.pub, PUB_DEF), parse(x.opt, {}));
      await db.prepare('UPDATE gmem SET stat = ?, nick = ?, upd = ? WHERE gid = ? AND uid = ?').bind(s ? JSON.stringify(s) : null, cleanNick(b.nick), now, x.gid, uid).run();
    }
    return json({ ok: 1 });
  }

  // 以下都是某個小組
  const g = await grp(b.gid), m = g && await mem(g.gid);
  if (!g || !m) return json({ error: '找不到這個小組，或你已經不在裡面' }, 404);
  const own = g.owner === uid, pub = parse(g.pub, PUB_DEF);

  if (b.op === 'view') {
    const r = await db.prepare('SELECT uid, nick, stat, upd FROM gmem WHERE gid = ? ORDER BY upd DESC').bind(g.gid).all();
    const members = [];
    for (const x of r.results) members.push({ mk: await mkOf(g.gid, x.uid), nick: x.nick, me: x.uid === uid ? 1 : 0, own: x.uid === g.owner ? 1 : 0, stat: filt(parse(x.stat, null), pub, { mo: 1, ph: 1, pray: 1 }), upd: x.upd });
    return json({ name: g.name, pub, own: own ? 1 : 0, code: own || pub.inv ? g.code : undefined, opt: parse(m.opt, {}), members });
  }
  if (b.op === 'opt') {
    const o = { mo: b.opt && b.opt.mo ? 1 : 0, ph: b.opt && b.opt.ph ? 1 : 0, pray: b.opt && b.opt.pray ? 1 : 0 };
    const s = filt(parse(m.stat, null), pub, o);   // 關掉就馬上清掉已經分享的
    await db.prepare('UPDATE gmem SET opt = ?, stat = ? WHERE gid = ? AND uid = ?').bind(JSON.stringify(o), s ? JSON.stringify(s) : null, g.gid, uid).run();
    return json({ ok: 1 });
  }
  if (b.op === 'leave') {
    if (own) return json({ error: '你是房主，請改用「解散小組」' }, 400);
    await db.prepare('DELETE FROM gmem WHERE gid = ? AND uid = ?').bind(g.gid, uid).run();
    return json({ ok: 1 });
  }
  if (!own) return json({ error: '只有房主可以做這件事' }, 403);
  if (b.op === 'pub') {
    const p = cleanPub(b.pub), name = cleanName(b.name) || g.name;
    await db.prepare('UPDATE grp SET pub = ?, name = ? WHERE gid = ?').bind(JSON.stringify(p), name, g.gid).run();
    // 關掉的項目，已經存的也一起清掉
    const r = await db.prepare('SELECT uid, opt, stat FROM gmem WHERE gid = ?').bind(g.gid).all();
    for (const x of r.results) { const s = filt(parse(x.stat, null), p, parse(x.opt, {})); await db.prepare('UPDATE gmem SET stat = ? WHERE gid = ? AND uid = ?').bind(s ? JSON.stringify(s) : null, g.gid, x.uid).run(); }
    return json({ ok: 1 });
  }
  if (b.op === 'kick') {
    const r = await db.prepare('SELECT uid FROM gmem WHERE gid = ?').bind(g.gid).all();
    for (const x of r.results) if (x.uid !== uid && await mkOf(g.gid, x.uid) === b.mk) { await db.prepare('DELETE FROM gmem WHERE gid = ? AND uid = ?').bind(g.gid, x.uid).run(); return json({ ok: 1 }); }
    return json({ error: '找不到這位成員' }, 404);
  }
  if (b.op === 'recode') { const code = rand(8); await db.prepare('UPDATE grp SET code = ? WHERE gid = ?').bind(code, g.gid).run(); return json({ code }); }
  if (b.op === 'dissolve') {
    await db.prepare('DELETE FROM gmem WHERE gid = ?').bind(g.gid).run();
    await db.prepare('DELETE FROM grp WHERE gid = ?').bind(g.gid).run();
    return json({ ok: 1 });
  }
  return json({ error: 'bad op' }, 400);
}
