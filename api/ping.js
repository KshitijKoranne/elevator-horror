// Anonymous counts only: players (first visit per device), plays (runs started), online (seen in the last 70 s).
// Needs a free Upstash Redis store connected to the project (it sets KV_REST_API_URL / KV_REST_API_TOKEN).
export default async function handler(req, res) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  res.setHeader('Cache-Control', 'no-store');
  if (!url || !token) return res.status(200).json({ ready: false });
  const q = req.query, now = Date.now(), sid = String(q.sid || '').replace(/\W/g, '').slice(0, 24);
  const cmds = [['ZREMRANGEBYSCORE', 'lfd:on', '-inf', now - 70000]];
  if (sid) cmds.push(['ZADD', 'lfd:on', now, sid]);
  if (q.e === 'new') cmds.push(['INCR', 'lfd:players']);
  if (q.e === 'play') cmds.push(['INCR', 'lfd:plays']);
  cmds.push(['ZCARD', 'lfd:on'], ['GET', 'lfd:players'], ['GET', 'lfd:plays']);
  const r = await fetch(url + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(cmds) });
  const out = (await r.json()).map(x => x.result).slice(-3);
  res.status(200).json({ ready: true, online: +out[0] || 0, players: +out[1] || 0, plays: +out[2] || 0 });
}
