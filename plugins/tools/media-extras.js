// Tools extras — igstalk, ytsummary, vtt (voice→text), prayertrack/parhli/namazreport, fakechat
import fs from 'fs'
import path from 'path'
import os from 'os'
import { spawn } from 'child_process'
import { fileURLToPath } from 'url'
import opentype from 'opentype.js'
import { downloadMediaMessage } from '@whiskeysockets/baileys'
import store from '../../lib/store.js'
import { askAny, transcribe } from '../../lib/ai.js'
import { tmp, clean, ff } from '../../lib/media-tools.js'
import { stickerLib } from '../../lib/stickerlib.js'
import { num, getContextInfo, getQuoted } from '../../lib/helpers.js'

const sleep = (ms) => new Promise(r => setTimeout(r, ms))

// ---------- Instagram profile ----------
async function igProfile (user) {
  const r = await fetch(`https://i.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(user)}`, {
    headers: { 'x-ig-app-id': '936619743392459', 'user-agent': 'Instagram 219.0.0.12.117 Android', accept: '*/*' }, signal: AbortSignal.timeout(20000)
  })
  if (r.status === 404) throw new Error('Yeh Instagram account nahi mila.')
  if (r.status === 429 || r.status === 401) throw new Error('Instagram ne abhi is server ko rok diya hai, thori der baad koshish karein.')
  const u = (await r.json().catch(() => ({})))?.data?.user
  if (!u) throw new Error('Yeh Instagram account nahi mila.')
  return u
}
const k = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n ?? 0)

// ---------- YouTube subtitles (yt-dlp) ----------
function ytSubs (url, langs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmdsub_'))
  return new Promise((resolve, reject) => {
    let out = ''
    const p = spawn(process.env.YTDLP || 'yt-dlp', ['--skip-download', '--no-simulate', '--no-playlist', '--print', '%(title)s|%(duration)s',
      '--write-subs', '--write-auto-subs', '--sub-langs', langs, '--sub-format', 'vtt', '-o', path.join(dir, 'sub'), url])
    const timer = setTimeout(() => p.kill('SIGKILL'), 90000)
    p.stdout.on('data', d => { out += d })
    p.on('error', () => { clearTimeout(timer); reject(new Error('yt-dlp install nahi hai.')) })
    p.on('close', () => {
      clearTimeout(timer)
      const [title, dur] = (out.split('\n').find(l => l.includes('|')) || '').split('|')
      const file = fs.readdirSync(dir).find(f => f.endsWith('.vtt'))
      const vtt = file ? fs.readFileSync(path.join(dir, file), 'utf8') : ''
      fs.rmSync(dir, { recursive: true, force: true })
      resolve({ title: title?.trim(), duration: Number(dur) || 0, text: vttText(vtt) })
    })
  })
}
function vttText (vtt) {
  const lines = []
  for (let l of vtt.split(/\r?\n/)) {
    if (!l || /^(WEBVTT|Kind:|Language:|NOTE)/.test(l) || l.includes('-->') || /^\d+$/.test(l)) continue
    l = l.replace(/<[^>]+>/g, '').replace(/\[[^\]]*\]/g, '').replace(/♪/g, '').trim()
    if (l && l !== lines[lines.length - 1]) lines.push(l)
  }
  return lines.join(' ').replace(/\s+/g, ' ').trim()
}

// ---------- Namaz tracker ----------
const PRAYERS = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']
const URDU = { Fajr: 'Fajr', Dhuhr: 'Zuhr', Asr: 'Asr', Maghrib: 'Maghrib', Isha: 'Isha' }
const pkDate = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' })   // 2026-12-03
const pkHM = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit' })
const timingCache = new Map()   // city|date -> timings
async function timings (city) {
  const key = city.toLowerCase() + '|' + pkDate()
  if (timingCache.has(key)) return timingCache.get(key)
  const r = await fetch(`https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=Pakistan&method=1&school=1`, { signal: AbortSignal.timeout(20000) })
  const t = (await r.json())?.data?.timings
  if (!t) throw new Error('Is sheher ke namaz timings nahi mile.')
  if (timingCache.size > 200) timingCache.clear()
  timingCache.set(key, t)
  return t
}
const asked = new Map()   // chat -> { prayer, date }  (aakhri poocha gaya)
const ptSocks = new Map()   // scope -> sock
const prayerLog = () => store.obj('prayerlog')   // number -> { date: [prayers] }
function markPrayer (who, prayer, date = pkDate()) {
  const u = (prayerLog()[who] ||= {})
  const d = (u[date] ||= [])
  if (!d.includes(prayer)) d.push(prayer)
  // 30 din se purana record hatao
  for (const day of Object.keys(u)) if (Date.now() - new Date(day).getTime() > 31 * 86400000) delete u[day]
  store.save()
}
clearInterval(globalThis.__gmdPrayerTrack)
globalThis.__gmdPrayerTrack = setInterval(async () => {
  const all = store.obj('prayertrack')
  const now = pkHM()
  for (const [chat, conf] of Object.entries(all)) {
    const s = ptSocks.get(conf.scope) || [...ptSocks.values()][0]
    const sock = s && (s.live?.() || s)
    if (!sock?.gmdOpen) continue
    try {
      const t = await timings(conf.city)
      for (const p of PRAYERS) {
        if ((t[p] || '').slice(0, 5) !== now) continue
        asked.set(chat, { prayer: p, date: pkDate() })
        await sock.sendMessage(chat, { text: `🕌 *${URDU[p]}* ka waqt ho gaya (${conf.city} — ${t[p]})\n\nNamaz parh li? Parh lo to likho *.parhli* ✅\n_(Aaj ka record: .namazreport)_` })
      }
    } catch (e) { console.error('prayertrack:', e.message) }
  }
}, 60000)

// ---------- Fake chat (quote image) ----------
const FONT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'fonts', 'Righteous-Regular.ttf')
let font = null
const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:')
function wrap (text, size, maxW) {
  font ||= (() => { const b = fs.readFileSync(FONT); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) })()
  const out = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const w of para.split(/\s+/)) {
      const t = line ? line + ' ' + w : w
      if (font.getAdvanceWidth(t, size) > maxW && line) { out.push(line); line = w } else line = t
    }
    out.push(line)
  }
  return out.slice(0, 14)
}
async function fakeChat ({ name, text, avatar }) {
  // emoji / ajeeb characters font mein nahi — hata do
  const clean1 = (s) => String(s).replace(/[^\x20-\x7E\nÀ-ɏ]/g, '').trim()
  const lines = wrap(clean1(text) || '...', 34, 560)
  const nm = clean1(name).slice(0, 30) || 'User'
  const W = 760; const lh = 46
  const bubbleH = 70 + lines.length * lh
  const H = bubbleH + 60
  const files = { name: tmp('txt'), body: tmp('txt'), av: tmp('jpg'), out: tmp('png') }
  try {
    fs.writeFileSync(files.name, nm)
    fs.writeFileSync(files.body, lines.join('\n'))
    let hasAv = false
    if (avatar) { try { const b = Buffer.from(await (await fetch(avatar, { signal: AbortSignal.timeout(10000) })).arrayBuffer()); if (b[0] === 0xff && b[1] === 0xd8 || b[0] === 0x89) { fs.writeFileSync(files.av, b); hasAv = true } } catch {} }
    const f = esc(FONT)
    const bx = 120; const by = 30; const bw = W - bx - 30
    const base = `color=c=0x0b141a:s=${W}x${H}:r=1,format=rgba,` +
      `drawbox=x=${bx}:y=${by}:w=${bw}:h=${bubbleH}:c=0x202c33:t=fill,` +
      `drawtext=fontfile='${f}':textfile='${esc(files.name)}':expansion=none:fontsize=30:fontcolor=0x53bdeb:x=${bx + 22}:y=${by + 16},` +
      `drawtext=fontfile='${f}':textfile='${esc(files.body)}':expansion=none:fontsize=34:fontcolor=0xe9edef:line_spacing=12:x=${bx + 22}:y=${by + 62}`
    if (hasAv) {
      await ff(['-i', files.av, '-filter_complex',
        `${base}[bg];[0:v]scale=84:84,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lt(hypot(X-42,Y-42),42),255,0)'[av];[bg][av]overlay=22:${by}`,
        '-frames:v', '1', files.out])
    } else {
      await ff(['-filter_complex', `${base},drawbox=x=22:y=${by}:w=84:h=84:c=0x6b7c85:t=fill`, '-frames:v', '1', files.out])
    }
    return fs.readFileSync(files.out)
  } finally { clean(...Object.values(files)) }
}

export default [
  { name: 'igstalk', aliases: ['iginfo', 'instainfo', 'igprofile'], category: 'tools', desc: 'Instagram profile info + DP (.igstalk username)',
    async run ({ sock, from, msg, text, reply }) {
      const user = (text || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').split(/[/?\s]/)[0]
      if (!user) return reply('.igstalk <username>   misal: .igstalk cristiano')
      const u = await igProfile(user)
      const cap = `📸 *Instagram*\n\n👤 ${u.full_name || '-'} (@${u.username})${u.is_verified ? ' ✅' : ''}\n` +
        `👥 Followers: *${k(u.edge_followed_by?.count)}*\n➡️ Following: *${k(u.edge_follow?.count)}*\n🖼️ Posts: *${k(u.edge_owner_to_timeline_media?.count)}*\n` +
        `🔒 Private: ${u.is_private ? 'Haan' : 'Nahi'}\n${u.biography ? '\n📝 ' + u.biography + '\n' : ''}${u.external_url ? '🔗 ' + u.external_url + '\n' : ''}\nhttps://instagram.com/${u.username}`
      const dp = u.profile_pic_url_hd || u.profile_pic_url
      if (dp) return sock.sendMessage(from, { image: { url: dp }, caption: cap }, { quoted: msg }).catch(() => reply(cap))
      await reply(cap)
    } },

  { name: 'ytsummary', aliases: ['ytsum', 'ytkhulasa', 'summaryyt'], category: 'ai', desc: 'YouTube video ka khulasa (AI)',
    async run ({ text, reply }) {
      const url = (text || '').match(/https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\/\S+/i)?.[0]
      if (!url) return reply('.ytsummary <youtube link>')
      await reply('📺 Video ki baatein nikaal raha hoon...')
      let s = await ytSubs(url, 'en,en-orig')
      if (!s.text) { await sleep(1500); s = await ytSubs(url, 'ur,hi') }
      if (!s.text) return reply('❌ Is video ke subtitles/captions nahi mile, is liye khulasa nahi ban saka.')
      const sum = await askAny(`YouTube video "${s.title || ''}" ki transcript:\n\n${s.text.slice(0, 14000)}`, {
        system: 'Video ki transcript parh kar Roman Urdu mein khulasa do: pehle 2-3 line ka overview, phir 4-7 bullet points (•) mein aham baatein, aakhir mein ek line ka nateeja. Sirf wahi likho jo transcript mein hai.', max: 900 })
      const mins = s.duration ? ` (${Math.floor(s.duration / 60)}:${String(s.duration % 60).padStart(2, '0')})` : ''
      await reply(`📺 *${s.title || 'YouTube video'}*${mins}\n\n${sum}`)
    } },

  { name: 'vtt', aliases: ['voicetotext', 'stt', 'transcribe'], category: 'ai', desc: 'Voice note / audio ko text mein (reply karo)',
    async run ({ sock, msg, reply }) {
      const q = getQuoted(msg)
      const m = q?.message || {}
      const kind = ['audioMessage', 'videoMessage'].find(x => m[x]) || (m.documentMessage?.mimetype?.startsWith('audio') ? 'documentMessage' : null)
      if (!kind) return reply('Kisi voice note ya audio ko reply kar ke .vtt likho')
      if ((m[kind].seconds || 0) > 600) return reply('10 minute se lamba audio nahi.')
      await reply('🎧 Sun raha hoon...')
      const buf = await downloadMediaMessage(q, 'buffer', {}, { logger: sock.logger, reuploadRequest: sock.updateMediaMessage })
      const ext = kind === 'videoMessage' ? 'mp4' : (m[kind].mimetype || '').includes('mpeg') ? 'mp3' : 'ogg'
      const t = await transcribe(buf, 'voice.' + ext)
      await reply(t ? `📝 *Voice ka text:*\n\n${t}` : '🤷 Kuch samajh nahi aaya (awaaz khali ya saaf nahi).')
    } },

  { name: 'prayertrack', aliases: ['namaztrack', 'ptrack'], category: 'islamic', desc: 'Har namaz ke waqt yaad dahani + record (.prayertrack on Lahore)',
    async run ({ from, args, reply, config }) {
      const all = store.obj('prayertrack')
      const v = (args[0] || '').toLowerCase()
      if (v === 'off') { delete all[from]; store.save(); return reply('❌ Namaz tracker band.') }
      if (v !== 'on') return reply(`🕌 *Namaz Tracker* — abhi: ${all[from] ? 'ON (' + all[from].city + ')' : 'OFF'}\n\n.prayertrack on <sheher>   misal: .prayertrack on Lahore\n.prayertrack off\n\nHar namaz ke waqt bot is chat mein yaad dilayega. Parh lo to *.parhli*, record dekhne ke liye *.namazreport*`)
      const city = args.slice(1).join(' ') || 'Lahore'
      const t = await timings(city)
      all[from] = { city, scope: config.scope('global') }; store.save()
      await reply(`✅ Namaz tracker ON — *${city}*\n\nAaj ke waqt:\n${PRAYERS.map(p => `• ${URDU[p]}: ${t[p]}`).join('\n')}\n\nHar waqt par yahan yaad dahani aayegi. Parh kar *.parhli* likho.`)
    } },

  { name: 'parhli', aliases: ['prayed', 'namazdone', 'padhli'], category: 'islamic', desc: 'Namaz parh li — record mein likho (.parhli / .parhli asr)',
    async run ({ from, sender, msg, args, reply }) {
      const who = num(msg.key.participantPn || msg.key.senderPn || sender)
      const want = (args[0] || '').toLowerCase()
      let p = PRAYERS.find(x => x.toLowerCase() === want || URDU[x].toLowerCase() === want)
      if (!p) {
        const a = asked.get(from)
        if (a && a.date === pkDate()) p = a.prayer
      }
      if (!p) return reply('Kaunsi namaz? Misal: .parhli fajr  (fajr, zuhr, asr, maghrib, isha)')
      markPrayer(who, p)
      const today = prayerLog()[who]?.[pkDate()] || []
      await reply(`✅ MashaAllah! *${URDU[p]}* record ho gayi 🤲\nAaj: ${today.length}/5 — ${PRAYERS.map(x => today.includes(x) ? '✅' : '⬜').join(' ')}`)
    } },

  { name: 'namazreport', aliases: ['prayerreport', 'namazrecord'], category: 'islamic', desc: 'Pichle 7 din ka namaz record',
    async run ({ sender, msg, reply }) {
      const who = num(msg.key.participantPn || msg.key.senderPn || sender)
      const u = prayerLog()[who] || {}
      let total = 0
      const rows = []
      for (let i = 6; i >= 0; i--) {
        const d = pkDate(new Date(Date.now() - i * 86400000))
        const list = u[d] || []
        total += list.length
        const day = new Date(Date.now() - i * 86400000).toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', weekday: 'short', day: 'numeric' })
        rows.push(`${day.padEnd(8)} ${PRAYERS.map(x => list.includes(x) ? '✅' : '⬜').join('')} ${list.length}/5`)
      }
      // streak: lagataar din jin mein 5/5
      let streak = 0
      for (let i = 0; i < 31; i++) { if ((u[pkDate(new Date(Date.now() - i * 86400000))] || []).length === 5) streak++; else if (i > 0) break }
      await reply(`🕌 *Namaz Report — 7 din*\n_F Z A M I_\n\n${rows.join('\n')}\n\n📊 Kul: *${total}/35*\n🔥 Poore din ki streak: *${streak}*${total >= 30 ? '\n\nMashaAllah, bohat khoob! 🌟' : ''}`)
    } },

  { name: 'fakechat', aliases: ['quotely', 'qc', 'chatimg'], category: 'media', desc: 'Message ko chat jaisi tasveer bana do (reply karo)',
    async run ({ sock, msg, from, text, args, reply }) {
      const ci = getContextInfo(msg)
      const q = ci.quotedMessage
      const body = q ? (q.conversation || q.extendedTextMessage?.text || q.imageMessage?.caption || q.videoMessage?.caption) : null
      const sticker = /^(s|sticker)$/i.test(args[args.length - 1] || '')
      const own = sticker ? text.replace(/\s*(s|sticker)$/i, '') : text
      const words = body || own
      if (!words) return reply('Kisi text message ko reply kar ke .fakechat likho (sticker chahiye to .fakechat s)')
      const who = q ? ci.participant : (msg.key.participantPn || msg.key.participant || from)
      let name = q ? null : msg.pushName
      if (!name) { try { const meta = from.endsWith('@g.us') ? await sock.groupMetadata(from) : null; name = meta?.participants?.find(p => num(p.id) === num(who) || num(p.phoneNumber || '') === num(who))?.notify } catch {} }
      name ||= '+' + num(who)
      const avatar = await sock.profilePictureUrl(who, 'image').catch(() => null)
      const img = await fakeChat({ name, text: words, avatar })
      if (sticker) {
        const { Sticker, StickerTypes } = await stickerLib()
        return sock.sendMessage(from, { sticker: await new Sticker(img, { pack: 'Golden MD', author: 'fakechat', type: StickerTypes.FULL }).toBuffer() }, { quoted: msg })
      }
      await sock.sendMessage(from, { image: img }, { quoted: msg })
    } }
]

export function onSocket (sock, cfg) { ptSocks.set(cfg.scope('global'), sock) }
