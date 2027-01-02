const http = require('http'), fs = require('fs'), path = require('path');
const page = fs.readFileSync(path.join(__dirname, 'index.html'));
let count = 0;
setInterval(() => (count = 0), 60000);

const cities = { toshkent: [41.31, 69.28], samarqand: [39.65, 66.96], buxoro: [39.77, 64.42], andijon: [40.78, 72.34], namangan: [41.0, 71.67], fargona: [40.39, 71.78], qarshi: [38.86, 65.79], termiz: [37.22, 67.28], nukus: [42.46, 59.6], urganch: [41.55, 60.63], navoiy: [40.1, 65.38], jizzax: [40.12, 67.84], guliston: [40.49, 68.78] };

// Savol ob-havo haqida bo‘lsa, Open-Meteo’dan ma’lumot oladi
async function weather(text) {
  const q = String(text).toLowerCase().replace(/[‘’'`ʻʼ]/g, '');
  if (!/ob.?havo|harorat|yomgir|qor yog|issiqmi|sovuqmi/.test(q)) return '';
  const city = Object.keys(cities).find(c => q.includes(c)) || 'toshkent';
  try {
    const [lat, lon] = cities[city];
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=2&timezone=Asia/Tashkent`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return '';
    const w = await r.json();
    return ` Ob-havo (${city}; harorat °C, shamol km/soat; daily: bugun va ertaga): ${JSON.stringify({ current: w.current, daily: w.daily })}`;
  } catch (e) { return ''; }
}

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
    const extra = await weather(data.messages.at(-1).content);
    const ask = {
      contents,
      systemInstruction: { parts: [{ text: 'Sen Jarvis ismli yordamchisan. O‘zbek tilida 1–3 qisqa gap bilan, belgilarsiz javob ber. Bugun: ' + new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10) + extra }] }
    };
    // Google qidiruvi tarifda bo‘lmasa, qidiruvsiz qayta so‘raydi
    let r = await gemini('gemini-3.8-flash', { ...ask, tools: [{ google_search: {} }] });
    if (!r.ok) r = await gemini('gemini-3.5-flash-lite', ask);
    if (!r.ok) return send(r.status, {});
    const d = await r.json();
    send(200, { text: d.candidates[0].content.parts.map(p => p.text || '').join('') });
  } catch (e) { send(500, {}); }
}).listen(process.env.PORT || 3000);
