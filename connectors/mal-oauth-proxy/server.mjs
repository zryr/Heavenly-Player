import express from 'express';

/**
 * Optional standalone MyAnimeList OAuth & API v2 CORS proxy connector.
 *
 * Why this exists separately from Heavenly Player:
 * - Heavenly Player is a purely static frontend for GitHub Pages.
 * - MyAnimeList's token exchange and API v2 endpoints reject direct browser CORS preflights.
 * - Keep MAL_CLIENT_ID and MAL_CLIENT_SECRET strictly in server environment variables here —
 *   NEVER embed secrets in the static frontend bundle.
 */

const app = express();
app.use(express.json());

const PORT = Number(process.env.PORT || 8787);
const MAL_CLIENT_ID = process.env.MAL_CLIENT_ID || '';
const MAL_CLIENT_SECRET = process.env.MAL_CLIENT_SECRET || '';
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

function extractBearer(req) {
  const auth = req.headers.authorization || '';
  return auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, configured: Boolean(MAL_CLIENT_ID) });
});

app.post('/api/mal/token', async (req, res) => {
  const { code, code_verifier, redirect_uri } = req.body || {};
  if (!MAL_CLIENT_ID || !code || !code_verifier) {
    res.status(400).json({ error: 'Missing MAL_CLIENT_ID, code, or code_verifier' });
    return;
  }

  const params = new URLSearchParams({
    client_id: MAL_CLIENT_ID,
    grant_type: 'authorization_code',
    code: String(code),
    code_verifier: String(code_verifier),
  });
  if (MAL_CLIENT_SECRET) params.set('client_secret', MAL_CLIENT_SECRET);
  if (redirect_uri) params.set('redirect_uri', String(redirect_uri));

  const resp = await fetch('https://myanimelist.net/v1/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString(),
  });
  const data = await resp.json().catch(() => ({}));
  res.status(resp.status).json(data);
});

app.get('/api/mal/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.status(400).json({ error: 'Missing query parameter q' });
    return;
  }
  const token = extractBearer(req);
  const headers = token
    ? { Authorization: `Bearer ${token}` }
    : MAL_CLIENT_ID
      ? { 'X-MAL-CLIENT-ID': MAL_CLIENT_ID }
      : null;

  if (!headers) {
    res.status(401).json({ error: 'Provide Bearer token or configure MAL_CLIENT_ID' });
    return;
  }

  const url = `https://api.myanimelist.net/v2/anime?q=${encodeURIComponent(q)}&limit=8&fields=id,title,num_episodes,media_type,main_picture,my_list_status`;
  const resp = await fetch(url, { headers });
  const data = await resp.json().catch(() => ({}));
  res.status(resp.status).json(data);
});

app.get('/api/mal/anime/:id', async (req, res) => {
  const id = Number(req.params.id);
  const token = extractBearer(req);
  if (!Number.isInteger(id) || id <= 0 || !token) {
    res.status(400).json({ error: 'Valid anime ID and Bearer token required' });
    return;
  }
  const resp = await fetch(
    `https://api.myanimelist.net/v2/anime/${id}?fields=id,title,num_episodes,my_list_status`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const data = await resp.json().catch(() => ({}));
  res.status(resp.status).json(data);
});

app.put('/api/mal/anime/:id/my_list_status', async (req, res) => {
  const id = Number(req.params.id);
  const token = extractBearer(req);
  if (!Number.isInteger(id) || id <= 0 || !token) {
    res.status(400).json({ error: 'Valid anime ID and Bearer token required' });
    return;
  }

  const body = new URLSearchParams();
  if (req.body?.status) body.set('status', String(req.body.status));
  if (req.body?.is_rewatching != null) body.set('is_rewatching', String(Boolean(req.body.is_rewatching)));
  if (req.body?.num_watched_episodes != null) {
    body.set('num_watched_episodes', String(Math.max(0, Number(req.body.num_watched_episodes))));
  }

  const resp = await fetch(`https://api.myanimelist.net/v2/anime/${id}/my_list_status`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });
  const data = await resp.json().catch(() => ({}));
  res.status(resp.status).json(data);
});

app.listen(PORT, () => {
  console.log(`Heavenly Player MAL connector listening on port ${PORT}`);
});
