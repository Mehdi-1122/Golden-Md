// Claude API ka chhota helper — naye AI plugins isi ko use karte hain
export async function askAI (prompt, { system = 'You are a helpful WhatsApp assistant. Reply briefly in the user\'s language.', max = 600 } = {}) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('.env mein ANTHROPIC_API_KEY daalein.')
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: process.env.AI_MODEL || 'claude-haiku-5-5', max_tokens: max, system,
      messages: [{ role: 'user', content: prompt }] })
  })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error?.message || 'AI ' + r.status)
  return j.content?.map(c => c.text).join('') || '...'
}

// Claude (key ho to), warna free AI — spell/summarize jaise chhote kaam ke liye
export async function askAny (prompt, { system, max = 600 } = {}) {
  if (process.env.ANTHROPIC_API_KEY) {
    try { return await askAI(prompt, { system, max }) } catch (e) { console.error('askAny claude:', e.message) }
  }
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch('https://text.pollinations.ai/openai', {
        method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'openai', private: true, messages: [...(system ? [{ role: 'system', content: system }] : []), { role: 'user', content: prompt }] })
      })
      const a = r.ok && (await r.json()).choices?.[0]?.message?.content?.trim()
      if (a) return a
    } catch {}
  }
  throw new Error('AI abhi jawab nahi de raha, thori der baad koshish karein.')
}

// ---------- Photo samajhna (vision) ----------
// GROQ_API_KEY (free: console.groq.com) ya ANTHROPIC_API_KEY — jo ho
export async function visionAny (buf, mime, prompt, { max = 300 } = {}) {
  const b64 = buf.toString('base64')
  if (process.env.GROQ_API_KEY) {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(45000),
      headers: { authorization: 'Bearer ' + process.env.GROQ_API_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ model: process.env.GROQ_VISION_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct', max_tokens: max, temperature: 0,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } }] }] })
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error('Groq: ' + (j.error?.message || r.status))
    return j.choices?.[0]?.message?.content?.trim() || ''
  }
  if (process.env.ANTHROPIC_API_KEY) {
    return askAI([{ type: 'image', source: { type: 'base64', media_type: mime, data: b64 } }, { type: 'text', text: prompt }], { max, system: 'Answer exactly as asked.' })
  }
  throw new Error('Photo check ke liye .env mein GROQ_API_KEY daalein (free: console.groq.com → API Keys).')
}

// ---------- Voice → text (Groq Whisper, free key) ----------
export async function transcribe (buf, filename = 'voice.ogg') {
  if (!process.env.GROQ_API_KEY) throw new Error('Voice se text ke liye .env mein GROQ_API_KEY daalein (free: console.groq.com → API Keys).')
  const f = new FormData()
  f.append('file', new Blob([buf]), filename)
  f.append('model', process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo')
  f.append('response_format', 'json')
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST', body: f, signal: AbortSignal.timeout(90000), headers: { authorization: 'Bearer ' + process.env.GROQ_API_KEY }
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error('Groq: ' + (j.error?.message || r.status))
  return (j.text || '').trim()
}
