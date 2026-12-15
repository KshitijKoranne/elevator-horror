import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { createHash } from 'node:crypto';

const file = 'audience-v1.json';
async function read() {
  const blob = await get(file, { access: 'private', useCache: false });
  if (!blob) return { data: { since: new Date().toISOString(), totals: {}, days: {} } };
  return { data: await new Response(blob.stream).json(), etag: blob.blob.etag };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (req.method === 'GET') {
      const auth = req.headers.authorization || '';
      if (!auth.startsWith('Bearer ') || createHash('sha256').update(auth.slice(7)).digest('hex') !== process.env.STATS_KEY_HASH)
        return res.status(401).end();
      return res.json((await read()).data);
    }
    if (req.method !== 'POST') return res.status(405).end();
    if (req.headers.origin !== 'https://' + req.headers.host || !req.headers['content-type']?.startsWith('application/json'))
      return res.status(403).end();
    const { event, first, shared } = req.body || {};
    if (!['visit', 'play'].includes(event)) return res.status(400).end();
    const fields = event === 'visit' ? ['views'] : ['runs'];
    if (first === true) fields.push(event === 'visit' ? 'visitors' : 'players');
    if (shared === true) fields.push(event === 'visit' ? 'sharedViews' : 'sharedRuns');
    // One aggregate document. Compare-and-swap prevents simultaneous arrivals losing updates.
    const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
    for (let attempt = 0; attempt < 6; attempt++) {
      const { data, etag } = await read();
      data.days[day] ||= {};
      for (const row of [data.totals, data.days[day]]) {
        for (const k of fields) row[k] = (row[k] || 0) + 1;
      }
      try {
        await put(file, JSON.stringify(data), { access: 'private', contentType: 'application/json',
          addRandomSuffix: false, ...(etag ? { allowOverwrite: true, ifMatch: etag } : {}) });
        return res.status(204).end();
      } catch (e) {
        if (etag && !(e instanceof BlobPreconditionFailedError)) throw e;
        await new Promise(resolve => setTimeout(resolve, 40 + Math.random() * 80 * (attempt + 1)));
      }
    }
  } catch (e) { console.error('Audience storage unavailable', e.name); }
  return res.status(503).end();
}
