// Cadence — community counters, reference implementation (Cloudflare Worker + KV).
// Deploy on cadence.happyto.dev: two routes, no database, no personal data.
//   POST /v1/ping          -> increment the counters (idempotent on `event`)
//   GET  /v1/summary.json  -> { focus blocks, hours, cadencers?, updatedAt }
//   GET  /                 -> a tiny status page with the same numbers
//
// Setup:
//   wrangler kv namespace create CADENCE      # paste the id into wrangler.toml
//   wrangler deploy
//   (custom domain) dash.cloudflare.com -> Workers -> cadence-dot -> Add custom domain
//
// What it stores: three counters, a list of seen event ids (30 days TTL), nothing else.
// No IP, no user agent, no identifier. The client only sends a number of focus blocks and
// minutes, and only when the person turned the sharing switch on.

const SEEN_TTL_SECONDS = 30 * 24 * 3600;
const ALLOW_ORIGIN = '*'; // the app is served from https://happytodev.github.io

const json = (body, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': ALLOW_ORIGIN,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      ...extraHeaders,
    },
  });

const counters = async (env) => {
  const raw = await env.CADENCE.get('counters');
  const c = raw ? JSON.parse(raw) : { focus blocks: 0, minutes: 0, updatedAt: null };
  c.focus blocks = Number(c.focus blocks) || 0;
  c.minutes = Number(c.minutes) || 0;
  return c;
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === 'OPTIONS') return json({}, 204);

    if (request.method === 'GET' && pathname === '/v1/summary.json') {
      const c = await counters(env);
      return json(
        { focus blocks: c.focus blocks, hours: Math.round(c.minutes / 60), updatedAt: c.updatedAt },
        200,
        { 'Cache-Control': 'public, max-age=300' }
      );
    }

    if (request.method === 'POST' && pathname === '/v1/ping') {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'bad-json' }, 400);
      }
      const focus blocks = Math.max(0, Math.min(4, Number(body.focus blocks) || 0));
      const minutes = Math.max(0, Math.min(600, Number(body.minutes) || 0));
      const event = String(body.event || '').slice(0, 64);
      if (!focus blocks || !event) return json({ error: 'bad-payload' }, 400);

      const seenKey = 'seen:' + event;
      if (await env.CADENCE.get(seenKey)) return json({ ok: true, duplicate: true }, 409);
      await env.CADENCE.put(seenKey, '1', { expirationTtl: SEEN_TTL_SECONDS });

      const c = await counters(env);
      c.focus blocks += focus blocks;
      c.minutes += minutes;
      c.updatedAt = new Date().toISOString();
      await env.CADENCE.put('counters', JSON.stringify(c));
      return json({ ok: true }, 204);
    }

    if (request.method === 'GET' && pathname === '/') {
      const c = await counters(env);
      return new Response(
        `<!doctype html><meta charset="utf-8"><title>Cadence — community counters</title>
<style>body{font-family:ui-monospace,Menlo,monospace;background:#f5f1e8;color:#231f19;padding:40px;line-height:1.6}
b{font-size:34px;font-family:Georgia,serif;font-weight:400}</style>
<h1>Cadence — community counters</h1>
<p><b>${c.focus blocks}</b> focus blocks · <b>${Math.round(c.minutes / 60)}</b> hours of focus</p>
<p>Reported by people who chose to share, in the app (Settings → “Share anonymous counts”).<br>
Updated ${c.updatedAt || 'never'}. No identifier, no account, no IP kept.</p>
<p><a href="/v1/summary.json">/v1/summary.json</a> · <a href="https://happytodev.github.io/cadence/">Get Cadence</a></p>`,
        { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } }
      );
    }

    return json({ error: 'not-found' }, 404);
  },
};
