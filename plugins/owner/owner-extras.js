// Owner extras — status sticker, antitag, autobio, broadcast, autoblock, clearchat
import { downloadMediaMessage } from '@whiskeysockets/baileys'
import store from '../../lib/store.js'
import { toggleRun } from '../../lib/buttons.js'
import { stickerLib } from '../../lib/stickerlib.js'
import { num, getContextInfo, viewOnceInner, selfJid, botIsAdmin } from '../../lib/helpers.js'

const G = (ctx) => ctx.config.scope('global')
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const pkTime = () => new Date().toLocaleString('en-PK', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hour12: true })
const pkDay = () => new Date().toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', weekday: 'long', day: 'numeric', month: 'short' })

// ---------- autobio ----------
const BIO_LINES = [
  'Allah par bharosa rakho 🤲', 'Khamosh raho, kaam bolega 💯', 'Waqt sab sikha deta hai ⏳', 'Mehnat kabhi zaya nahi jati 💪',
  'Sabr ka phal meetha hai 🍯', 'Apni value khud pehchano 👑', 'Har din ek naya mauqa hai 🌅', 'Kam bolo, zyada seekho 📚'
]
const bioText = () => `⏰ ${pkTime()} | 📅 ${pkDay()}\n${BIO_LINES[Math.floor(Math.random() * BIO_LINES.length)]}\n🤖 Golden MD`
const bioSocks = new Map()   // scope -> sock
clearInterval(globalThis.__gmdAutobio)
globalThis.__gmdAutobio = setInterval(() => {
  for (const [g, s] of bioSocks) {
    const sock = s.live?.() || s
    if (sock.gmdOpen && store.is('autobio', g)) sock.updateProfileStatus(bioText()).catch(e => console.error('autobio:', e.message))
  }
}, 60 * 60000)

// ---------- status sticker ----------
const STK = /^(sticker|stiker|stk|stc)$/i

async function statusToSticker (sock, ci) {
  const orig = sock.gmdStatus?.(ci.stanzaId) || sock.live?.().gmdStatus?.(ci.stanzaId)
  let qm = orig?.message || ci.quotedMessage
  qm = viewOnceInner(qm) || qm
  const kind = ['imageMessage', 'videoMessage'].find(k => qm?.[k])
  if (!kind) throw new Error('Sirf photo ya video wale status ka sticker banta hai.')
  if (!qm[kind].directPath && !qm[kind].url) throw new Error('Yeh status bot ke on hone se pehle ka hai, is ki file bot ke paas nahi.')
  const key = orig?.key || { remoteJid: 'status@broadcast', id: ci.stanzaId, participant: ci.participant, fromMe: false }
  const buf = await downloadMediaMessage({ key, message: { [kind]: qm[kind] } }, 'buffer', {},
    { logger: sock.logger, reuploadRequest: sock.updateMediaMessage })
  const { Sticker, StickerTypes } = await stickerLib()
  return new Sticker(buf, { pack: 'Status', author: 'Golden MD', type: StickerTypes.FULL, quality: 60 }).toBuffer()
}

// owner ke number ki sari pehchaan (number + lid)
const ownerIds = (sock, config) => [config.owner, num(sock.user?.id), num(sock.user?.lid || '')].filter(Boolean)

export default [
  { name: 'antitag', aliases: ['antitagowner', 'notag'], category: 'owner', owner: true, desc: 'Koi bina wajah owner ko tag kare to warning (on/off)',
    run: (ctx) => toggleRun(ctx, { key: 'antitag', id: G(ctx), label: 'Anti-tag', perm: 'owner',
      on: '✅ Anti-tag ON — group mein koi aap ko tag karega to bot use mana karega (bot admin ho to tag wala message delete bhi).' }) },

  { name: 'autobio', aliases: ['autoabout', 'autostatusbio'], category: 'owner', owner: true, desc: 'Bio har ghante khud update (time + quote)',
    async run (ctx) {
      await toggleRun(ctx, { key: 'autobio', id: G(ctx), label: 'Auto bio', perm: 'owner',
        on: '✅ Auto bio ON — bio har ghante time, din aur ek achhi line ke saath badlegi.' })
      if (store.is('autobio', G(ctx))) await ctx.sock.updateProfileStatus(bioText()).catch(e => ctx.reply('⚠️ Bio nahi badli: ' + e.message))
    } },

  { name: 'broadcast', aliases: ['bc', 'sendall'], category: 'owner', owner: true, desc: 'Ek message bot ke sab groups mein (.bc <text> / media reply)',
    async run ({ sock, msg, text, reply, from }) {
      const ci = getContextInfo(msg)
      if (!text && !ci.quotedMessage) return reply('.broadcast <message>\nYa kisi photo/video ko reply kar ke .broadcast <caption>\n\nHar group ke beech 5-8 second ka waqfa hota hai (ban se bachne ke liye).')
      const groups = Object.keys(await sock.groupFetchAllParticipating())
      if (!groups.length) return reply('Bot kisi group mein nahi.')
      await reply(`📢 ${groups.length} groups mein bhej raha hoon... (takreeban ${Math.ceil(groups.length * 6.5 / 60)} minute)`)
      let content = { text: `📢 *Broadcast*\n\n${text}` }
      const qm = ci.quotedMessage && (viewOnceInner(ci.quotedMessage) || ci.quotedMessage)
      const kind = qm && ['imageMessage', 'videoMessage'].find(k => qm[k])
      if (kind) {
        const buf = await downloadMediaMessage({ key: { remoteJid: from, id: ci.stanzaId, participant: ci.participant }, message: { [kind]: qm[kind] } }, 'buffer', {},
          { logger: sock.logger, reuploadRequest: sock.updateMediaMessage })
        const caption = ['📢 *Broadcast*', text || qm[kind].caption].filter(Boolean).join('\n\n')
        content = kind === 'imageMessage' ? { image: buf, caption } : { video: buf, caption }
      } else if (!text) {
        const t = qm?.conversation || qm?.extendedTextMessage?.text
        if (!t) return reply('Sirf text, photo ya video broadcast ho sakta hai.')
        content = { text: `📢 *Broadcast*\n\n${t}` }
      }
      let ok = 0; const fail = []
      for (const g of groups) {
        try { await sock.sendMessage(g, content); ok++ } catch (e) { fail.push(e.message) }
        await sleep(5000 + Math.random() * 3000)
      }
      await reply(`✅ Broadcast mukammal: ${ok}/${groups.length} groups.` + (fail.length ? `\n⚠️ ${fail.length} mein nahi gaya.` : ''))
    } },

  { name: 'autoblock', aliases: ['blockforeign'], category: 'owner', owner: true, desc: 'Ghair-mulki number inbox mein aaye to block (on/off)',
    run: (ctx) => toggleRun(ctx, { key: 'autoblock', id: G(ctx), label: 'Auto-block', perm: 'owner',
      on: `✅ Auto-block ON — jo number +${process.env.AUTOBLOCK_ALLOW || '92'} se shuru nahi hota woh inbox mein message kare to block ho jayega.` }) },

  { name: 'clearchat', aliases: ['clear', 'cleanchat'], category: 'owner', owner: true, desc: 'Is chat ke saare messages saaf (sirf aap ki taraf)',
    async run ({ sock, msg, from, reply }) {
      await sock.chatModify({ clear: true, lastMessages: [{ key: msg.key, messageTimestamp: msg.messageTimestamp }] }, from)
      await reply('🧹 Chat saaf ho gayi (sirf aap ke WhatsApp mein, doosron ke paas nahi).').catch(() => {})
    } }
]

export function onSocket (sock, cfg) {
  bioSocks.set(cfg.scope('global'), sock)
}

const blocked = new Set()
const tagWarned = new Map()

export async function hook ({ sock, msg, from, body, isGroup, isOwner, sender, config }) {
  const g = config.scope('global')
  const ci = getContextInfo(msg)

  // 1) owner ne status par "sticker" reply kiya → sticker self chat mein
  if (msg.key.fromMe && ci.remoteJid === 'status@broadcast' && ci.quotedMessage && STK.test((body || '').trim())) {
    try { await sock.sendMessage(selfJid(sock), { sticker: await statusToSticker(sock, ci) }) } catch (e) { sock.sendMessage(selfJid(sock), { text: '⚠️ Status sticker nahi bana: ' + e.message }).catch(() => {}) }
    return
  }
  if (msg.key.fromMe) return

  // 2) antitag: group mein owner ko tag (reply nahi, seedha @mention)
  if (isGroup && !isOwner && store.is('antitag', g)) {
    const me = ownerIds(sock, config)
    if ((ci.mentionedJid || []).some(j => me.includes(num(j)))) {
      const k = from + '|' + num(sender)
      if (Date.now() - (tagWarned.get(k) || 0) > 30000) {
        tagWarned.set(k, Date.now()); if (tagWarned.size > 2000) tagWarned.clear()
        try { if (botIsAdmin(await sock.groupMetadata(from), sock)) await sock.sendMessage(from, { delete: msg.key }) } catch {}
        await sock.sendMessage(from, { text: `🚫 @${num(msg.key.participantPn || sender)} owner ko bila wajah tag na karein. Zaroori baat ho to inbox karein.`, mentions: [sender] })
      }
    }
  }

  // 3) autoblock: inbox mein ghair-mulki number
  if (!isGroup && !/@(s\.whatsapp\.net|lid)$/.test(from)) return   // channel / broadcast nahi
  if (!isGroup && !isOwner && store.is('autoblock', g)) {
    const pn = num(msg.key.senderPn || (from.endsWith('@s.whatsapp.net') ? from : ''))
    const allow = String(process.env.AUTOBLOCK_ALLOW || '92').split(',').map(s => s.trim()).filter(Boolean)
    if (!pn || allow.some(c => pn.startsWith(c)) || blocked.has(pn)) return
    blocked.add(pn)
    await sock.sendMessage(from, { text: '🚫 Sorry, yeh number sirf Pakistan ke numbers ke liye hai. Aap ko block kiya ja raha hai.' }).catch(() => {})
    await sock.updateBlockStatus(from, 'block').catch(e => console.error('autoblock:', e.message))
  }
}
