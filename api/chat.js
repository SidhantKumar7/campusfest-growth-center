// Vercel serverless function: keeps the Gemini key on the server.
// The browser runs the tool loop (tools read the app's own data); this only relays model calls.
// Env: GEMINI_API_KEY (required), GEMINI_MODEL (optional)
module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body || '{}'); } catch (e) { body = {}; } }
  if (body.ping) return res.status(key ? 200 : 503).json({ ok: !!key, model });
  if (!key) return res.status(503).json({ error: { message: 'GEMINI_API_KEY is not set on the server' } });
  const { contents, systemInstruction, tools } = body;
  if (!Array.isArray(contents) || contents.length > 80) return res.status(400).json({ error: { message: 'bad request' } });
  // Newer Gemini models think before answering; keep that short so replies arrive in time.
  const generationConfig = /gemini-3/.test(model) ? { thinkingConfig: { thinkingLevel: 'low' } } : { temperature: 0.2 };
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 50000);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents, systemInstruction, tools, generationConfig })
    });
    const text = await r.text();
    let j; try { j = JSON.parse(text); } catch (e) { j = { error: { message: 'Gemini returned: ' + text.slice(0, 200) } }; }
    res.status(r.status).json(j);
  } catch (e) {
    res.status(504).json({ error: { message: e.name === 'AbortError' ? 'The model took longer than 50 seconds. Please ask again.' : String(e.message || e) } });
  } finally { clearTimeout(timer); }
};
