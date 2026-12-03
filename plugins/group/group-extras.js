// Group extras — listonline, antinsfw, warnlimit, antiforward, antimention, welcomedm, lastseen, promotelog
import { downloadMediaMessage } from '@whiskeysockets/baileys'
import store from '../../lib/store.js'
import { toggleRun } from '../../lib/buttons.js'
import { visionAny } from '../../lib/ai.js'
import { num, getContextInfo, findPart, isAdmin, botIsAdmin } from '../../lib/helpers.js'
import { giveWarn, maxWarn } from './moderation.js'

const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const ago = (t) => {
  const s = Math.floor((Date.now() - t) / 1000)
  if (s < 60) return `${s} second pehle`
  if (s < 3600) return `${Math.floor(s / 60)} minute pehle`
  if (s < 86400) return `${Math.floor(s / 3600)} ghante pehle`
  return `${Math.floor(s / 86400)} din pehle`
}
const target = (msg) => { const ci = getContextInfo(msg); return ci.mentionedJid?.[0] || ci.participant || null }

// har (group|banda) ko 30 second mein ek hi notice — spam na ho
const noticed = new Map()
const once = (k) => { if (Date.now() - (noticed.get(k) || 0) < 30000) return false; noticed.set(k, Date.now()); if (noticed.size > 3000) noticed.clear(); return true }

// NSFW check ek waqt mein 2 se zyada nahi (server aur free API par bojh na pare)
let nsfwBusy = 0

export default [
  { name: 'listonline', aliases: ['online', 'whoonline', 'here'], category: 'group', group: true, desc: 'Group mein abhi kaun online hai',
    async run ({ sock, from, reply, store: st, config }) {
      const meta = await sock.groupMetadata(from)
      const me = num(sock.user?.id)
      const people = meta.participants.filter(p => num(p.phoneNumber || p.id) !== me).slice(0, 150)
      await reply(`🔎 ${people.length} members ka online status dekh raha hoon (8 second)...`)
      const online = new Set()
      const onPresence = ({ id, presences }) => {
        for (const [who, p] of Object.entries(presences || {})) {
          if (['available', 'composing', 'recording'].includes(p?.lastKnownPresence)) online.add(num(who || id))
        }
      }
      sock.ev.on('presence.update', onPresence)
      try {
        // doosron ka online dekhne ke liye WhatsApp chahta hai ke hum khud bhi online hon (sirf in 8 second ke liye)
        await sock.sendPresenceUpdate('available').catch(() => {})
        for (const p of people) { sock.presenceSubscribe(p.id).catch(() => {}); await sleep(40) }
        await sleep(8000)
      } finally {
        sock.ev.off('presence.update', onPresence)
        if (!st.is('alwaysonline', config.scope('global'))) sock.sendPresenceUpdate('unavailable').catch(() => {})
      }
      const list = people.filter(p => [p.id, p.lid, p.phoneNumber].filter(Boolean).some(j => online.has(num(j))))
      if (!list.length) return reply('😴 Abhi koi online nazar nahi aaya.\n_(Jinhone "Last seen & online" chhupaya hai woh nazar nahi aate.)_')
      await reply(`🟢 *Abhi online (${list.length})*\n\n${list.map(p => '• @' + num(p.id)).join('\n')}\n\n_Jinhone online status chhupaya hai woh list mein nahi._`, { mentions: list.map(p => p.id) })
    } },

  { name: 'antinsfw', aliases: ['antiporn', 'antiadult'], category: 'safety', group: true, admin: true, desc: 'Gandi photo/sticker AI se pakad kar delete + warn',
    async run (ctx) {
      if (/^on$/i.test(ctx.args[0] || '') && !process.env.GROQ_API_KEY && !process.env.ANTHROPIC_API_KEY) {
        return ctx.reply('⚠️ Is ke liye AI key chahiye.\n\n1. console.groq.com par free account banao\n2. API Keys → Create key\n3. .env mein likho: GROQ_API_KEY=gsk_...\n4. Bot restart karo, phir .antinsfw on')
      }
      return toggleRun(ctx, { key: 'antinsfw', label: 'Anti-NSFW',
        on: '✅ Anti-NSFW ON — gandi photo ya sticker aaya to bot (admin ho to) delete karke warning dega.' })
    } },

  { name: 'warnlimit', aliases: ['setwarn', 'maxwarn'], category: 'group', group: true, admin: true, desc: 'Kitni warnings par kick (.warnlimit 5)',
    async run ({ from, args, reply }) {
      const n = parseInt(args[0])
      if (!n) return reply(`⚠️ Is group mein *${maxWarn(from)}* warnings par kick hota hai.\nBadalne ke liye: .warnlimit 5  (1 se 20)`)
      if (n < 1 || n > 20) return reply('1 se 20 ke darmiyan number do.')
      store.obj('warnlimit')[from] = n; store.save()
      await reply(`✅ Ab *${n}* warnings par member group se nikal jayega.`)
    } },

  { name: 'antiforward', aliases: ['antifwd', 'noforward'], category: 'safety', group: true, admin: true, desc: 'Forwarded messages auto-delete',
    run: (ctx) => toggleRun(ctx, { key: 'antiforward', label: 'Anti-forward', on: '✅ Anti-forward ON — forward kiye hue messages (admins ke ilawa) delete honge. Bot ka admin hona zaroori.' }) },

  { name: 'antimention', aliases: ['antimassmention', 'antitagall'], category: 'safety', group: true, admin: true, desc: 'Bahut logon ko tag karne wala msg delete + warn',
    run: (ctx) => toggleRun(ctx, { key: 'antimention', label: 'Anti-mention', on: '✅ Anti-mention ON — koi (admin ke ilawa) 5 ya zyada logon ko ya @everyone tag kare to message delete + warning.' }) },

  { name: 'welcomedm', aliases: ['welcomeinbox', 'dmwelcome'], category: 'group', group: true, admin: true, desc: 'Naye member ko inbox mein welcome + rules',
    run: (ctx) => toggleRun(ctx, { key: 'welcomedm', label: 'Welcome DM', on: '✅ Welcome DM ON — naye member ko bot inbox mein welcome aur group rules bhejega (rules: .setrules).' }) },

  { name: 'lastseen', aliases: ['lastmsg', 'kabsechup'], category: 'group', group: true, desc: 'Member ne group mein aakhri message kab kiya',
    async run ({ sock, msg, from, reply }) {
      const t = target(msg)
      if (!t) return reply('.lastseen @user  (ya us ke message ko reply karo)')
      const meta = await sock.groupMetadata(from)
      const p = findPart(meta, t)
      const seen = store.obj('lastseen')[from] || {}
      const ts = [t, p?.id, p?.lid, p?.phoneNumber, p?.jid].filter(Boolean).map(j => seen[num(j)]).filter(Boolean).sort((a, b) => b - a)[0]
      if (!ts) return reply(`@${num(t)} ka koi message bot ne is group mein nahi dekha.`, { mentions: [t] })
      const when = new Date(ts).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' })
      await reply(`🕒 @${num(t)} ka aakhri message:\n*${ago(ts)}* (${when})`, { mentions: [t] })
    } },

  { name: 'promotelog', aliases: ['adminlog', 'promolog'], category: 'group', group: true, admin: true, desc: 'Kisne kisko admin banaya/hataya — group mein log',
    run: (ctx) => toggleRun(ctx, { key: 'promotelog', label: 'Promote log', on: '✅ Promote log ON — koi admin banaye ya hataye to group mein bataya jayega kisne kiya.' }) }
]

// ---------- har group message ----------
export async function hook ({ sock, msg, from, isGroup, isOwner, sender }) {
  if (!isGroup || msg.key.fromMe || isOwner) return
  const m = msg.message || {}
  const ci = getContextInfo(msg)
  const fwd = store.is('antiforward', from) && ci.isForwarded
  const mentions = ci.mentionedJid || []
  const text = m.conversation || m.extendedTextMessage?.text || ''
  const mass = store.is('antimention', from) && (mentions.length >= 5 || /@(everyone|all)\b/i.test(text))
  const img = m.imageMessage || (m.stickerMessage && !m.stickerMessage.isAnimated ? m.stickerMessage : null)
  const nsfw = store.is('antinsfw', from) && img && (Number(img.fileLength) || 0) < 6e6
  if (!fwd && !mass && !nsfw) return

  const meta = await sock.groupMetadata(from)
  if (isAdmin(meta, sender)) return
  const canDelete = botIsAdmin(meta, sock)
  const who = msg.key.participantPn || sender
  const del = () => canDelete ? sock.sendMessage(from, { delete: msg.key }).catch(() => {}) : null

  if (fwd) {
    await del()
    if (once('fwd|' + from + '|' + num(who))) await sock.sendMessage(from, { text: `🚫 @${num(who)} is group mein forwarded messages allowed nahi.${canDelete ? '' : '\n(Bot admin nahi, delete nahi kar saka)'}`, mentions: [sender] })
    return
  }
  if (mass) {
    await del()
    await giveWarn(sock, from, sender, 'Bahut zyada logon ko tag kiya')
    return
  }
  if (nsfw) {
    if (nsfwBusy >= 2) return
    nsfwBusy++
    try {
      const kind = m.imageMessage ? 'imageMessage' : 'stickerMessage'
      const buf = await downloadMediaMessage({ key: msg.key, message: { [kind]: img } }, 'buffer', {}, { logger: sock.logger, reuploadRequest: sock.updateMediaMessage })
      const mime = kind === 'stickerMessage' ? 'image/webp' : (img.mimetype?.split(';')[0] || 'image/jpeg')
      const ans = await visionAny(buf, mime, 'Is this image sexually explicit, nude, or pornographic? Reply with exactly one word: YES or NO.', { max: 5 })
      if (/^\W*yes/i.test(ans)) {
        await del()
        await giveWarn(sock, from, sender, 'Gandi (NSFW) photo/sticker bheji')
      }
    } catch (e) { console.error('antinsfw:', e.message) } finally { nsfwBusy-- }
  }
}

// ---------- join / promote ----------
export async function onGroup (sock, { id, participants, action, author, authorPn }) {
  const ids = (p) => typeof p === 'string' ? [p] : [p.phoneNumber, p.id].filter(Boolean)

  if (action === 'add' && store.is('welcomedm', id)) {
    let name = 'group'
    try { name = (await sock.groupMetadata(id)).subject } catch {}
    const rules = store.obj('rules')[id]
    for (const p of participants) {
      const jid = ids(p)[0]
      if (!jid || num(jid) === num(sock.user?.id)) continue
      await sock.sendMessage(jid, { text: `👋 Assalam o Alaikum!\n\n*${name}* mein khush aamdeed 🌸\n\n${rules ? '📜 *Group Rules*\n' + rules + '\n\n' : ''}Umeed hai aap ko yahan achha lagega 😊` }).catch(e => console.error('welcomedm:', e.message))
      await sleep(1500)
    }
  }

  if ((action === 'promote' || action === 'demote') && store.is('promotelog', id)) {
    const by = authorPn || author
    const who = participants.map(p => ids(p)[0]).filter(Boolean)
    if (!who.length) return
    const tags = who.map(j => '@' + num(j)).join(' ')
    const line = action === 'promote' ? `👑 ${tags} ko admin bana diya gaya` : `➖ ${tags} se admin wapas le liya gaya`
    await sock.sendMessage(id, { text: `${line}\n👤 Kisne: ${by ? '@' + num(by) : 'pata nahi'}`, mentions: [...who, ...(by ? [by] : [])] }).catch(() => {})
  }
}
