const http = require('http'), fs = require('fs'), path = require('path');
const page = fs.readFileSync(path.join(__dirname, 'index.html'));
let count = 0;
setInterval(() => (count = 0), 60000);

const gemini = (model, body) => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
  body: JSON.stringify(body)
});

http.createServer(async (req, res) => {
  if (req.method !== 'POST' || (req.url !== '/api' && req.url !== '/tts')) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(page);
  }
  const send = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (++count > 40) return send(429, {});
  try {
    let body = '';
    for await (const part of req) { body += part; if (body.length > 20000) return send(413, {}); }
    const data = JSON.parse(body);
    if (req.url === '/tts') {
      const t = await gemini('gemini-3.8-flash-lite-tts', {
        contents: [{ parts: [{ text: String(data.text).slice(0, 600) }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } } } }
      });
      if (!t.ok) return send(t.status, {});
      const audio = (await t.json()).candidates[0].content.parts[0].inlineData;
      res.writeHead(200, { 'Content-Type': 'audio/wav' });
      return res.end(Buffer.from(audio.data, 'base64'));
    }
    const contents = data.messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content) }] }));
    const ask = {
      contents,
      systemInstruction: { parts: [{ text: 'Sen Jarvis ismli yordamchisan. O‘zbek tilida 1–3 qisqa gap bilan, belgilarsiz javob ber. Bugun: ' + new Date().toISOString().slice(0, 10) }] }
    };
    // Google qidiruvi tarifda bo‘lmasa, qidiruvsiz qayta so‘raydi
    let r = await gemini('gemini-3.8-flash', { ...ask, tools: [{ google_search: {} }] });
    if (!r.ok) r = await gemini('gemini-3.5-flash-lite', ask);
    if (!r.ok) return send(r.status, {});
    const d = await r.json();
    send(200, { text: d.candidates[0].content.parts.map(p => p.text || '').join('') });
  } catch (e) { send(500, {}); }
}).listen(process.env.PORT || 3000);
