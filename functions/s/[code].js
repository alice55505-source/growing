// 短網址轉址
export async function onRequestGet({ params, env }) {
  const r = env.PUSH_DB && /^[0-9a-zA-Z]{4,10}$/.test(params.code) && await env.PUSH_DB.prepare('SELECT url FROM links WHERE code = ?').bind(params.code).first();
  if (!r) return new Response('連結不存在', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return Response.redirect(r.url, 302);
}
