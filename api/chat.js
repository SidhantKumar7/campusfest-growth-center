// Vercel serverless function: keeps the Gemini key on the server.
// The browser runs the tool loop (tools read the app's own data); this only relays model calls.
// Env: GEMINI_API_KEY (required), GEMINI_MODEL (optional, default gemini-flash-latest)
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-flash-latest';
  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  if (body.ping) return res.status(key ? 200 : 503).json({ ok: !!key, model });
  if (!key) return res.status(503).json({ error: 'GEMINI_API_KEY is not set on the server' });
  const { contents, systemInstruction, tools, generationConfig } = body;
  if (!Array.isArray(contents) || contents.length > 60) return res.status(400).json({ error: 'bad request' });
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents, systemInstruction, tools, generationConfig })
    });
    const j = await r.json();
    res.status(r.status).json(j);
  } catch (e) { res.status(502).json({ error: String(e.message || e) }); }
};
