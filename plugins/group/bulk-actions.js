// Bulk group actions + admin-lock (sirf bot owner admins control kare)
import store from '../../lib/store.js'
import { toggleRun } from '../../lib/buttons.js'
import { getQuoted } from '../../lib/helpers.js'
import crypto from 'crypto'
import { generateWAMessageContent, generateWAMessageFromContent, getContentType } from '@whiskeysockets/baileys'

const sleep = ms => new Promise(r => setTimeout(r, ms))

// Group status ke rang (text status ka background)
const STATUS_BG = [0xFF1B5E20, 0xFF0D47A1, 0xFF4A148C, 0xFFB71C1C, 0xFF263238, 0xFFE65100, 0xFF006064]
const STATUS_TYPES = ['imageMessage', 'videoMessage', 'audioMessage', 'extendedTextMessage']

// Reply ki hui cheez ya text ko group status ke qabil content mein badlo.
// Media dobara upload nahi hota: asal message ki media key/url hi istemal hoti hai (forward ki tarah).
async function statusContent (sock, quoted, text) {
  let inner
  if (quoted) {
    const m = { ...quoted.message }
    const type = getContentType(m)
    if (type === 'conversation') inner = { extendedTextMessage: { text: m.conversation } }
    else if (STATUS_TYPES.includes(type)) inner = { [type]: { ...m[type], contextInfo: undefined } }
    else return null
    if (text && (type === 'imageMessage' || type === 'videoMessage')) inner[type].caption = text   // .gcss <caption>
  } else {
    inner = await generateWAMessageContent({ text }, { upload: sock.waUploadToServer })
  }
  if (inner.extendedTextMessage) {
    // ||= (??= nahi): proto objects mein khaali field 0 hoti hai, null nahi
    inner.extendedTextMessage.backgroundArgb ||= STATUS_BG[Math.floor(Math.random() * STATUS_BG.length)]
    inner.extendedTextMessage.textArgb ||= 0xFFFFFFFF
    inner.extendedTextMessage.font ||= 1
  }
  return inner
}

// Ek group ke upar status lagao (WhatsApp "group status": forward nahi, group ke status ring mein)
async function postGroupStatus (sock, jid, inner) {
  const messageSecret = crypto.randomBytes(32)
  const msg = generateWAMessageFromContent(jid, {
    messageContextInfo: { messageSecret },
    groupStatusMessageV2: { message: { ...inner, messageContextInfo: { messageSecret } } }
  }, { userJid: sock.user?.id })
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id })
}

export default [
  // Saare groups pe ek saath naam set
  { name: 'setallname', aliases: ['allname', 'setallsubject'], category: 'group', owner: true,
    desc: 'Sab groups ka naam set (jahan bot admin hai)',
    async run ({ sock, text, reply }) {
      if (!text) return reply('Naam likhein: .setallname My Community')
      const all = await sock.groupFetchAllParticipating()
      let ok = 0, fail = 0
      for (const jid of Object.keys(all)) {
        try { await sock.groupUpdateSubject(jid, text); ok++; await sleep(1200) }
        catch { fail++ }
      }
      await reply(`✅ Naam set: ${ok} groups\n❌ Nahi hua (bot admin nahi?): ${fail}`)
    } },

  // Saare groups pe ek saath description set
  { name: 'setalldesc', category: 'group', owner: true,
    desc: 'Sab groups ki description set',
    async run ({ sock, text, reply }) {
      const all = await sock.groupFetchAllParticipating()
      let ok = 0, fail = 0
      for (const jid of Object.keys(all)) {
        try { await sock.groupUpdateDescription(jid, text); ok++; await sleep(1200) } catch { fail++ }
      }
      await reply(`✅ Description set: ${ok}\n❌ Fail: ${fail}`)
    } },

  // gcss: reply ki hui photo/video/voice/text (ya likha hua text) sab groups ke upar *status* lagao
  { name: 'gcss', aliases: ['bcgc', 'broadcastgc', 'gcstatus'], category: 'group', owner: true,
    desc: 'Reply ki hui cheez / text sab groups ke status par lagao',
    async run ({ sock, msg, text, reply }) {
      const q = getQuoted(msg)
      if (!q && !text) return reply('Kisi photo/video/voice/text ko *reply* kar ke .gcss likho, ya text do: .gcss Salam sab ko')
      const inner = await statusContent(sock, q, text)
      if (!inner) return reply('⚠️ Group status par sirf photo, video, voice ya text lag sakta hai (sticker/document nahi).')

      const all = await sock.groupFetchAllParticipating()
      const ids = Object.keys(all)
      await reply(`📣 ${ids.length} groups ke status par lagaya ja raha hai...`)
      let ok = 0
      const fails = []
      for (const jid of ids) {
        try { await postGroupStatus(sock, jid, inner); ok++ } catch (e) { fails.push(`${all[jid]?.subject || jid}: ${e.message}`) }
        await sleep(1800)
      }
      if (fails.length) console.error('gcss fail:', fails.join(' | '))
      await reply(`✅ ${ok}/${ids.length} groups ke status par lag gaya.` + (fails.length ? `\n❌ ${fails.length} mein nahi laga (shayad sirf admin status laga sakte hain):\n` + fails.slice(0, 10).map(f => '• ' + f.split(':')[0]).join('\n') : ''))
    } },

  // Admin-lock toggle (is group mein)
  { name: 'adminlock', aliases: ['lockadmin'], category: 'safety', group: true, owner: true,
    desc: 'Sirf bot owner admin bana/hata sake',
    run: (ctx) => toggleRun(ctx, { key: 'adminlock', id: ctx.config.scope(ctx.from), label: 'Admin-lock', perm: 'owner',
      on: '🔒 Admin-lock ON. Ab sirf bot owner admin bana/hata sakta hai; aur koi admin kare to bot revert kar dega.', off: '🔓 Admin-lock OFF.' }) }
]
