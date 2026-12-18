// 屬靈打卡・提醒推播（Cloudflare Worker，每分鐘跑一次）
// 從 D1（PUSH_DB）讀每個人設的提醒時間，到點且今天還沒打卡，就發 Web Push。
// 需要：D1 綁定 DB、secret VAPID_JWK（VAPID 私鑰 JWK）、變數 SUBJECT（https 網址）

const NAMES = { morning: '晨興', bible: '讀經', lifestudy: '生命讀經', books: '書報', pray: '代禱' };
const WINDOW_MIN = 15;   // 排程延遲時，到點後 15 分鐘內還會補發

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(run(env));
    // 每小時順便讀一次生命讀經問答，讓網站把這週的題目存進歷史（就算沒人打開 App）
    if (new Date(event.scheduledTime || Date.now()).getUTCMinutes() === 7) ctx.waitUntil(fetch((env.SUBJECT || 'https://growing-40n.pages.dev') + '/api/gs?qa=1').catch(() => {}));
  },
  async fetch() { return new Response('ok'); },
};

async function run(env) {
  const { results } = await env.DB.prepare('SELECT id, sub, tz, rem, done, sent FROM subs').all();
  const now = new Date(), next = new Date(Math.floor(now.getTime() / 60000) * 60000 + 60000);   // 下一個整分
  const later = [];
  for (const r of results) {
    let rem, done, sent, sub;
    try { rem = JSON.parse(r.rem); done = JSON.parse(r.done || '{}'); sent = JSON.parse(r.sent || '{}'); sub = JSON.parse(r.sub); } catch (e) { continue; }
    const cur = localNow(now, r.tz), nx = localNow(next, r.tz);
    const pick = (at, ok) => Object.entries(rem).filter(([k, t]) => {
      const m = toMin(t); if (m == null || !NAMES[k] || sent[k] === at.date) return false;
      if ((done.d === at.date ? done.k || [] : []).includes(k)) return false;
      return ok(at.min - m);
    }).map(([k]) => k);
    const due = pick(cur, d => d >= 0 && d < WINDOW_MIN);   // 已到點（補發）
    const soon = pick(nx, d => d === 0);                      // 下一分鐘到點：等到整點那一秒再送
    if (!due.length && !soon.length) continue;
    due.forEach(k => { sent[k] = cur.date; }); soon.forEach(k => { sent[k] = nx.date; });
    await env.DB.prepare('UPDATE subs SET sent = ? WHERE id = ?').bind(JSON.stringify(sent), r.id).run();
    if (due.length) await notify(env, r.id, sub, due, cur.wd);
    if (soon.length) later.push([r.id, sub, soon, nx.wd]);
  }
  if (!later.length) return;
  await new Promise(res => setTimeout(res, Math.max(0, next.getTime() - Date.now())));
  await Promise.all(later.map(([id, sub, ks, wd]) => notify(env, id, sub, ks, wd)));
}

async function notify(env, id, sub, due, wd) {
  const title = due.map(k => NAMES[k]).join('、') + ' 時間到了';
  const body = (wd || '') + (due.length > 1 ? '今天還沒打卡，點這裡打開' : `今天的${NAMES[due[0]]}還沒打卡，點這裡打開`);
  const res = await sendPush(env, sub, JSON.stringify({ title, body, tag: 'rem-' + due.join('-'), url: './' }));
  if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM subs WHERE id = ?').bind(id).run();   // 訂閱已失效
}

function localNow(d, tz) {
  let p;
  try { p = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d); }
  catch (e) { return localNow(d, 'Asia/Taipei'); }
  const g = t => p.find(x => x.type === t).value;
  const date = `${g('year')}-${g('month')}-${g('day')}`, w = new Date(date + 'T00:00:00Z').getUTCDay();
  return { date, min: +g('hour') * 60 + +g('minute'), wd: `${+g('month')}/${+g('day')}（週${'日一二三四五六'[w]}）` };
}
const toMin = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };

/* ---------- Web Push（RFC 8291 aes128gcm + VAPID） ---------- */
const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}

export async function encryptPayload(sub, text) {
  const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(auth, ecdh, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  const head = new Uint8Array(21); head.set(salt); new DataView(head.buffer).setUint32(16, 4096); head[20] = 65;
  return cat(head, asPub, ct);
}

async function vapidAuth(env, endpoint) {
  const jwk = JSON.parse(env.VAPID_JWK);
  const key = await crypto.subtle.importKey('jwk', { ...jwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.SUBJECT || 'https://growing-40n.pages.dev' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + claims));
  const pub = b64u(cat(new Uint8Array([4]), unb64u(jwk.x), unb64u(jwk.y)));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${pub}`;
}

export async function sendPush(env, sub, text) {
  const body = await encryptPayload(sub, text);
  return fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidAuth(env, sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '3600', Urgency: 'high' },
    body,
  });
}
