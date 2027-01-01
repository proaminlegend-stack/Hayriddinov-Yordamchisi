const http = require('http'), fs = require('fs'), path = require('path');
const page = fs.readFileSync(path.join(__dirname, 'index.html'));
let count = 0;
setInterval(() => (count = 0), 60000);

http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/api') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(page);
  }
  const send = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (++count > 20) return send(429, {});
  try {
    let body = '';
    for await (const part of req) { body += part; if (body.length > 20000) return send(413, {}); }
    const contents = JSON.parse(body).messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content) }] }));
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ contents })
    });
    if (!r.ok) return send(r.status, {});
    const d = await r.json();
    send(200, { text: d.candidates[0].content.parts.map(p => p.text || '').join('') });
  } catch (e) { send(500, {}); }
}).listen(process.env.PORT || 3000);
