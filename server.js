// Mini-bot server — user number daale, pairing code le, WhatsApp link kare, bot chalu.
import 'dotenv/config'
import fs from 'fs'
import path from 'path'
import http from 'http'
import crypto from 'crypto'
import { fileURLToPath } from 'url'
import QRCode from 'qrcode'
import { initDb, restoreAll, backupSession, removeSession } from './lib/db.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = process.env.PORT || 3000
const SESS = path.join(__dirname, 'sessions')
const VAULT = path.join(SESS, '.vault')   // creds ki chhoti-id storage (sessions wali disk par, redeploy par na mite)
fs.mkdirSync(VAULT, { recursive: true })

// Heroku: MONGODB_URI ho to pehle sab sessions + settings wapas laao (store.js load hone se PEHLE)
try {
  if (await initDb()) await restoreAll(SESS, process.env.DATA_FILE || path.join(__dirname, 'data.json'))
} catch (e) {
  console.error('❌ MongoDB se connect nahi hua:', e.message)
  process.exit(1)   // bina backup ke chalte to restart par sab sessions kho jatin
}
const { startSession, stopSession, sessions } = await import('./lib/session.js')
const { num } = await import('./lib/helpers.js')

const SID_FILE = '.sid'           // is number ki short id
const SENT_FILE = '.sid-sent'     // SESSION_ID WhatsApp par ja chuki
const MOVED_FILE = '.moved'       // user ne apni deploy par chala li, yahan resume nahi karna

const pairTokens = new Map()      // number -> { token, exp } (sirf code lene wale browser ke paas)
const qrLatest = new Map()        // number -> taaza QR string (QR har ~20s badalta hai)
const pending = new Set()         // jin numbers ki pairing chal rahi hai
const MAX_PENDING = 20
const PAIR_WINDOW = 180000        // pairing code ki taqreeban umar

// Har IP se 10 minute mein zyada se zyada 5 pairing requests
const hits = new Map()
function rateLimited (req) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim()
  const now = Date.now()
  if (hits.size > 5000) hits.clear()
  const list = (hits.get(ip) || []).filter(t => now - t < 600000)
  list.push(now); hits.set(ip, list)
  return list.length > 5
}

const readSid = (dir) => {
  try {
    const s = fs.readFileSync(path.join(dir, SID_FILE), 'utf8').trim()
    return /^[a-f0-9]{32}$/.test(s) ? s : null
  } catch { return null }
}

// number ka short-id dhoondo ya naya banao (creds vault mein copy kar ke)
function makeShort (dir) {
  const credsFile = path.join(dir, 'creds.json')
  if (!fs.existsSync(credsFile)) return null
  let sid = readSid(dir)
  if (!sid) { sid = crypto.randomBytes(16).toString('hex'); fs.writeFileSync(path.join(dir, SID_FILE), sid) }
  fs.writeFileSync(path.join(VAULT, sid + '.json'), fs.readFileSync(credsFile))
  return sid
}

const publicHost = (req) => process.env.PUBLIC_URL
  ? process.env.PUBLIC_URL.replace(/^https?:\/\//, '').replace(/\/$/, '')
  : req?.headers.host

// Short SESSION_ID banao + user ko uske apne WhatsApp pe sirf EK dafa bhej do
const onOpen = (dir) => async (sock) => {
  const sid = makeShort(dir)
  const sent = path.join(dir, SENT_FILE)
  if (!sid || fs.existsSync(sent)) return
  const me = num(sock.user.id) + '@s.whatsapp.net'
  const host = publicHost()
  const line = host ? `\n\nGMD~${host}~${sid}` : '\n\n(SESSION_ID website se copy karein)'
  await sock.sendMessage(me, { text: `🔑 *Golden MD — SESSION_ID*${line}\n\nIse apni deploy ke *SESSION_ID* env mein daal do — bot kahin bhi khud chal jayega, dobara scan nahi.\n⚠️ Kisi ko mat dena.` })
  fs.writeFileSync(sent, '1')
}

const callbacks = (dir) => {
  const number = path.basename(dir)
  return {
    multi: true,
    // connect hone par SESSION_ID + MongoDB backup (app-state keys sync hone ka thora intezar)
    onOpen: async (sock) => {
      try { await onOpen(dir)(sock) } finally { backupSession(number, dir, 20000) }
    },
    onCreds: () => backupSession(number, dir),
    // user ne SESSION_ID apni deploy par laga di: yahan dobara chala kar usay mat nikaalo
    onReplaced: () => { fs.writeFileSync(path.join(dir, MOVED_FILE), '1'); backupSession(number, dir, 0) },
    // logout: vault aur MongoDB se bhi creds hatao
    onLoggedOut: () => {
      const s = readSid(dir); if (s) fs.rmSync(path.join(VAULT, s + '.json'), { force: true })
      removeSession(number)
    }
  }
}

const isLinked = (dir) => {
  try { return !!JSON.parse(fs.readFileSync(path.join(dir, 'creds.json'), 'utf8')).account && !fs.existsSync(path.join(dir, MOVED_FILE)) }
  catch { return false }
}

// Server start hone par purane (linked) sessions dobara chalao
for (const d of fs.readdirSync(SESS)) {
  if (!/^\d+$/.test(d)) continue
  const dir = path.join(SESS, d)
  if (isLinked(dir)) startSession({ dir, owner: d, ...callbacks(dir) }).catch(e => console.error('resume:', d, e.message))
}

const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)) }

// Vercel (ya kisi aur domain) par pairing website: ALLOWED_ORIGINS mein us ka address do,
// misal "https://golden-md.vercel.app". Sirf yehi sites API use kar sakti hain; khali = koi nahi.
const ALLOWED = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean)
const API_PATHS = /^\/(pair|qr|status\/\d+|health)$/
function cors (req, res, pathname) {
  const origin = req.headers.origin
  if (!origin || !API_PATHS.test(pathname)) return
  if (ALLOWED.includes('*') || ALLOWED.includes(origin.replace(/\/+$/, ''))) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'content-type')
    res.setHeader('Access-Control-Max-Age', '600')
    res.setHeader('Vary', 'Origin')
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  cors(req, res, url.pathname)
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end() }

  // Website check kare ke server zinda hai
  if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true, bots: sessions.size })

  // Pairing: number -> 8-digit code
  if (req.method === 'POST' && url.pathname === '/pair') {
    if (rateLimited(req)) return json(res, 429, { error: 'Bohot zyada koshishen. 10 minute baad dobara karein.' })
    let body = ''
    req.on('data', c => { body += c; if (body.length > 2048) req.destroy() })
    req.on('end', async () => {
      let number = ''
      let started = false
      try {
        number = String(JSON.parse(body || '{}').number || '').replace(/\D/g, '')
        if (number.length < 10 || number.length > 15) return json(res, 400, { error: 'Sahi number dein (country code ke saath).' })
        const dir = path.join(SESS, number)
        if (sessions.get(dir)?.authState?.creds?.account) return json(res, 200, { already: true })
        if (pending.has(number)) return json(res, 429, { error: 'Is number ka code pehle hi ban chuka hai. 3 minute baad dobara koshish karein.' })
        if (pending.size >= MAX_PENDING) return json(res, 503, { error: 'Server busy hai, thori der baad koshish karein.' })
        pending.add(number); started = true
        setTimeout(() => pending.delete(number), PAIR_WINDOW)
        stopSession(dir, { wipe: true })   // purani adhoori ya moved session saaf
        const code = await new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('Code time out — dobara koshish karein.')), 30000)
          startSession({ dir, owner: number, pairingNumber: number, ...callbacks(dir), onPair: (c, e) => { clearTimeout(t); e ? reject(e) : resolve(c) } })
            .catch(reject)
        })
        const token = crypto.randomBytes(16).toString('hex')
        if (pairTokens.size > 1000) pairTokens.clear()
        pairTokens.set(number, { token, exp: Date.now() + 3600000 })
        json(res, 200, { code: code.match(/.{1,4}/g)?.join('-') || code, token })
      } catch (e) {
        if (started) { pending.delete(number); stopSession(path.join(SESS, number), { wipe: true }) }
        json(res, 500, { error: e.message })
      }
    })
    return
  }

  // QR: number -> QR image (user scan kare). Pairing jaisa hi, bas code ki jagah QR.
  if (req.method === 'POST' && url.pathname === '/qr') {
    if (rateLimited(req)) return json(res, 429, { error: 'Bohot zyada koshishen. 10 minute baad dobara karein.' })
    let body = ''
    req.on('data', c => { body += c; if (body.length > 2048) req.destroy() })
    req.on('end', async () => {
      let number = ''
      let started = false
      try {
        number = String(JSON.parse(body || '{}').number || '').replace(/\D/g, '')
        if (number.length < 10 || number.length > 15) return json(res, 400, { error: 'Sahi number dein (country code ke saath).' })
        const dir = path.join(SESS, number)
        if (sessions.get(dir)?.authState?.creds?.account) return json(res, 200, { already: true })
        if (pending.has(number)) return json(res, 429, { error: 'Is number ki koshish pehle hi chal rahi hai. 3 minute baad dobara karein.' })
        if (pending.size >= MAX_PENDING) return json(res, 503, { error: 'Server busy hai, thori der baad koshish karein.' })
        pending.add(number); started = true
        setTimeout(() => { pending.delete(number); qrLatest.delete(number) }, PAIR_WINDOW)
        stopSession(dir, { wipe: true })
        const qr = await new Promise((resolve, reject) => {
          const t = setTimeout(() => reject(new Error('QR nahi bana — dobara koshish karein.')), 30000)
          startSession({ dir, owner: number, ...callbacks(dir), onQR: (q) => { qrLatest.set(number, q); clearTimeout(t); resolve(q) } })
            .catch(reject)
        })
        const token = crypto.randomBytes(16).toString('hex')
        if (pairTokens.size > 1000) pairTokens.clear()
        pairTokens.set(number, { token, exp: Date.now() + 3600000 })
        json(res, 200, { qr: await QRCode.toDataURL(qr, { margin: 1, width: 300 }), token })
      } catch (e) {
        if (started) { pending.delete(number); qrLatest.delete(number); stopSession(path.join(SESS, number), { wipe: true }) }
        json(res, 500, { error: e.message })
      }
    })
    return
  }

  // Short-id se creds (deploy par bot yahan se laata hai). id 128-bit secret hai.
  if (req.method === 'GET' && url.pathname.startsWith('/session/')) {
    const sid = url.pathname.split('/').pop()
    const fp = path.join(VAULT, sid + '.json')
    if (/^[a-f0-9]{32}$/.test(sid) && fs.existsSync(fp)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(fs.readFileSync(fp)) }
    return json(res, 404, { error: 'not found' })
  }

  // Status: sirf usi browser ko jis ne code liya (token ke saath)
  if (req.method === 'GET' && url.pathname.startsWith('/status/')) {
    const n = url.pathname.split('/').pop().replace(/\D/g, '')
    const t = pairTokens.get(n)
    if (!t || t.exp < Date.now() || t.token !== url.searchParams.get('token')) return json(res, 403, { error: 'forbidden' })
    const dir = path.join(SESS, n)
    const connected = !!sessions.get(dir)?.gmdOpen
    const sid = connected ? readSid(dir) : null
    if (connected) qrLatest.delete(n)
    // QR mode: jab tak connect na ho, taaza QR image bhejte raho (har ~20s badalta hai)
    const qrStr = !connected && qrLatest.get(n)
    const qr = qrStr ? await QRCode.toDataURL(qrStr, { margin: 1, width: 300 }) : null
    return json(res, 200, { connected, qr, sessionId: sid ? `GMD~${publicHost(req)}~${sid}` : null })
  }

  // Static: pairing page
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  const fp = path.join(__dirname, 'public', path.normalize(file).replace(/^(\.\.(\/|\\|$))+/, ''))
  if (fp.startsWith(path.join(__dirname, 'public')) && fs.existsSync(fp) && fs.statSync(fp).isFile()) {
    const ext = path.extname(fp).slice(1)
    const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png' }
    res.writeHead(200, { 'content-type': types[ext] || 'text/plain' })
    return res.end(fs.readFileSync(fp))
  }
  res.writeHead(404); res.end('Not found')
})

server.listen(PORT, () => console.log(`🌐 Mini-bot server: http://localhost:${PORT}`))
