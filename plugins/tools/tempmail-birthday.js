// Tempmail (mail.tm, free) + Birthday (group mein salgirah par khud mubarakbad)
import crypto from 'crypto'
import store from '../../lib/store.js'
import { num } from '../../lib/helpers.js'

// ---------- Tempmail ----------
const MT = 'https://api.mail.tm'
async function mt (p, { method = 'GET', body, token } = {}) {
  const r = await fetch(MT + p, {
    method, signal: AbortSignal.timeout(20000),
    headers: { 'content-type': 'application/json', accept: 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  })
  if (r.status === 429) throw new Error('Mail server busy hai, 1 minute baad koshish karo.')
  if (r.status === 204) return null
  const j = await r.json().catch(() => ({}))
  if (!r.ok) { const e = new Error(j['hydra:description'] || j.message || 'Mail server ka masla (' + r.status + ')'); e.status = r.status; throw e }
  return j
}
const items = (j) => Array.isArray(j) ? j : (j?.['hydra:member'] || [])   // json ya json-ld dono
const mails = () => store.obj('tempmail')   // num -> { id, address, password, token }

async function createMail () {
  const domains = items(await mt('/domains')).filter(d => d.isActive)
  if (!domains.length) throw new Error('Abhi koi email domain nahi mila, baad mein koshish karo.')
  const address = `gmd${crypto.randomBytes(4).toString('hex')}@${domains[0].domain}`
  const password = crypto.randomBytes(9).toString('base64url')
  const acc = await mt('/accounts', { method: 'POST', body: { address, password } })
  const { token } = await mt('/token', { method: 'POST', body: { address, password } })
  return { id: acc.id, address, password, token }
}

// token expire ho jaye to dobara le lo
async function authed (m, p, opt = {}) {
  try { return await mt(p, { ...opt, token: m.token }) } catch (e) {
    if (e.status !== 401) throw e
    m.token = (await mt('/token', { method: 'POST', body: { address: m.address, password: m.password } })).token; store.save()
    return mt(p, { ...opt, token: m.token })
  }
}
const stripHtml = (s) => String(s || '').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim()

const mailCmds = [
  { name: 'tempmail', aliases: ['tmpmail', 'fakemail', 'tempemail'], category: 'tools', desc: 'Temporary email banao (.tempmail / .tempmail new)',
    async run ({ sender, text, isGroup, reply, config }) {
      const all = mails(); const me = num(sender)
      if (all[me] && !/^new$/i.test(text || '')) {
        return reply(`📧 *Tumhari temp email:*\n${all[me].address}\n\n📥 ${config.prefix}inbox — aayi hui mail\n🆕 ${config.prefix}tempmail new — nayi email\n🗑️ ${config.prefix}delmail — mita do`)
      }
      if (all[me]) { authed(all[me], '/accounts/' + all[me].id, { method: 'DELETE' }).catch(() => {}) }
      const m = await createMail()
      all[me] = m; store.save()
      await reply(`📧 *Temp email ban gayi:*\n\n${m.address}\n\nIsay kisi bhi site par daal do (OTP, sign up). Mail aaye to:\n📥 ${config.prefix}inbox\n📖 ${config.prefix}readmail 1` +
        (isGroup ? '\n\n⚠️ Group mein inbox sab dekh sakte hain — OTP ke liye bot ko inbox (DM) mein use karo.' : ''))
    } },
  { name: 'inbox', aliases: ['checkmail', 'mailbox'], category: 'tools', desc: 'Temp email ki aayi hui mail',
    async run ({ sender, reply, config }) {
      const m = mails()[num(sender)]
      if (!m) return reply(`Pehle email banao: ${config.prefix}tempmail`)
      const list = items(await authed(m, '/messages'))
      if (!list.length) return reply(`📭 ${m.address}\nAbhi koi mail nahi aayi. Thori der baad ${config.prefix}inbox likho.`)
      await reply(`📬 *${m.address}*\n\n` + list.slice(0, 8).map((x, i) =>
        `*${i + 1}.* ${x.seen ? '' : '🆕 '}${x.subject || '(no subject)'}\n   👤 ${x.from?.name || x.from?.address || '-'}\n   ${String(x.intro || '').slice(0, 90)}`).join('\n\n') +
        `\n\n📖 Poori mail: ${config.prefix}readmail 1`)
    } },
  { name: 'readmail', aliases: ['openmail', 'mail'], category: 'tools', desc: 'Inbox ki mail poori parho (.readmail 1)',
    async run ({ sender, args, reply, config }) {
      const m = mails()[num(sender)]
      if (!m) return reply(`Pehle email banao: ${config.prefix}tempmail`)
      const i = Math.max(1, parseInt(args[0]) || 1)
      const list = items(await authed(m, '/messages'))
      if (!list[i - 1]) return reply(`Mail #${i} nahi hai. ${config.prefix}inbox dekho.`)
      const full = await authed(m, '/messages/' + list[i - 1].id)
      const body = (full.text || stripHtml([].concat(full.html || []).join('\n'))).slice(0, 3500)
      await reply(`📖 *${full.subject || '(no subject)'}*\n👤 ${full.from?.name || ''} <${full.from?.address || ''}>\n🕐 ${new Date(full.createdAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}\n\n${body || '(khali)'}`)
    } },
  { name: 'delmail', aliases: ['deletemail', 'deltempmail'], category: 'tools', desc: 'Temp email mita do',
    async run ({ sender, reply }) {
      const all = mails(); const m = all[num(sender)]
      if (!m) return reply('Tumhari koi temp email nahi.')
      await authed(m, '/accounts/' + m.id, { method: 'DELETE' }).catch(() => {})
      delete all[num(sender)]; store.save()
      await reply(`🗑️ ${m.address} mita di.`)
    } }
]

// ---------- Birthday ----------
const TZ = 'Asia/Karachi'
const WISH_HOUR = 9   // subah 9 baje (Pakistan time)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const bdays = () => store.obj('bdays')   // gid -> { num: { d: 'DD-MM', jid, by } }
const socks = new Map()                  // bot scope -> sock

function today () {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map(x => [x.type, x.value]))
  return { dm: `${p.day}-${p.month}`, year: p.year, hour: Number(p.hour) }
}
function parseDate (s) {
  const m = String(s || '').match(/^(\d{1,2})[-/.](\d{1,2})(?:[-/.]\d{2,4})?$/)
  if (!m) return null
  const d = +m[1], mo = +m[2]
  const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]
  if (!max || d < 1 || d > max) return null
  return `${String(d).padStart(2, '0')}-${String(mo).padStart(2, '0')}`
}
const show = (dm) => { const [d, m] = dm.split('-'); return `${+d} ${MONTHS[+m - 1]}` }
// aaj se kitne din baad (sort ke liye)
function daysLeft (dm) {
  const [d, m] = dm.split('-').map(Number)
  const now = new Date(); const y = now.getFullYear()
  let t = new Date(y, m - 1, d); const base = new Date(y, now.getMonth(), now.getDate())
  if (t < base) t = new Date(y + 1, m - 1, d)
  return Math.round((t - base) / 86400000)
}

const bdayCmds = [
  { name: 'birthday', aliases: ['setbirthday', 'setbday', 'bday', 'salgirah'], category: 'tools', group: true, desc: 'Apni salgirah save (.birthday 15-08)',
    async run ({ from, sender, msg, text, reply, config }) {
      const g = (bdays()[from] ||= {}); const me = num(msg.key.participantPn || sender)
      if (!text) {
        return reply(g[me] ? `🎂 Tumhari salgirah: *${show(g[me].d)}* (${daysLeft(g[me].d)} din baad)\nBadalni ho: ${config.prefix}birthday 15-08` : `${config.prefix}birthday 15-08   (din-mahina)\nUs din subah 9 baje bot group mein mubarakbad dega 🎉`)
      }
      const d = parseDate(text.trim())
      if (!d) return reply('❌ Tareekh aise likho: din-mahina, misal 15-08 (15 August)')
      g[me] = { d, jid: sender, by: config.scope('global') }; store.save()
      const left = daysLeft(d)
      await reply(`🎂 Salgirah save: *${show(d)}*\n${left === 0 ? '🎉 Arey aaj hi hai! Happy Birthday! 🥳' : `${left} din baad bot group mein mubarakbad dega 🎉`}`)
    } },
  { name: 'birthdays', aliases: ['bdays', 'bdaylist'], category: 'tools', group: true, desc: 'Group ki aane wali salgirah',
    async run ({ from, reply }) {
      const list = Object.values(bdays()[from] || {}).sort((a, b) => daysLeft(a.d) - daysLeft(b.d))
      if (!list.length) return reply('Abhi kisi ne salgirah save nahi ki. .birthday 15-08')
      await reply('🎂 *Aane wali salgirah*\n\n' + list.slice(0, 25).map(x => { const l = daysLeft(x.d); return `${l === 0 ? '🎉' : '•'} @${num(x.jid)} — ${show(x.d)} ${l === 0 ? '(*aaj!*)' : `(${l} din)`}` }).join('\n'),
        { mentions: list.slice(0, 25).map(x => x.jid) })
    } },
  { name: 'delbirthday', aliases: ['delbday', 'removebday'], category: 'tools', group: true, desc: 'Apni salgirah hataao',
    async run ({ from, sender, msg, reply }) {
      const g = bdays()[from] || {}; const me = num(msg.key.participantPn || sender)
      if (!g[me]) return reply('Tumhari salgirah save nahi thi.')
      delete g[me]; store.save(); await reply('🗑️ Salgirah hata di.')
    } }
]

const WISHES = [
  '🎉🎂 *Happy Birthday* @{u}! 🥳\nAllah aapko lambi umar, sehat aur dher saari khushiyan de. Ameen 🤲',
  '🎈 Saalgirah mubarak @{u}! 🎂\nHamesha muskurate raho, har khwahish poori ho ✨',
  '🥳 Aaj @{u} ka birthday hai! 🎂🎁\nSab group wale wish karo! 🎉🎊'
]

export function onSocket (sock, cfg) { socks.set(cfg.scope('global'), sock) }

clearInterval(globalThis.__gmdBday)
globalThis.__gmdBday = setInterval(async () => {
  const { dm, year, hour } = today()
  if (hour < WISH_HOUR) return
  const wished = store.obj('bdaywished')
  for (const [gid, g] of Object.entries(bdays())) {
    for (const [n, x] of Object.entries(g)) {
      const k = `${gid}|${n}`
      if (x.d !== dm || wished[k] === year) continue
      const sock = (socks.get(x.by) || [...socks.values()][0])?.live?.()
      if (!sock?.gmdOpen) continue
      wished[k] = year; store.save()
      const text = WISHES[Math.floor(Math.random() * WISHES.length)].replace('{u}', num(x.jid))
      try { await sock.sendMessage(gid, { text, mentions: [x.jid] }) } catch (e) { console.error('birthday:', e.message) }
    }
  }
}, 60000)

export default [...mailCmds, ...bdayCmds]
