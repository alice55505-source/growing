// 短網址：POST {url} → {s: '/s/代碼'}；只收這幾個閱讀網站，避免被拿去亂轉址
const HOSTS = ['sites.google.com', 'line.twgbr.org', 'blog.udn.com', 'recoveryversion.com.tw'];
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
export async function onRequestPost({ request, env }) {
  if (!env.PUSH_DB) return json({ error: 'no db' }, 503);
  let u; try { u = new URL((await request.json()).url); } catch (e) { return json({ error: 'bad url' }, 400); }
  if (u.protocol !== 'https:' || !HOSTS.includes(u.hostname) || u.href.length > 2000) return json({ error: 'not allowed' }, 400);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(u.href)));
  const A = '23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = ''; for (let i = 0; i < 6; i++) code += A[h[i] % A.length];
  await env.PUSH_DB.prepare('INSERT INTO links (code, url, upd) VALUES (?1, ?2, ?3) ON CONFLICT(code) DO UPDATE SET url = ?2, upd = ?3').bind(code, u.href, Date.now()).run();
  return json({ s: '/s/' + code });
}
